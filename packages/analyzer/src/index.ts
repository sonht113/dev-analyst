import type { Finding, SourceReference } from '@devanalyst/core';

/** Requested source snapshots for bounded deterministic analysis; source coordinates can identify an inspected JSX element. */
export interface AnalysisRequest {
  readonly requestId: string;
  readonly sources: readonly SourceReference[];
  readonly signal?: AbortSignal;
}

export interface StaticAnalyzer {
  analyze(request: AnalysisRequest): Promise<readonly Finding[]>;
}
export { instrumentReactSource, validSourceSyntax } from './instrumentation.js';
export { isEditableFormWrapper } from './edit-form.js';
export type { InstrumentationResult, MappingDiagnostic } from './instrumentation.js';
export { createWorkspaceAccess } from './workspace.js';
export type { WorkspaceAccess } from './workspace.js';
export { createStaticAnalyzer } from './engine.js';
export type { StaticCodeAnalyzer } from './engine.js';
export type { StaticAnalyzerOptions, AnalysisLimits } from './analysis-options.js';
export type {
  StaticAnalysisResult,
  StaticAnalysisFinding,
  StaticAnalysisDetail,
} from '@devanalyst/core';
export { mergeProjectPaths, readTsconfigPaths, workspaceTarget } from './project-paths.js';
export type { ProjectPaths } from './project-paths.js';
export { createWorkerAnalyzer } from './worker.js';
export { buildVitestDraft, vitestLocation } from './vitest-draft.js';
export { planMutants, type MutationPlan } from './mutations.js';
export { planVitestMerge, type VitestMerge } from './vitest-merge.js';
export { createPageOrchestrator } from './preanalysis.js';
export type { PageOrchestratorOptions, PageAnalysisSnapshot } from './preanalysis.js';

export type { JSXInspectionOrigin } from './jsx-text.js';

export { createFrameworkAdapter } from './framework-adapter.js';
export type { FrameworkAdapter } from './framework-adapter.js';

export type { SourceInspectionOrigin } from './source-inspection.js';

export { analyzeScreen, componentKey, screenLimits } from './component-flow.js';
export { maxUsages } from './component-trace.js';
export { jsxLiteralRange } from './edit-ranges.js';
export type { DraftCheck } from './draft-check.js';
export type { EditLookup, EditRanges } from './edit-ranges.js';
export type { ScreenAnalyzer } from './worker.js';
