import type { PageElement, PageItemStatus, PageProgress, RoutePayload } from '@devanalyst/core';
import { resolveElementSource } from './mapping-runtime.js';

export interface BrowserPageAnalysis {
  readonly requestId: string;
  readonly route: RoutePayload;
  readonly items: readonly (PageElement & PageItemStatus)[];
  readonly total: number;
  readonly completed: number;
  readonly scanned: number;
  readonly unknown: number;
  readonly limited: boolean;
}
const excluded =
  'input,textarea,select,option,script,style,noscript,template,devanalyst-inspector,[data-devanalyst-overlay],[contenteditable]:not([contenteditable="false"]),[data-devanalyst-private],[data-private]';
/** Incremental, viewport-only structural collection. Never reads text/HTML/form values/URLs. */
export function startPagePreanalysis(options: {
  readonly send: (type: 'page.index' | 'page.priority', payload: unknown) => boolean;
  readonly maxMessageBytes: number;
  readonly changed: () => void;
}) {
  let stopped = false,
    paused = true,
    scanGeneration = 0;
  let page: BrowserPageAnalysis | null = null;
  const items = new Map<string, PageElement & PageItemStatus>();
  const pending = new Map<string, PageElement>();
  // A hint only. A new revision must still have a visible, verified live binding.
  const mounted = new Map<string, WeakRef<Element>>();
  const changedSites = new Set<string>();
  const changedFiles = new Set<string>();
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let lastEditFlush = -Infinity;
  let scanTimer: ReturnType<typeof setTimeout> | undefined;
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  let running = false;
  const observers = new Map<Document | ShadowRoot, MutationObserver>();
  let lastPriority = '',
    lastPriorityAt = 0;

  function structural(element: Element): PageElement | null {
    if (element.matches(excluded)) return null;
    let parent: Element | null = element;
    for (let depth = 0; parent && depth < 128; depth++) {
      if (
        parent.matches(excluded) ||
        parent.hasAttribute('hidden') ||
        parent.getAttribute('aria-hidden') === 'true'
      )
        return null;
      const root = parent.getRootNode();
      parent =
        parent.parentElement ??
        (root.nodeType === 11 && 'host' in root ? (root.host as Element) : null);
    }
    if (parent) return null;
    const rect = element.getBoundingClientRect();
    const view = element.ownerDocument.defaultView;
    if (
      !view ||
      rect.width <= 0 ||
      rect.height <= 0 ||
      rect.bottom < 0 ||
      rect.right < 0 ||
      rect.top > view.innerHeight ||
      rect.left > view.innerWidth
    )
      return null;
    const style = view.getComputedStyle(element);
    if (style.visibility !== 'visible' || style.display === 'none' || style.opacity === '0')
      return null;
    const mapping = resolveElementSource(element);
    if (mapping.status !== 'VERIFIED') {
      if (page) page = { ...page, unknown: page.unknown + 1 };
      return null;
    }
    const role = element.getAttribute('role');
    const kind: PageElement['kind'] =
      role === 'tab'
        ? 'tab'
        : role === 'menu' || role === 'menuitem' || element.localName === 'menu'
          ? 'menu'
          : element.localName === 'button' || role === 'button'
            ? 'button'
            : element.localName === 'a' || role === 'link'
              ? 'link'
              : element.localName === 'form'
                ? 'form'
                : 'component';
    return {
      elementId: mapping.elementId,
      file: mapping.source.file,
      revision: mapping.revision,
      tag: element.localName.toLowerCase(),
      kind,
    };
  }
  function forget(id: string): void {
    items.delete(id);
    pending.delete(id);
    mounted.delete(id);
    changedSites.delete(id);
  }
  function add(node: Element, element: PageElement, priority = false): void {
    if (!page) return;
    const previous = items.get(element.elementId);
    if (!previous && items.size >= 128) {
      page = { ...page, limited: true };
      if (!priority) return;
      const victim =
        [...items.values()].find((item) => item.kind === 'component') ??
        items.values().next().value;
      if (!victim) return;
      forget(victim.elementId);
    }
    if (typeof WeakRef !== 'undefined' && mounted.get(element.elementId)?.deref() !== node)
      mounted.set(element.elementId, new WeakRef(node));
    if (previous?.revision === element.revision && previous.kind === element.kind) return;
    items.set(element.elementId, {
      ...element,
      state: 'NOT_ANALYZED',
      aiState: 'NOT_ANALYZED',
      cache: 'miss',
      error: null,
    });
    pending.set(element.elementId, element);
    if (previous && previous.revision !== element.revision) {
      if (!changedSites.size) {
        clearTimeout(flushTimer);
        flushTimer = setTimeout(flush, Math.max(4, lastEditFlush + 50 - performance.now()));
      }
      changedSites.add(element.elementId);
    }
    queueFlush();
  }
  function queueFlush(): void {
    if (!stopped && !paused) flushTimer ??= setTimeout(flush, changedSites.size ? 50 : 200);
  }
  function flush(): void {
    flushTimer = undefined;
    if (!page || stopped || paused) return;
    if (changedSites.size) lastEditFlush = performance.now();
    // Fill spare slots with the regular backlog so repeated saves don't stall discovery.
    const queued = [...pending.values()];
    if (changedSites.size)
      queued.sort(
        (a, b) => Number(changedSites.has(b.elementId)) - Number(changedSites.has(a.elementId)),
      );
    const batch = queued.slice(0, 8);
    const payload = {
      requestId: page.requestId,
      route: page.route,
      elements: batch,
      limited: page.limited,
    };
    while (
      batch.length &&
      new TextEncoder().encode(JSON.stringify(payload)).length + 200 > options.maxMessageBytes
    )
      batch.pop();
    if (!batch.length && pending.size) {
      // An individual structural record/route can exceed a deliberately tiny transport limit.
      const oversized = queued[0];
      if (oversized) forget(oversized.elementId);
      page = { ...page, limited: true };
      options.changed();
    } else if (options.send('page.index', payload)) {
      for (const element of batch) {
        pending.delete(element.elementId);
        changedSites.delete(element.elementId);
      }
    }
    if (pending.size) queueFlush();
  }
  function observe(root: Document | ShadowRoot): void {
    if (observers.has(root) || observers.size >= 32) return;
    const observer = new MutationObserver(() => schedule());
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['hidden', 'style', 'class', 'role', 'aria-hidden'],
    });
    observers.set(root, observer);
  }
  function scan(): void {
    scanTimer = undefined;
    if (stopped || paused || !page) return;
    if (running) {
      dirty = true;
      return;
    }
    running = true;
    dirty = false;
    const generation = scanGeneration;
    page = { ...page, scanned: 0, unknown: 0 };
    const roots: (Document | ShadowRoot)[] = [document];
    const seen = new Set<Document | ShadowRoot>();
    let walker: TreeWalker | undefined;
    let visited = 0;
    function slice(): void {
      if (stopped || paused || generation !== scanGeneration || !page) {
        running = false;
        return;
      }
      scanTimer = undefined;
      const started = performance.now();
      let count = 0;
      try {
        while (count++ < 24 && performance.now() - started < 4 && visited < 3000) {
          if (!walker) {
            const root = roots.shift();
            if (!root) break;
            if (seen.has(root)) continue;
            seen.add(root);
            observe(root);
            walker =
              root.ownerDocument?.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
                acceptNode: (node) =>
                  (node as Element).matches(excluded)
                    ? NodeFilter.FILTER_REJECT
                    : NodeFilter.FILTER_ACCEPT,
              }) ??
              document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
                acceptNode: (node) =>
                  (node as Element).matches(excluded)
                    ? NodeFilter.FILTER_REJECT
                    : NodeFilter.FILTER_ACCEPT,
              });
          }
          const node = walker.nextNode() as Element | null;
          if (!node) {
            walker = undefined;
            continue;
          }
          visited++;
          if (seen.size + roots.length < 32) {
            if (node.shadowRoot) roots.push(node.shadowRoot);
            if (node.localName === 'iframe') {
              try {
                const doc = (node as HTMLIFrameElement).contentDocument;
                if (doc) roots.push(doc);
              } catch {
                /* Opaque frame. */
              }
            }
          }
          const element = structural(node);
          if (element) add(node, element);
        }
        page = { ...page, scanned: visited, limited: page.limited || visited >= 3000 };
        if ((walker || roots.length) && visited < 3000) {
          scanTimer = setTimeout(slice, 16);
          return;
        }
      } catch {
        page = { ...page, limited: true };
      }
      running = false;
      options.changed();
      queueFlush(); // Empty pages still report a completed collection pass.
      if (dirty) schedule();
    }
    scanTimer = setTimeout(slice, 16);
  }
  function schedule(): void {
    if (stopped || paused) return;
    if (running) {
      dirty = true;
      return;
    }
    scanTimer ??= setTimeout(scan, 150);
  }
  function refresh(file: string): void {
    if (stopped || paused || !page) return;
    // Keep the normal scan for replaced nodes, lazy mounts and late React commits.
    schedule();
    if (changedFiles.size >= 128 || ![...items.values()].some((item) => item.file === file)) return;
    changedFiles.add(file);
    refreshTimer ??= setTimeout(recheck, 16);
  }
  function recheck(retry = true): void {
    refreshTimer = undefined;
    const start = performance.now();
    let count = 0;
    const updated = new Set<string>();
    try {
      for (const [id, item] of items) {
        if (!changedFiles.has(item.file)) continue;
        if (count++ >= 24 || performance.now() - start >= 4) break;
        const node = mounted.get(id)?.deref();
        if (!node?.isConnected || node.getRootNode() !== document) continue;
        const next = structural(node);
        if (next?.elementId === id && next.revision !== item.revision) {
          add(node, next);
          updated.add(item.file);
        }
      }
    } catch {
      if (page) page = { ...page, limited: true };
    }
    // The watcher can beat React's commit. Retry unresolved files just once.
    for (const file of updated) changedFiles.delete(file);
    if (retry && changedFiles.size) refreshTimer = setTimeout(() => recheck(false), 50);
    else changedFiles.clear();
  }
  function pause(): void {
    paused = true;
    scanGeneration++;
    running = false;
    clearTimeout(scanTimer);
    clearTimeout(flushTimer);
    clearTimeout(refreshTimer);
    refreshTimer = undefined;
    mounted.clear();
    changedSites.clear();
    changedFiles.clear();
    scanTimer = undefined;
    flushTimer = undefined;
    for (const observer of observers.values()) observer.disconnect();
    observers.clear();
  }
  const scroll = () => schedule();
  const load = () => schedule();
  window.addEventListener('scroll', scroll, { passive: true, capture: true });
  window.addEventListener('resize', scroll, { passive: true });
  document.addEventListener('load', load, true);
  return {
    reset(route: RoutePayload): void {
      const same =
        page && page.route.pathname === route.pathname && page.route.hashPath === route.hashPath;
      if (!paused && same) return;
      pause();
      paused = false;
      stopped = false;
      items.clear();
      pending.clear();
      lastPriority = '';
      lastPriorityAt = 0;
      page = {
        requestId: crypto.randomUUID(),
        route: { ...route },
        items: [],
        total: 0,
        completed: 0,
        scanned: 0,
        unknown: 0,
        limited: false,
      };
      queueFlush();
      schedule();
    },
    refresh,
    prioritize(element: Element, priority: 'hovered' | 'selected'): void {
      if (!page || paused || stopped) return;
      const metadata = structural(element);
      if (!metadata) return;
      // There is no queue position to raise for a completed revision. Sending a
      // boost would queue a second validation and broadcast progress to all tabs.
      // The inspection request still validates the selected result on the server.
      const known = items.get(metadata.elementId);
      if (
        known?.revision === metadata.revision &&
        known.kind === metadata.kind &&
        known.state === 'READY' &&
        known.aiState !== 'QUEUED'
      )
        return;
      const key = `${metadata.elementId}:${metadata.revision}:${priority}`;
      if (
        (lastPriority === key && known?.revision === metadata.revision) ||
        (priority === 'hovered' && performance.now() - lastPriorityAt < 100)
      )
        return;
      lastPriority = key;
      lastPriorityAt = performance.now();
      add(element, metadata, true);
      const sent = options.send('page.priority', {
        requestId: page.requestId,
        element: metadata,
        priority,
      });
      if (!sent) {
        lastPriority = '';
        page = { ...page, limited: true };
        options.changed();
      }
    },
    progress(value: PageProgress): void {
      if (!page || value.requestId !== page.requestId) return;
      for (const item of value.items) {
        const previous = items.get(item.elementId);
        if (previous?.revision === item.revision)
          items.set(item.elementId, {
            ...previous,
            state: item.state,
            aiState: item.aiState,
            cache: item.cache,
            error: item.error,
          });
      }
      page = {
        ...page,
        total: value.total,
        completed: value.completed,
        limited: page.limited || value.limited,
      };
      options.changed();
    },
    get requestId() {
      return page?.requestId;
    },
    // Route and item records contain only primitives. Keep public snapshots detached.
    getSnapshot: (): BrowserPageAnalysis | null =>
      page
        ? {
            ...page,
            route: { ...page.route },
            items: Array.from(items.values(), (item) => ({ ...item })),
          }
        : null,
    pause,
    stop(): void {
      stopped = true;
      pause();
      items.clear();
      pending.clear();
      page = null;
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', scroll);
      document.removeEventListener('load', load, true);
    },
  };
}
