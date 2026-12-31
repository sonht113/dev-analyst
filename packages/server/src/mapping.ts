import type { FrameworkId, PageElement, SourceModuleManifest } from '@devanalyst/core';
import { performance } from 'node:perf_hooks';
import {
  createFrameworkAdapter,
  type MappingDiagnostic,
  type SourceInspectionOrigin,
} from '@devanalyst/analyzer';
import { createNavigationSync, fileStamp } from './navigation-sync.js';
import type { WorkspaceAccess } from './workspace.js';

/**
 * Tracked modules and JSX sites of one development session. A module above the limit cannot be
 * inspected until the server restarts, so both exceed what a large application loads. The browser
 * registry in `@devanalyst/inspector` has the same limits.
 */
export const MAX_MAPPED_MODULES = 8192;
export const MAX_MAPPED_SITES = 65536;

export interface SourceMappingDiagnostic {
  readonly file: string;
  readonly status: 'instrumented' | 'unavailable';
  readonly reason:
    | 'MAPPED'
    | 'UNSUPPORTED'
    | 'SOURCE_READ_FAILED'
    | 'TRANSFORMED_INPUT'
    | 'TRANSFORM_FAILED'
    | 'REGISTRY_LIMIT';
  readonly sites: number;
  readonly skipped: readonly MappingDiagnostic[];
  readonly durationMs: number;
}
export function createSourceMapping(
  access: Promise<WorkspaceAccess>,
  runtimeUrl: string,
  onInvalidate: (change: { readonly moduleId: string; readonly revision: string }) => void = () =>
    undefined,
  framework: FrameworkId = 'react-vite',
) {
  const navigation = createNavigationSync(access);
  const adapter = createFrameworkAdapter(framework);
  const diagnostics = new Map<string, SourceMappingDiagnostic>();
  let stopped = false;
  const inspectionOrigins = new Map<string, readonly SourceInspectionOrigin[]>();
  const manifests = new Map<string, SourceModuleManifest>();
  // Router components can own no host elements, so the DOM index alone misses them.
  const routers = new Set<string>();
  // Pages often only compose components. They mount what the screen shows but own none of it.
  const composers = new Set<string>();
  const revisions = new Map<string, { moduleId: string; revision: string }>();
  function invalidate(file: string, observedRevision?: string): void {
    const current = revisions.get(file);
    if (observedRevision && current?.revision === observedRevision) return;
    manifests.delete(file);
    routers.delete(file);
    composers.delete(file);
    inspectionOrigins.delete(file);
    if (current && !stopped) onInvalidate({ ...current });
  }
  function save(value: SourceMappingDiagnostic): void {
    if (diagnostics.size >= MAX_MAPPED_MODULES && !diagnostics.has(value.file))
      diagnostics.delete(diagnostics.keys().next().value ?? '');
    diagnostics.set(value.file, value);
  }
  return {
    beforeDocument: navigation.beforeDocument,
    invalidate(file: string, observedRevision?: string) {
      // Vite invalidates its graph on the watcher event and may transform
      // lazily on the next GET. Next recompiles client modules separately.
      if (
        !observedRevision ||
        (framework === 'react-vite' && observedRevision !== revisions.get(file)?.revision)
      )
        navigation.release(file);
      invalidate(file, observedRevision);
    },
    routeRoot() {
      const file = routers.size === 1 ? routers.values().next().value : undefined;
      return file && manifests.has(file) ? file : undefined;
    },
    /** Loaded modules that mount components without an element of their own. */
    composers: (): readonly string[] => [...composers],
    resolve(element: PageElement) {
      const manifest = manifests.get(element.file);
      return manifest?.revision === element.revision
        ? manifest.sites.find(
            (site) => site.id === element.elementId && site.tag.toLowerCase() === element.tag,
          )
        : undefined;
    },
    /** Positive allowlist for JSX nested in a selected container. Missing origins stay out. */
    publicSites(element: PageElement) {
      const manifest = manifests.get(element.file);
      if (!manifest || manifest.revision !== element.revision) return [];
      const allowed = new Set(
        inspectionOrigins
          .get(element.file)
          ?.filter((origin) => !origin.private)
          .map((origin) => origin.siteId),
      );
      return manifest.sites.filter((site) => allowed.has(site.id));
    },
    /** Revision of the source currently served to the browser, if it is mapped. */
    revision(file: string): string | null {
      return manifests.get(file)?.revision ?? null;
    },
    publicModule(file: string, revision: string) {
      const manifest = manifests.get(file),
        origins = inspectionOrigins.get(file);
      return (
        manifest?.revision === revision &&
        manifest.sites.length > 0 &&
        diagnostics.get(file)?.skipped.length === 0 &&
        origins?.length === manifest.sites.length &&
        origins.every((origin) => !origin.private)
      );
    },
    inspect(element: PageElement) {
      return manifests.get(element.file)?.revision === element.revision
        ? inspectionOrigins.get(element.file)?.find((origin) => origin.siteId === element.elementId)
        : undefined;
    },
    diagnostics: (): readonly SourceMappingDiagnostic[] =>
      structuredClone([...diagnostics.values()]),
    stop: () => {
      stopped = true;
      navigation.stop();
      diagnostics.clear();
      revisions.clear();
      manifests.clear();
      routers.clear();
      composers.clear();
      inspectionOrigins.clear();
    },
    async transform(code: string, id: string) {
      if (stopped || !adapter.accepts(id) || id.includes('\0') || id.includes('?')) return null;
      const workspace = await access;
      const file = await workspace.sourcePath(id);
      if (!file || stopped) return null;
      const started = performance.now();
      const fail = (reason: SourceMappingDiagnostic['reason']) => {
        invalidate(file);
        save({
          file,
          status: 'unavailable',
          reason,
          sites: 0,
          skipped: [],
          durationMs: performance.now() - started,
        });
        return null;
      };
      let original: string;
      let stamp: string | null;
      try {
        // Stamp first. A write between the two reads must look changed, never current.
        stamp = await fileStamp(id);
        original = await workspace.readSource(file);
      } catch {
        return fail('SOURCE_READ_FAILED');
      }
      if (original !== code) return fail('TRANSFORMED_INPUT');
      if (!revisions.has(file) && revisions.size >= MAX_MAPPED_MODULES)
        return fail('REGISTRY_LIMIT');
      try {
        const result = adapter.instrument(code, file, runtimeUrl);
        if (stopped) return null;
        const previous = revisions.get(file);
        if (previous && previous.revision !== result.manifest.revision) invalidate(file);
        manifests.delete(file);
        routers.delete(file);
        if (/<Routes[\s>]/.test(code) && /<Route\s/.test(code)) routers.add(file);
        composers.delete(file);
        if (!result.manifest.sites.length && /<\/[A-Z]|<[A-Z][^<>]*\/>/.test(code))
          composers.add(file);
        let count = [...manifests.values()].reduce(
          (sum, manifest) => sum + manifest.sites.length,
          0,
        );
        while (count + result.manifest.sites.length > MAX_MAPPED_SITES && manifests.size) {
          const oldest = manifests.keys().next().value;
          if (!oldest) break;
          count -= manifests.get(oldest)?.sites.length ?? 0;
          manifests.delete(oldest);
          routers.delete(oldest);
          inspectionOrigins.delete(oldest);
        }
        manifests.set(file, result.manifest);
        inspectionOrigins.set(file, result.inspections);
        revisions.set(file, {
          moduleId: result.manifest.moduleId,
          revision: result.manifest.revision,
        });
        save({
          file,
          status: result.manifest.sites.length ? 'instrumented' : 'unavailable',
          reason: result.manifest.sites.length ? 'MAPPED' : 'UNSUPPORTED',
          sites: result.manifest.sites.length,
          skipped: result.diagnostics,
          durationMs: performance.now() - started,
        });
        if (result.map) navigation.track(file, id, stamp);
        else navigation.release(file);
        return result.map ? { code: result.code, map: result.map } : null;
      } catch {
        return fail('TRANSFORM_FAILED');
      }
    },
  };
}
