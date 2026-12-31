import { overviewKind, type OverviewContext } from './overview.js';
import { reviewStyles } from './edit-review.js';
import type {
  AiStatus,
  AiDestination,
  InspectorItem,
  DevAnalystConfig,
  SourceReference,
  TranslationLanguage,
} from '@devanalyst/core';
import type { EditControlsOptions } from './edit-controls.js';
import { routeMessage, createModelSettings, type ModelControls } from './model-settings.js';
import type { BrowserBridgeSnapshot } from './bridge-runtime.js';
import { createIdePanel } from './ide-panel.js';
import { createInspectionPanel, setIcon } from './inspection-panel.js';
import {
  analysisNotice,
  canRetry,
  type ReviewEdit,
  type AskResult,
  type InspectionSnapshot,
  type PreparedTranslation,
} from './inspection-client.js';
import {
  componentChain,
  componentTarget,
  type ComponentSnapshot,
  type ComponentTarget,
  type createComponentClient,
} from './component-client.js';
import { createOverviewTree } from './overview-tree.js';
import { createComponentView } from './component-view.js';
import type { RuntimeTextSnapshot } from './runtime-text.js';
import {
  label,
  mappingReason,
  analysisStateText,
  cacheText,
  type DisplayLanguage,
  type Label,
} from './inspection-strings.js';
import {
  resolveComponentBoundary,
  resolveElementSource,
  type ComponentBoundary,
} from './mapping-runtime.js';
import {
  extractElementMetadata,
  hitsVisibleText,
  sourceField,
  privateElement,
  type ElementMetadata,
} from './metadata.js';

export interface ElementInspectorOptions {
  readonly onAnalysisEnabled?: (enabled: boolean) => void;
  readonly shortcuts?: DevAnalystConfig['inspector']['shortcuts'];
  readonly openSource?: (source: SourceReference, revision?: string) => Promise<string>;
  readonly layout?: 'classic' | 'ide';
  readonly theme?: 'system' | 'light' | 'dark';
  readonly language?: DisplayLanguage;
  /** Time the pointer rests on an element before its popup opens. */
  readonly hoverDelayMs?: number;
  readonly onInspection?: (
    metadata: ElementMetadata,
    expanded: boolean,
    target: ComponentTarget | null,
    deferExplanation?: boolean,
  ) => void;
  /** Forgets an unfinished selection, so the next render asks for it again. */
  readonly onRetryInspection?: () => void;
  readonly onTranslateSource?: () => void;
  readonly onExplain?: () => void;
  readonly getPreparedTranslation?: () => PreparedTranslation | null;
  readonly cachedPurpose?: (
    metadata: ElementMetadata,
    target: ComponentTarget | null,
  ) => (InspectorItem & { destination?: AiDestination | undefined }) | undefined;
  readonly getSwitchNotice?: () => NonNullable<AiStatus['routing']>['notice'];
  readonly getInspection?: () => InspectionSnapshot | null;
  /** Translation of selected visible text requested by the user (opt-in). */
  readonly onTranslateRuntimeText?: (metadata: ElementMetadata) => void;
  readonly getRuntimeText?: (metadata: ElementMetadata) => RuntimeTextSnapshot | null;
  /** Prepared component facts and translations; without it hover shows element facts only. */
  readonly components?: Pick<
    ReturnType<typeof createComponentClient>,
    'draft' | 'describe' | 'cancel' | 'getSnapshot' | 'getTranslations' | 'previewStep'
  > &
    Partial<Pick<ReturnType<typeof createComponentClient>, 'testTargets'>>;
  readonly onProvider?: (selection: 'claude' | 'codex' | 'auto' | 'check') => boolean;
  /** Target language of translations: once at start with the saved choice, then on each change. */
  readonly onTranslationLanguage?: (language: TranslationLanguage) => void;
  /** Explicit follow-up question about the current expanded selection. */
  readonly coding?: EditControlsOptions;
  readonly models?: ModelControls;
  readonly onReviewEdit?: ReviewEdit;
  readonly onAsk?: (question: string, target?: string) => AskResult;
  readonly onClose?: () => void;
  readonly onPriority?: (element: Element, priority: 'hovered' | 'selected') => void;
}
export interface ElementInspectorHandle {
  stop(): void;
  setAnalysisEnabled(enabled: boolean): void;
  setInspecting(enabled: boolean): void;
  getSnapshot(): {
    readonly analysisEnabled: boolean;
    readonly inspecting: boolean;
    readonly pinned: boolean;
    readonly interacting: boolean;
    readonly metadata: ElementMetadata | null;
    /** Component that owns the hovered or selected element, from source ownership only. */
    readonly component: { readonly name: string; readonly source: SourceReference } | null;
    /** Component the card describes; differs after following a name inside the card. */
    readonly described: string | null;
    /** Progress of the translations prepared for this screen; null without a bridge. */
    readonly translations: {
      readonly language: TranslationLanguage;
      readonly state: string;
      readonly completed: number;
      readonly total: number;
    } | null;
    readonly error: string | null;
    readonly inspection: InspectionSnapshot | null;
  };
}
declare global {
  interface Window {
    __DEVANALYST_INSPECTOR__?: ElementInspectorHandle;
  }
}

/** Pixels above which an element is too large to place the card beside it. */
const LARGE_AREA = 240;
const darkColors =
  '--edge:#dbeafe38;--hover:#93c5fd1c;--accent:#9fbeff;--thumb:#b6c9e680;--shadow:0 14px 42px #0005,0 2px 6px #0003;--bg:#192335;--fg:#f2f5ff;--code-bg:#0f1726;--code-fg:#e6edf3;--code-line:#33415580;--code-muted:#9aa7b8;--tok-string:#a5d6ff;--tok-tag:#7ee787;--tok-constant:#79c0ff;--tok-keyword:#ff9492;--tok-function:#d2a8ff;--tok-type:#ffa657;--tok-variable:#f0d58c;--tok-operator:#ff8ac6';

/** Pointer capture keeps a drag on the grip, even over host controls and frames. */
function enablePanelMovement(panel: HTMLElement, grip: HTMLButtonElement) {
  let drag: { id: number; dx: number; dy: number } | null = null;
  function fit(): void {
    // The layout viewport excludes classic Windows scrollbars.
    const viewport =
      document.compatMode === 'BackCompat' ? document.body : document.documentElement;
    const { clientWidth, clientHeight } = viewport;
    panel.style.setProperty('--move-width', `${clientWidth}px`);
    panel.style.setProperty('--move-height', `${clientHeight}px`);
  }
  function move(x: number, y: number): void {
    if (!panel.classList.contains('moved')) {
      fit();
      panel.classList.add('moved');
      panel.style.top = '0px';
      panel.style.bottom = '';
      panel.style.removeProperty('--room');
    }
    // CSS clamps against the actual animated size, including late analysis results.
    panel.style.setProperty('--move-x', `${x}px`);
    panel.style.setProperty('--move-y', `${y}px`);
  }
  function stop(): void {
    if (!drag) return;
    const { id } = drag;
    drag = null;
    panel.classList.remove('dragging');
    if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
  }
  grip.addEventListener('pointerdown', (event) => {
    if (grip.hidden || drag || !event.isPrimary || event.button !== 0) return;
    const rect = panel.getBoundingClientRect();
    grip.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, dx: event.clientX - rect.x, dy: event.clientY - rect.y };
    panel.classList.add('dragging');
  });
  grip.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    event.stopPropagation();
    move(event.clientX - drag.dx, event.clientY - drag.dy);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    grip.addEventListener(type, (event) => {
      if (drag?.id === event.pointerId) stop();
    });
  }
  grip.addEventListener('keydown', (event) => {
    if (grip.hidden || drag || event.altKey || event.ctrlKey || event.metaKey) return;
    const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    const rect = panel.getBoundingClientRect();
    move(rect.x + dx * 16, rect.y + dy * 16);
  });
  function hold(): void {
    if (panel.classList.contains('moved')) return;
    const { x, y } = panel.getBoundingClientRect();
    move(x, y);
  }
  return { stop, fit, hold };
}

/** The same switch moves into the IDE footer. Only the floating button has corner controls. */
function bindAnalysisSwitch(tools: HTMLElement, button: HTMLButtonElement, toggle: () => void) {
  const floating = () => button.parentElement === tools;
  let drag: { id: number; x: number; y: number } | null = null;
  let moved = false;

  button.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    moved = false;
    if (!floating()) return;
    button.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  button.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6 && !moved) return;
    moved = true;
    tools.classList.toggle('left', event.clientX < window.innerWidth / 2);
    tools.classList.toggle('top', event.clientY < window.innerHeight / 2);
  });
  button.addEventListener('lostpointercapture', () => {
    drag = null;
  });
  button.addEventListener('click', (event) => {
    // Pointer capture also delivers a click after a drag. Keyboard clicks have detail 0.
    if (!moved || !event.detail) toggle();
    moved = false;
  });

  function hide(event: Event) {
    event.preventDefault();
    tools.classList.add('dismissed');
    button.blur();
  }
  button.addEventListener('contextmenu', (event) => {
    if (floating()) hide(event);
  });
  button.addEventListener('keydown', (event) => {
    if (!floating() || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Escape') return hide(event);
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight';
    if (!horizontal && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    tools.classList.toggle(
      horizontal ? 'left' : 'top',
      event.key === 'ArrowLeft' || event.key === 'ArrowUp',
    );
  });
  const reveal = () => tools.classList.remove('dismissed');
  button.addEventListener('focus', reveal);
  return {
    reveal,
    update(language: DisplayLanguage, enabled: boolean) {
      const action = label(language, enabled ? 'disableAnalysis' : 'enableAnalysis');
      const status = label(language, enabled ? 'analysisOn' : 'analysisOff');
      const text = floating() ? 'DA' : status;
      if (button.textContent !== text) button.textContent = text;
      button.setAttribute('aria-pressed', String(enabled));
      button.setAttribute('aria-label', action);
      button.title = floating() ? status + ' · ' + label(language, 'switchHint') : action;
    },
  };
}

/** Development-only DOM inspector; delegates source analysis through explicit callbacks. */
export function startElementInspector(
  options: ElementInspectorOptions = {},
): ElementInspectorHandle {
  window.__DEVANALYST_INSPECTOR__?.stop();
  const host = document.createElement('devanalyst-inspector');
  host.setAttribute('data-devanalyst-overlay', '');
  // Host inline styles prevent common page CSS from moving/capturing the overlay.
  host.style.cssText =
    'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important;display:block!important;transform:none!important;';
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `
    #surface{--ui:"DevAnalyst Inter",system-ui,sans-serif;--mono:"DevAnalyst Mono",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;--edge:#172e532b;--hover:#2563eb10;--thumb:#64748b80;--shadow:0 12px 36px #13274a21,0 2px 6px #13274a12;color-scheme:light}
    #surface[data-theme=dark]{color-scheme:dark}
    #surface[data-theme=system]{color-scheme:light dark}
    *{box-sizing:border-box} [hidden]{display:none!important}
    button{font:inherit;font-weight:500;cursor:pointer;border:1px solid var(--edge);border-radius:7px;padding:5px 9px;background:var(--bg);color:var(--fg)}
    button:enabled:hover,#actions button:enabled:hover,#tools button[aria-pressed=false]:hover{background:color-mix(in srgb,var(--bg) 90%,var(--accent));border-color:#5484dc99}
    button:enabled:active{box-shadow:inset 0 1px 3px #0002}
    summary:hover{color:var(--accent)}
    button:focus-visible{outline:3px solid #db8a00;outline-offset:2px} button[aria-pressed=true]{background:#174ab5;color:white}
    #surface{--accent:#174ab5;--bg:#fff;--fg:#172033;--code-bg:#f6f8fa;--code-fg:#1f2328;--code-line:#d1d9e099;--code-muted:#59636e;--tok-string:#0a3069;--tok-tag:#116329;--tok-constant:#0550ae;--tok-keyword:#a40e26;--tok-function:#6639ba;--tok-type:#953800;--tok-variable:#0b6670;--tok-operator:#b0307c;font:13px/1.5 var(--ui);color:var(--fg)} #surface[data-theme=dark]{${darkColors}}
    @media(prefers-color-scheme:dark){#surface[data-theme=system]{${darkColors}}}
    #tools{position:fixed;bottom:6px;right:6px;z-index:2}
    #tools.left{left:6px;right:auto} #tools.top{top:6px;bottom:auto}
    #tools #analysis-toggle{width:32px;height:32px;min-height:0;padding:0;touch-action:none;user-select:none;font-size:11px;font-weight:750}
    #tools.dismissed #analysis-toggle{opacity:0;pointer-events:none}
    #tools button{pointer-events:auto;background:var(--bg);color:var(--fg);box-shadow:var(--shadow)} #tools button[aria-pressed=true]:hover{background:#123d99}
    #tools button[aria-pressed=true]{background:#174ab5;color:white}
    #analysis-toggle{min-height:40px;border-radius:20px;padding:8px 12px;font-weight:650}
    #analysis-toggle[aria-pressed=true]{background:#174ab5;color:white} #analysis-toggle[aria-pressed=false]{border-style:dashed}
    #panel,#menu{position:fixed;pointer-events:auto;background:var(--bg);color:var(--fg);border:1px solid var(--edge);border-radius:14px;box-shadow:var(--shadow);max-height:60vh;overflow:auto;max-width:calc(100vw - 16px)}
    #menu{padding:8px}
    #panel{--room:calc(100vh - 16px);--limit:min(60vh,var(--room));--width:min(460px,100vw - 16px);width:var(--width);left:clamp(8px,var(--x,8px),100vw - var(--width) - 8px);height:min(var(--limit),var(--body-height,100vh));max-height:var(--room);scrollbar-gutter:stable;overscroll-behavior:contain;overflow-anchor:none}
    #panel.expanded{--limit:min(78vh,760px,var(--room));--width:min(520px,100vw - 16px)}
    #panel-body{display:flow-root;padding:14px}
    #panel.loading{height:var(--limit)}
    #panel.loading .component-view::after{content:"";display:block;margin-top:14px;height:70px;background:linear-gradient(var(--edge) 0 0) 0 0/44% 8px,linear-gradient(var(--hover) 0 0) 0 22px/96% 8px,linear-gradient(var(--hover) 0 0) 0 42px/78% 8px,linear-gradient(var(--hover) 0 0) 0 62px/88% 8px;background-repeat:no-repeat}
    #panel,#panel *,#menu{scrollbar-width:thin;scrollbar-color:var(--thumb) transparent}
    @supports selector(::-webkit-scrollbar){
      #panel,#panel *,#menu{scrollbar-width:auto;scrollbar-color:auto}
      ::-webkit-scrollbar{width:10px;height:10px}
      ::-webkit-scrollbar-track{margin:8px}
      ::-webkit-scrollbar-thumb{background:var(--thumb);border:2px solid transparent;background-clip:padding-box;border-radius:10px}
      ::-webkit-scrollbar-thumb:hover{background-color:var(--code-muted)}
      ::-webkit-scrollbar-corner{background:transparent}
    }
    #panel pre,#panel code{font-family:var(--mono);font-variant-ligatures:none}
    @media(prefers-reduced-motion:no-preference){
      #panel{animation:appear 170ms cubic-bezier(.2,.75,.3,1)}
      #menu{transition:opacity 150ms ease-out,display 150ms allow-discrete}
      #menu[hidden]{opacity:0;pointer-events:none}
      @starting-style{#menu{opacity:0}}
      #panel.sized{transition:height 180ms ease-out,width 180ms ease-out}
      #panel.engaged{transition-property:height,width,left}
      #panel.moved,#panel.dragging{transition:height 180ms ease-out,width 180ms ease-out,box-shadow 150ms ease-out}
      button,summary{transition:background-color 120ms,border-color 120ms,color 120ms}
      @keyframes appear{from{opacity:0}to{opacity:1}}
    }
    #panel h3{font-size:12px;letter-spacing:.02em;margin:0 0 8px;color:var(--fg)}
    #panel p{margin:6px 0;overflow-wrap:anywhere;white-space:pre-wrap} #panel select,#panel input,#panel textarea{font:inherit;background:var(--bg);color:var(--fg);border:1px solid var(--edge);border-radius:7px;padding:6px;min-width:0}
    #panel a{color:var(--accent);overflow-wrap:anywhere;cursor:pointer} #surface[data-theme=dark] #panel a{color:#9fbeff}
    .inspection-controls,.inspection-copy,.inspection-filters{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}.inspection-filters input{flex:1;width:100%}
    .translation-card,.finding-sections>section{border-top:1px solid #8190a555;padding:12px 0 4px}.translated-text{border-left:3px solid #14b8a6;padding-left:10px}
    #panel .finding-sections h3{color:var(--accent);font-size:13px}
    .finding-sections [data-origin=ai] .finding{border-inline-start:3px solid var(--accent)}
    .finding-group h4{font-size:12px;margin:12px 0 6px}
    #panel .translate-runtime,#panel .translate-source{margin-top:8px;color:var(--accent)}
    .confidence{display:inline-block;border:1px solid currentColor;border-radius:20px;padding:1px 6px;margin:4px;font-size:10px;font-weight:650}.verified{color:#047857}.inferred{color:#a16207}.unknown{color:#64748b}
    .finding{padding:8px;border:1px solid #8190a555;border-radius:7px;margin:8px 0;overflow-wrap:anywhere}.finding-time,.cache-chip,.source-notice,.empty-evidence{font-size:11px;opacity:.85}
    .source-code{font:11.5px/1.65 var(--mono);white-space:pre-wrap;overflow-wrap:anywhere;tab-size:2;background:var(--code-bg);color:var(--code-fg);border:1px solid var(--code-line);padding:8px 10px;margin:6px 0;max-height:240px;overflow:auto;border-radius:8px;scrollbar-width:thin}
    .code-frame{position:relative;min-width:0;margin:6px 0}
    .code-frame:has(>pre[hidden]){display:none}
    #panel .code-frame>.source-code{margin:0;min-height:38px;padding-right:34px}
    #panel .code-frame>.code-copy{position:absolute;top:5px;right:10px;width:28px;height:28px;padding:0;display:grid;place-items:center;background:var(--code-bg);color:var(--code-muted);border:1px solid var(--code-line);border-radius:6px}
    #panel .code-frame>.code-copy:hover,#panel .code-frame>.code-copy:focus-visible{color:var(--accent);border-color:currentColor}
    .code-copy svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    #panel .code-frame>.code-copy[data-copied]{color:light-dark(#087352,#6ee7b7);border-color:currentColor}
    .code-copy-status{font-size:12px;color:light-dark(#a41730,#ffafb9)}
    .code-copy[data-copied]+.code-copy-status{position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}
    .source-code.numbered{padding:6px 0} .code-line{display:block;position:relative;padding:0 10px 0 46px} .code-line:hover{background:var(--code-line)}
    .technical-details .source-code{--tok-tag:light-dark(#005c9e,#71caff);--tok-string:light-dark(#176333,#a3e69a);--tok-function:light-dark(#6941ad,#c8a7ff);--tok-variable:light-dark(#304b89,#f0d58c);--tok-constant:light-dark(#9a4000,#ffb477);font-size:12px}
    .technical-details .tok-property{color:light-dark(#7640a3,#d4b4ff)}
    .technical-details .tok-type{color:light-dark(#006961,#59ddcc)}
    .technical-details :is(.tok-keyword,.tok-tag){font-weight:600}
    .code-line::before{content:attr(data-line);position:absolute;left:0;width:34px;text-align:right;color:var(--code-muted);font-size:10.5px}
    .code-file{display:block;padding:1px 10px 3px;color:var(--code-muted);font:600 10.5px/1.6 var(--ui);user-select:none} .code-file:not(:first-child){border-top:1px solid var(--code-line);margin-top:5px;padding-top:5px}
    #panel .code-notes{margin:4px 0 8px;max-height:none;font-size:11px} .code-notes .code-line{padding-left:10px} .code-notes .code-line::before{content:none}
    .tok-comment{color:var(--code-muted);font-style:italic} .tok-string{color:var(--tok-string)} .tok-tag{color:var(--tok-tag)} .tok-number,.tok-constant{color:var(--tok-constant)} .tok-keyword{color:var(--tok-keyword)} .tok-function{color:var(--tok-function)} .tok-type{color:var(--tok-type)} .tok-property{color:var(--tok-constant)} .tok-variable{color:var(--tok-variable)} .tok-operator{color:var(--tok-operator)}
    .method{font-weight:700;color:var(--tok-constant)} .method[data-method=GET]{color:var(--tok-tag)} .method[data-method=DELETE]{color:var(--tok-keyword)} .method[data-method=PUT],.method[data-method=PATCH]{color:var(--tok-type)}
    #waiting{position:fixed;width:26px;height:26px;border-radius:50%;background:var(--bg);box-shadow:0 1px 8px #0005;pointer-events:none;z-index:3;opacity:0;animation:waiting-in .15s .25s forwards}
    #waiting svg{display:block;width:100%;height:100%;transform:rotate(-90deg);fill:none;stroke-width:3;stroke-linecap:round} #waiting .track{stroke:#8190a540} #waiting .ring{stroke:#2563eb;stroke-dasharray:100;stroke-dashoffset:100;animation:waiting-ring linear forwards}
    @keyframes waiting-in{to{opacity:1}} @keyframes waiting-ring{to{stroke-dashoffset:0}}
    @media(prefers-reduced-motion:reduce){#waiting{animation:none;opacity:1}#waiting .ring{animation:none;stroke-dashoffset:30}}
    .call-trace{padding-left:22px;margin:6px 0}.call-trace li{padding:3px 0}
    .advanced-metadata summary{cursor:pointer;padding:8px 0}.advanced-metadata pre{max-height:180px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px}
    .flow-summary section{border-top:1px solid #8190a533;padding:8px 0}.flow-summary h4{font-size:12px;margin:0 0 6px}.flow-step{padding:5px 0}.flow-step p{display:inline;font-size:12px}.flow-step .value-binding{display:block;font-family:var(--mono)}.flow-step summary{font-size:11px;opacity:.8;cursor:pointer}.technical-details>summary{cursor:pointer;padding:10px 0;font-weight:600}.flow-explanation{border-left:2px solid #14b8a6;padding-left:8px}
    @media(max-width:480px){#panel,#panel.expanded{--width:calc(100vw - 16px)}.inspection-controls select{max-width:45%}}
    ${reviewStyles}
    .edit-source{margin:8px 0;padding:10px;border:1px solid #8190a555;border-radius:8px;overflow-wrap:anywhere}
    .edit-header{display:flex;align-items:flex-start;gap:8px;margin-bottom:8px}
    .edit-header strong{flex:1;min-width:0;font-size:12px;align-self:center}
    #panel .edit-close{flex:none;width:28px;height:28px;padding:0;font-size:20px;line-height:1}
    #panel .quick-edit{display:inline-flex;align-items:center;gap:6px;color:var(--accent);background:var(--hover);border:1px solid var(--edge);border-radius:7px;font-weight:600;padding:5px 10px;margin:0 0 8px}
    .quick-edit::before{content:'✎';font-size:16px}
    .edit-source .edit-suggestion{font-size:12px;overflow-wrap:anywhere;white-space:normal;margin-top:6px;color:var(--accent)}
    .edit-source .literal-value{font:inherit;background:var(--bg);color:var(--fg);border:1px solid var(--edge);border-radius:6px;min-width:0;flex:1;padding:7px}
    .edit-source .coding-payload{display:block;font-size:11px;white-space:pre-wrap;overflow:auto;max-height:160px;user-select:text}
    .edit-method,.edit-picker{display:grid;gap:3px;font-size:12px;margin:7px 0}
    .edit-method select,.edit-picker select{font:inherit;width:100%;min-width:0;padding:5px 6px;color:var(--fg);background:var(--bg);border:1px solid var(--edge);border-radius:6px}
    .edit-source .edit-impact{padding:6px 8px;background:var(--hover);border-left:3px solid var(--accent);opacity:1}
    .edit-source .edit-impact[data-shared=true]{border-left-color:#df9422}
    .edit-source textarea{min-width:0}
    .coding-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px 10px;margin-top:10px}
    .coding-options label{display:grid;gap:3px;font-size:11px;min-width:0}
    .coding-options select{min-width:0;width:100%;font-size:12px}
    .coding-preview{margin-top:8px}.coding-preview summary{cursor:pointer;font-weight:600;font-size:12px}
    .coding-preview>div{max-height:220px;overflow:auto;margin-top:6px}
    .coding-preview label{display:flex;align-items:center;gap:5px;font-size:11px}
    .coding-preview input[type=checkbox]{width:14px;height:14px;flex:none}
    .additional-attributes{min-width:0;border:1px solid var(--edge);border-radius:6px;font-size:12px;margin:0 0 8px}
    .additional-attributes label{white-space:pre-wrap;overflow-wrap:anywhere;font-family:var(--mono)}
    .coding-preview pre{max-height:140px;overflow:auto;white-space:pre-wrap}
    .edit-source p{margin:6px 0 0;font-size:11px;opacity:.85}
    #panel .ai-message.pending {color:var(--fg);font-size:12px;line-height:20px}
    .ai-message.pending::before {content:'';display:inline-block;vertical-align:-2px;width:11px;height:11px;border-radius:50%;border:2px solid var(--line,var(--edge));border-top-color:var(--accent);border-right-color:var(--accent);margin-right:8px}
    .ai-message.placeholder {margin:8px 0;min-height:142px;padding:14px 12px;border:1px solid var(--line,var(--edge));border-radius:7px;background:var(--surface,var(--hover))}
    .business-message.placeholder {border-inline-start:3px solid var(--accent)}
    .ai-message.placeholder::after {content:'';display:block;margin-top:17px;height:69px;--bar:linear-gradient(var(--line,var(--edge)) 0 0);background:var(--bar) 0 0/94% 9px,var(--bar) 0 20px/80% 9px,var(--bar) 0 40px/87% 9px,var(--bar) 0 60px/48% 9px;background-repeat:no-repeat}
    @media(prefers-reduced-motion:no-preference){
      .ai-message.pending::before {animation:ai-spin .9s linear infinite}
      .business-message.placeholder {border-inline-start:3px solid var(--accent)}
    .ai-message.placeholder::after {animation:ai-pulse 1.6s ease-in-out infinite alternate}
      @keyframes ai-spin {to{transform:rotate(360deg)}}
      @keyframes ai-pulse {to{opacity:.45}}
    }
    .followup{border-top:1px solid #8190a555;padding:12px 0 4px}.followup-log{list-style:none;padding:0;margin:0 0 8px}.followup-turn{border-left:2px solid #14b8a6;padding:2px 0 2px 8px;margin:8px 0}.followup-question{font-weight:600}.followup-answer p{display:inline}.followup-source{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:4px}.followup-source pre{flex-basis:100%}.followup-form{display:flex;gap:6px;align-items:flex-end}.followup-form textarea{flex:1;resize:vertical;min-height:2.6em;max-height:9em}
    #panel.passive{pointer-events:none} #panel.passive #actions{visibility:hidden}
    #hover-help{font-size:11px;opacity:.8;margin-top:8px} #panel{user-select:text}
    #menu{width:210px;display:grid;gap:6px} #heading{font-weight:650;font-size:15px;letter-spacing:-.015em;margin:0;min-width:0;flex:1;overflow-wrap:anywhere} #details{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0;max-height:280px;overflow:auto}
    #panel-header{display:flex;gap:8px;align-items:flex-start} #actions{display:flex;gap:4px;flex:none}
    #panel.pinned{scroll-padding-top:44px}
    #panel.pinned #panel-header{position:sticky;top:0;z-index:1;background:var(--bg);padding:6px 0;margin-top:-6px}
    #move-panel{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border-color:transparent;color:var(--code-muted);cursor:grab;touch-action:none;user-select:none}
    #move-panel svg{width:20px;height:20px;stroke:currentColor;stroke-width:3;stroke-linecap:round}
    #panel.dragging #move-panel{cursor:grabbing;color:var(--accent)}
    #panel.dragging{box-shadow:var(--shadow),0 16px 36px #10182833}
    #panel.moved{left:0;max-width:calc(var(--move-width) - 16px);--room:calc(var(--move-height) - 16px);translate:clamp(8px,var(--move-x),var(--move-width) - 100% - 8px) clamp(8px,var(--move-y),var(--move-height) - 100% - 8px)}
    #actions button{width:28px;height:28px;padding:5px;line-height:0;border-color:transparent} #actions button[aria-pressed=true]:hover{background:#123d99} #actions button:disabled{opacity:.4;cursor:default}
    #actions svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
    #hint{font-size:12px;opacity:.8;margin-bottom:4px;overflow-wrap:anywhere} #status{font-size:12px;margin-top:6px} #recovery{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin:6px 0;font-size:12px} #recovery span:empty+button{margin-left:-10px} #recovery[hidden],#recovery button[hidden]{display:none} #recovery button[aria-disabled=true]{opacity:.65;cursor:default} #ai-status{font-size:11px;opacity:.8;margin:2px 0 6px} #diagnostics{font-size:11px;opacity:.8}
    .component-card .card-translation{font-weight:600} .component-card dl{display:grid;grid-template-columns:max-content 1fr;gap:3px 10px;margin:8px 0 0;font-size:12px} .component-card dt{opacity:.7} .component-card dd{margin:0;overflow-wrap:anywhere} .component-card .confidence{margin:0 0 0 4px}
    .analysis-tools{display:flex;flex-wrap:wrap;gap:5px;margin:8px 0;font-size:12px}
    .analysis-tools button{padding:4px 7px} .analysis-tools button[aria-pressed=true]:hover{background:#123d99}
    .analysis-results{overflow-wrap:anywhere} .analysis-results details{border-top:1px solid var(--edge);padding:5px 0}
    .analysis-results summary{font-weight:600} .analysis-results .long{display:block;margin-top:4px}
    .analysis-results .case-summary{font-size:12px}
    .analysis-results input{box-sizing:border-box;width:100%;background:var(--bg);color:var(--fg);border:1px solid var(--edge);border-radius:6px;padding:7px;margin:6px 0}
    .component-view{font-size:13px} .component-view p,.component-view ul,.component-view ol{margin:4px 0;padding:0} .component-view ul{list-style:none} .component-view ol{padding-left:20px}
    .component-section{border-top:1px solid #8190a555;padding:8px 0 4px;margin-top:8px} #panel .component-section h3{margin:0 0 4px;font-size:12.5px}
    .section-count{font-weight:500;opacity:.7;margin-left:6px;font-size:11px} .section-note{font-size:11.5px;opacity:.85}
    .component-view code{font:11.5px/1.5 var(--mono);background:var(--code-bg);color:var(--code-fg);border:1px solid var(--code-line);border-radius:5px;padding:0 4px;overflow-wrap:anywhere;box-decoration-break:clone;-webkit-box-decoration-break:clone} .component-view code.long{display:block;padding:4px 8px;margin:4px 0;border-radius:7px}
    .component-view summary{cursor:pointer;padding:3px 0;overflow-wrap:anywhere} .component-view details>:not(summary){margin-left:14px}
    .inspection-details .component-view{min-width:0}
    .inspection-details .component-view>details>summary{font-weight:600;padding:6px 0}
    .inspection-details .component-view>details>:not(summary){margin-left:0}
    .inspection-details .translations li{padding:5px 0}
    .inspection-details .translations [aria-current=true]{background:color-mix(in srgb,var(--accent) 10%,transparent)}
    .translations li{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:3px 0;border-bottom:1px solid #8190a526;overflow-wrap:anywhere} .translations .translated{font-weight:600} .translations .pending{opacity:.5;font-weight:400}
    .translation-target{display:flex;align-items:center;gap:6px;margin:6px 0 2px;font-size:12px} #panel .translation-target select{padding:2px 4px}
    .component-trail{display:flex;flex-wrap:wrap;gap:4px;align-items:center;font-size:12px;margin-top:4px} #panel .component-link{border:0;background:none;padding:0;color:var(--accent);text-align:left;overflow-wrap:anywhere} #panel .component-link:hover{text-decoration:underline} #surface[data-theme=dark] #panel .component-link{color:#9fbeff}
    .box.tree-preview{border-color:#0d9488;background:#14b8a626}
    .overview-tree{min-width:0}
    .overview-tree ul{margin:0;padding:0;list-style:none}
    .overview-tree ul ul:not(:empty){margin-left:11px;padding-left:5px;border-left:1px solid var(--edge)}
    .overview-tree .component-tree{max-height:min(32vh,260px);overflow:auto;scrollbar-width:thin}
    .tree-row,.tree-picker{display:flex;align-items:center;gap:3px}
    .tree-row{border-radius:5px;padding-right:3px}
    .tree-row:hover{background:var(--hover)}
    .tree-row:has([aria-current=true]),.tree-picker [aria-current=true]{background:color-mix(in srgb,var(--accent) 12%,transparent);box-shadow:inset 3px 0 var(--accent)}
    .tree-row button,.tree-picker button{font:12px/1.45 var(--mono);min-height:26px;border:0;background:transparent;padding:3px 5px}
    .tree-row .tree-toggle,.tree-row .tree-source{display:grid;place-items:center;flex:none;width:24px;padding:0}
    .tree-toggle:before{content:"";width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(-45deg)}
    .tree-toggle[aria-expanded=true]:before{transform:rotate(45deg)}
    .tree-row .tree-name{overflow-wrap:anywhere;min-width:0;text-align:left}
    .tree-name[aria-current=true]{color:var(--accent);font-weight:700}
    .tree-instance{font:600 11px var(--mono);color:var(--accent);padding:2px 4px}
    .overview-tree li>.section-note:not(:empty){padding:2px 0 5px 27px}
    .tree-toggle[hidden]+.tree-name{margin-left:27px}
    .tree-row .tree-source{margin-left:auto;opacity:.75}
    .tree-source svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linejoin:round}
    .tree-picker{flex-wrap:wrap;padding-left:25px}
    .tree-picker button{border:1px solid var(--edge)}
    .component-tree li{padding:1px 0;overflow-wrap:anywhere} .component-tree .branch{opacity:.5} .tree-root{font-weight:650} .tree-note{font-size:11.5px;opacity:.8} .on-error{color:#b45309;font-weight:600} #surface[data-theme=dark] .on-error{color:#fcd34d}
    .condition{padding:2px 0} .component-view .requirements,.component-view .consequences{list-style:disc;padding-left:18px} .component-view li{overflow-wrap:anywhere}
    .component-view .summary{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:4px 10px;margin:4px 0} .summary dt{font-size:11.5px;opacity:.75;line-height:1.7} .summary dd{margin:0;overflow-wrap:anywhere} .summary dd p{margin:0 0 3px}
    .phase{border-left:2px solid #8190a555;padding-left:10px;margin-top:6px} .phase[data-moment=error]{border-color:#b45309} #surface[data-theme=dark] .phase[data-moment=error]{border-color:#fcd34d} .component-view .phase-title{font-weight:600;font-size:11.5px;margin:0} .phase-title .section-note{font-weight:400}
    @media(prefers-color-scheme:dark){#surface[data-theme=system] #panel .component-link{color:#9fbeff} #surface[data-theme=system] .on-error{color:#fcd34d}}
    .more-options{border-top:1px solid #8190a555;margin-top:8px} .more-options>summary{cursor:pointer;padding:10px 0;font-weight:600}
    .task-models{border:1px solid var(--edge);border-radius:10px;padding:10px 12px;margin:10px 0;font-size:12px;color:var(--fg);background:var(--bg)}
    #ai-switch{position:fixed;top:16px;left:50%;transform:translateX(-50%);width:max-content;max-width:min(90vw,560px);pointer-events:none;z-index:2147483647;border-radius:10px;background:#182844;color:#fff;padding:11px 16px;box-shadow:0 4px 24px #0003;font:500 13px/1.5 system-ui}
    .chat-provider{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:4px 0 8px;color:var(--muted);font-size:12px}
    .chat-provider select{min-width:0;max-width:58%}
    .task-models small{display:block;overflow-wrap:anywhere;color:var(--muted);margin-bottom:4px}
    .task-models .model-header,.task-models>div:last-child{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}
    .task-models .model-header>div{display:flex;gap:3px;padding:3px;border-radius:7px;background:var(--surface)}
    #panel .task-models button{padding:5px 9px;font-size:12px;border-radius:5px}
    #panel .task-models button:disabled{opacity:.55;cursor:default}
    #panel .task-models button[aria-pressed=true],#panel .task-models>div:last-child button:last-child{color:white;background:#235fc9;border-color:#235fc9}
    .task-models>section:not([hidden])+.model-header{border-top:1px solid var(--edge);padding-top:10px}
    .task-models label{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:8px;align-items:center;padding:3px 0}
    #panel .task-models select{min-width:0;width:100%;padding:4px 6px;font-size:12px}
    .task-models p{margin:6px 0 10px;color:var(--muted);line-height:1.45}
    .task-models [role=status]{margin-right:auto;overflow-wrap:anywhere}
    .box:is(.component,.text-selection){background:transparent;border-style:dashed}
    .box{position:fixed;border:2px solid #2563eb;background:#2563eb18;pointer-events:none}
    .box.active-selection{background:transparent}
    .box.active-selection.coincident{outline:2px solid #2563eb;outline-offset:1px;border-color:transparent}
    #surface[data-theme=dark] .verified{color:#6ee7b7} #surface[data-theme=dark] .inferred{color:#fde68a} #surface[data-theme=dark] .unknown{color:#cbd5e1}
    @media(prefers-color-scheme:dark){#surface[data-theme=system] .verified{color:#6ee7b7} #surface[data-theme=system] .inferred{color:#fde68a} #surface[data-theme=system] .unknown{color:#cbd5e1}}
  `;
  shadow.append(style);
  const surface = document.createElement('div');
  surface.id = 'surface';
  surface.dataset['theme'] = options.theme ?? 'system';
  shadow.append(surface);
  function make<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    id: string,
    parent: Node = surface,
  ): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.id = id;
    parent.appendChild(node);
    return node;
  }
  const boxes = make('div', 'boxes');
  boxes.setAttribute('aria-hidden', 'true');
  const tools = make('div', 'tools');
  tools.setAttribute('role', 'group');
  tools.setAttribute('aria-label', 'DevAnalyst');
  const analysisToggle = make('button', 'analysis-toggle', tools);
  analysisToggle.type = 'button';
  const analysisSwitch = bindAnalysisSwitch(tools, analysisToggle, () =>
    setAnalysisEnabled(!analysisEnabled),
  );
  const shortcuts = options.shortcuts ?? {
    toggle: 'Alt+Shift+KeyI',
    pin: 'Alt+KeyP',
    copy: 'Alt+KeyC',
  };
  const matchesShortcut = (event: KeyboardEvent, value: string): boolean => {
    const parts = value.split('+');
    return (
      event.code === parts.at(-1) &&
      event.altKey === parts.includes('Alt') &&
      event.ctrlKey === parts.includes('Control') &&
      event.metaKey === parts.includes('Meta') &&
      event.shiftKey === parts.includes('Shift')
    );
  };
  const panel = make('section', 'panel');
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Element inspector');
  const body = make('div', 'panel-body', panel);
  const header = make('div', 'panel-header', body);
  const grip = make('button', 'move-panel', header);
  grip.type = 'button';
  const movement = enablePanelMovement(panel, grip);
  const heading = make('h2', 'heading', header);
  const actions = make('div', 'actions', header);
  const hint = make('div', 'hint', body);
  // Shown only when something needs attention; routine state lives in #diagnostics.
  const status = make('div', 'status', body);
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const recovery = make('div', 'recovery', body);
  recovery.hidden = true;
  const recoveryText = make('span', '', recovery);
  recoveryText.setAttribute('role', 'status');
  const recover = button('', recovery, () => recoverNow());
  const aiLine = make('div', 'ai-status', body);
  aiLine.setAttribute('role', 'status');
  const providerControls = make('div', 'provider-controls', body);
  providerControls.className = 'translation-target';
  const providerLabel = make('label', '', providerControls);
  providerLabel.htmlFor = 'ai-provider';
  const providerSelect = make('select', 'ai-provider', providerControls);
  const autoOption = make('option', '', providerSelect);
  autoOption.value = 'auto';
  for (const name of ['claude', 'codex']) {
    const option = make('option', '', providerSelect);
    option.value = name;
    option.textContent = name === 'claude' ? 'Claude Code' : 'Codex';
  }
  providerSelect.addEventListener('change', () => {
    const choice = providerSelect.value;
    if (choice === 'auto' || choice === 'claude' || choice === 'codex')
      options.onProvider?.(choice);
    providerSelect.value = window.__DEVANALYST_BRIDGE__?.getSnapshot().ai?.routing?.selection ?? '';
  });
  const checkProvider = button('', providerControls, () => options.onProvider?.('check'));
  const details = make('pre', 'details', body);
  details.tabIndex = 0;
  const hoverHelp = make('p', 'hover-help', body);
  function button(label: string, parent: Node, action: () => void): HTMLButtonElement {
    const node = make('button', '', parent);
    node.textContent = label;
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }
  const pin = button('', actions, () => togglePin());
  pin.setAttribute('aria-pressed', 'false');
  const closeAction = button('', actions, () => {
    setInspecting(false);
    restoreFocus();
  });
  const menu = make('div', 'menu');
  menu.hidden = true;
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', 'DevAnalyst inspection');
  const inspectAction = button('Inspect element', menu, () => {
    menu.hidden = true;
    pinned = true;
    detailed = true;
    refreshMetadata();
    render();
    pin.focus();
  });
  inspectAction.setAttribute('role', 'menuitem');
  const copyDOMAction = button('Copy DOM metadata', menu, () => {
    menu.hidden = true;
    void copy();
  });
  copyDOMAction.setAttribute('role', 'menuitem');
  const closeMenuAction = button('Close menu', menu, () => {
    menu.hidden = true;
    restoreFocus();
  });
  closeMenuAction.setAttribute('role', 'menuitem');
  document.documentElement.append(host);

  let disposed = false;
  let analysisEnabled = true;
  let inspecting = false;
  let pinned = false;
  let hoverDismissed = false;
  /** Preview kept open by a host click. Nearby native controls must remain clickable. */
  let clickedPreview: Element | null = null;
  let panelEngaged = false,
    pointerInPanel = false,
    focusInPanel = false;
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  let detailed = false;
  let explicitlySelected = false;
  let deferExplanation = false;
  let pointerSelection = false;
  let selected: Element | null = null;
  /** Component around the hovered element; hover describes and outlines this, not the element. */
  let boundary: ComponentBoundary | null = null;
  /** Keep the exact inspected element as well as the component that allows text picks. */
  let translationScope: (ComponentBoundary & { active: Element }) | null = null;
  /** Alt+hover and inspection mode outline the exact element that a click would select. */
  let exact = false;
  let lastExact = false;
  /** Element whose card placement follows: the component, or the element when that is too tall. */
  let anchor: Element | null = null;
  let anchored: Element | null = null;
  let anchorOffset = 0;
  let ignored: Element | null = null;
  let candidate: Element | null = null;
  let candidatePrecise = false;
  const hoverDelay = options.hoverDelayMs ?? 2000;
  /** Ring next to the pointer that fills while the popup is about to open. */
  let waiting: HTMLElement | null = null;
  let waitingOwner: Element | null = null;
  /** Where the pointer rested, relative to the selected element; large areas place the card here. */
  let restPoint: { x: number; y: number } | null = null;
  /** Set while the card is placed at the pointer instead of beside an element. */
  let atPointer: { x: number; y: number; width: number; height: number } | null = null;
  let metadata: ElementMetadata | null = null;
  let error: Label | null = null;
  let notice: Label | null = null;
  let previousFocus: Element | null = null;
  let frame = 0;
  let extractTimer: ReturnType<typeof setTimeout> | undefined;
  let discoveryTimer: ReturnType<typeof setTimeout> | undefined;
  let positionsChanged = false;
  let lastPoint: { x: number; y: number; doc: Document } | null = null;
  const cleanups: (() => void)[] = [];
  const documents = new Map<Document, () => void>();
  const roots = new Map<Node, MutationObserver>();
  const frames = new Map<HTMLIFrameElement, () => void>();
  const observer = new ResizeObserver(() => schedule());
  let displayLanguage = options.language ?? 'en';
  let displayTheme = options.theme ?? 'system';
  let translationLanguage: TranslationLanguage = 'vi';
  try {
    const stored: unknown = JSON.parse(localStorage.getItem('devanalyst.display.v1') ?? 'null');
    if (
      stored &&
      typeof stored === 'object' &&
      'language' in stored &&
      ['en', 'vi', 'ja'].includes(String(stored.language))
    ) {
      if (stored.language === 'en' || stored.language === 'vi' || stored.language === 'ja')
        displayLanguage = stored.language;
    }
    if (
      stored &&
      typeof stored === 'object' &&
      'theme' in stored &&
      (stored.theme === 'system' || stored.theme === 'light' || stored.theme === 'dark')
    )
      displayTheme = stored.theme;
    if (
      stored &&
      typeof stored === 'object' &&
      'translation' in stored &&
      (stored.translation === 'vi' || stored.translation === 'en')
    )
      translationLanguage = stored.translation;
  } catch {
    notice = 'preferencesMemory';
  }
  surface.dataset['theme'] = displayTheme;
  options.onTranslationLanguage?.(translationLanguage);
  function savePreferences(): void {
    try {
      localStorage.setItem(
        'devanalyst.display.v1',
        JSON.stringify({
          language: displayLanguage,
          theme: displayTheme,
          translation: translationLanguage,
        }),
      );
    } catch {
      notice = 'preferencesMemory';
    }
  }
  const content = createInspectionPanel(body, details, actions, {
    ...(options.models ? { models: options.models } : {}),
    ide: options.layout === 'ide',
    surface,
    ...(options.openSource ? { openSource: options.openSource } : {}),
    language: displayLanguage,
    theme: displayTheme,
    mode: () => {
      deferExplanation = false;
      detailed = !detailed;
      pinned = true;
      explicitlySelected = detailed;
      render();
    },
    preferences: (language, theme) => {
      displayLanguage = language;
      displayTheme = theme;
      surface.dataset['theme'] = theme;
      schedule();
      savePreferences();
    },
    translation: translationLanguage,
    translate: (language) => {
      translationLanguage = language;
      savePreferences();
      options.onTranslationLanguage?.(language);
      schedule();
    },
    ...(options.onTranslateRuntimeText ? { translateRuntime: options.onTranslateRuntimeText } : {}),
    copy: (value) => {
      void copyValue(value);
    },
    ...(options.coding ? { coding: options.coding } : {}),
    editLocation() {
      if (!selected || !selected.isConnected || privateElement(selected)) return {};
      const chain = componentChain(selected);
      const parent = chain[1]?.element;
      if (!parent || privateElement(parent)) return {};
      const mapping = resolveElementSource(parent);
      if (mapping.status !== 'VERIFIED') return {};
      const instance = componentTarget(chain)?.instance;
      return {
        parent: {
          elementId: mapping.elementId,
          file: mapping.source.file,
          revision: mapping.revision,
          tag: parent.localName.toLowerCase(),
          kind: 'component',
        },
        ...(instance ? { instance } : {}),
      };
    },
    ...(options.onReviewEdit ? { reviewEdit: options.onReviewEdit } : {}),
    // Keep direct Quick Edit active through language changes and reinspection.
    ...(options.onExplain ? { explain: options.onExplain } : {}),
    ...(options.onTranslateSource ? { translateSource: options.onTranslateSource } : {}),
    ...(options.onAsk ? { ask: options.onAsk } : {}),
  });
  const components = options.components;
  const view = components
    ? createComponentView(content.component, {
        openEvidence: content.openEvidence,
        ...(options.openSource ? { openSource: options.openSource } : {}),
        describe: (target) => components.describe(target),
        retry: () => {
          components.cancel();
          render();
        },
        navigated: () => {
          panel.scrollTop = 0;
          render();
        },
      })
    : null;
  let highlighted: readonly Element[] = [];
  const tree = createOverviewTree(
    (element) => select(element, true),
    (elements) => {
      if (!elements.length && !highlighted.length) return;
      highlighted = elements;
      schedule();
    },
    content.openEvidence,
  );
  actions.append(closeAction);
  body.append(hoverHelp);
  // Only the master on/off control floats. Explicit selection is a panel action
  // so leaving selection mode cannot be mistaken for disabling passive hover.
  const extra = document.createElement('div');
  const renderModels = options.models ? createModelSettings(content.more, options.models) : null;
  extra.className = 'inspection-copy';
  content.more.append(extra);
  const copyAction = button('', extra, () => {
    void copy();
  });
  const launch = button('', extra, () => setInspecting(!inspecting));
  launch.id = 'launch';
  launch.setAttribute('aria-pressed', 'false');
  launch.setAttribute('aria-keyshortcuts', shortcuts.toggle.replace('Key', ''));
  const diagnostics = make('p', 'diagnostics', content.more);

  const ide =
    options.layout === 'ide'
      ? createIdePanel(
          panel,
          body,
          content,
          {
            header,
            actions,
            hint,
            inspect: (element) => select(element, true),
            openChat: () => {
              detailed = pinned = explicitlySelected = true;
            },
            close: closeAction,
            aiLine,
            providerControls,
            tools,
            toggle: analysisToggle,
          },
          render,
          () => {
            notice = 'preferencesMemory';
          },
          options.components?.previewStep,
          options.components?.testTargets,
        )
      : null;
  const quickEdit = button('', body, () => {
    if (quickEdit.hidden || !selected || !selected.isConnected || privateElement(selected)) return;
    deferExplanation = true;
    pinned = detailed = explicitlySelected = true;
    if (ide) ide.edit();
    else render();
    content.openEdit();
  });
  quickEdit.className = 'quick-edit';
  hint.after(quickEdit);
  function chrome(): void {
    analysisSwitch.update(displayLanguage, analysisEnabled);
    launch.hidden = !analysisEnabled;
    text(launch, label(displayLanguage, inspecting ? 'inspecting' : 'inspect'));
    setIcon(pin, 'pin', label(displayLanguage, pinned ? 'unpin' : 'pin'));
    grip.hidden = !pinned;
    panel.classList.toggle('pinned', pinned);
    setIcon(grip, 'move', label(displayLanguage, 'movePanel'));
    text(copyAction, label(displayLanguage, 'copyMetadata'));
    setIcon(closeAction, 'close', label(displayLanguage, 'close'));
    text(inspectAction, label(displayLanguage, 'inspectElement'));
    text(copyDOMAction, label(displayLanguage, 'copyDOM'));
    text(closeMenuAction, label(displayLanguage, 'closeMenu'));
    panel.setAttribute('aria-label', label(displayLanguage, 'inspector'));
  }
  chrome();
  function togglePin(preserveFocus = false): void {
    pinned = !pinned;
    if (!pinned) {
      movement.stop();
      if (shadow.activeElement === grip) pin.focus({ preventScroll: true });
    }
    if (!pinned && !preserveFocus) {
      panelEngaged = false;
      pointerInPanel = false;
      focusInPanel = false;
      hoverDismissed = true;
      detailed = false;
      explicitlySelected = false;
      lastPoint = null;
      candidate = selected;
      clearTimeout(releaseTimer);
      releaseTimer = undefined;
    }
    render();
  }
  function restoreFocus(): void {
    if (
      previousFocus?.isConnected &&
      'focus' in previousFocus &&
      typeof previousFocus.focus === 'function'
    )
      previousFocus.focus({ preventScroll: true });
    previousFocus = null;
  }
  function cancelHover(): void {
    clearTimeout(hoverTimer);
    hoverTimer = undefined;
    waiting?.remove();
    waiting = null;
    waitingOwner = null;
  }
  function placeWaiting(): void {
    const point = waiting && lastPoint ? viewportPoint(lastPoint) : null;
    if (!waiting || !point) return;
    waiting.style.left = `${Math.max(4, Math.min(point.x + 14, window.innerWidth - 30))}px`;
    waiting.style.top = `${Math.max(4, Math.min(point.y + 16, window.innerHeight - 30))}px`;
  }
  function startWaiting(): void {
    waiting?.remove();
    waiting = make('div', 'waiting');
    waiting.setAttribute('aria-hidden', 'true');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 26 26');
    for (const name of ['track', 'ring']) {
      const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('class', name);
      circle.setAttribute('cx', '13');
      circle.setAttribute('cy', '13');
      circle.setAttribute('r', '8');
      circle.setAttribute('pathLength', '100');
      if (name === 'ring') circle.style.animationDuration = `${hoverDelay}ms`;
      svg.append(circle);
    }
    waiting.append(svg);
    placeWaiting();
  }
  // Measure the unconstrained content, never the animated viewport itself.
  function measureBody(): void {
    if (panel.hidden || panel.inert) return;
    panel.style.setProperty('--body-height', `${body.offsetHeight + 2}px`);
  }
  const bodyObserver = new ResizeObserver(measureBody);
  bodyObserver.observe(body);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let exit: Animation | undefined;
  function finishExit(): void {
    exit?.cancel();
    exit = undefined;
    panel.hidden = true;
    panel.classList.remove('sized', 'moved');
    view?.reset();
  }
  function hidePanel(): void {
    if (panel.hidden || panel.inert) return;
    panel.inert = true;
    if (disposed || reducedMotion.matches || document.hidden) {
      finishExit();
      return;
    }
    const fade = panel.animate([{ opacity: getComputedStyle(panel).opacity }, { opacity: 0 }], {
      duration: 150,
      easing: 'ease-out',
    });
    exit = fade;
    fade.onfinish = () => {
      if (exit === fade) finishExit();
    };
  }
  function close(): void {
    clickedPreview = null;
    tree.reset();
    content.resetEdits();
    ide?.close();
    analysisSwitch.update(displayLanguage, analysisEnabled);
    movement.stop();
    hidePanel();
    options.onClose?.();
    components?.cancel();
    explicitlySelected = false;
    pointerSelection = false;
    panelEngaged = false;
    pointerInPanel = false;
    focusInPanel = false;
    cancelHover();
    clearTimeout(recoveryTimer);
    recovering = false;
    clearTimeout(releaseTimer);
    releaseTimer = undefined;
    selected = null;
    boundary = null;
    translationScope = null;
    anchor = null;
    exact = false;
    candidate = null;
    lastPoint = null;
    metadata = null;
    pinned = false;
    detailed = false;
    error = null;
    notice = null;
    clearTimeout(extractTimer);
    extractTimer = undefined;
    observer.disconnect();
    menu.hidden = true;
    boxes.replaceChildren();
  }
  function setInspecting(enabled: boolean): void {
    if (disposed || !analysisEnabled) return;
    if (enabled) analysisSwitch.reveal();
    inspecting = enabled;
    launch.setAttribute('aria-pressed', String(enabled));
    chrome();
    if (!enabled) close();
  }
  function releaseObservation(): void {
    documents.forEach((release) => release());
    frames.forEach((release) => release());
    roots.forEach((mutation) => mutation.disconnect());
    documents.clear();
    frames.clear();
    roots.clear();
  }
  function setAnalysisEnabled(enabled: boolean): void {
    if (disposed || analysisEnabled === enabled) return;
    const focus = shadow.activeElement;
    const restoreToggle =
      !!focus && (panel.contains(focus) || menu.contains(focus) || focus === launch);
    if (!enabled) {
      content.reviewPopup.dispose();
      setInspecting(false);
    }
    analysisEnabled = enabled;
    if (!enabled) {
      finishExit();
      cancelAnimationFrame(frame);
      frame = 0;
      clearTimeout(discoveryTimer);
      discoveryTimer = undefined;
      previousFocus = null;
      releaseObservation();
    } else {
      attach(document);
      discover();
    }
    chrome();
    if (restoreToggle) analysisToggle.focus({ preventScroll: true });
    options.onAnalysisEnabled?.(enabled);
  }
  function owned(event: Event): boolean {
    return event.composedPath().includes(host);
  }
  function target(event: Event): Element | null {
    const node = event.composedPath().find((node) => 'nodeType' in node && node.nodeType === 1);
    // Elements inside same-origin iframe belong to another realm.
    return node && 'nodeType' in node && node.nodeType === 1 ? (node as Element) : null;
  }
  function hit(doc: Document, x: number, y: number): Element | null {
    let element = doc.elementFromPoint(x, y);
    for (let depth = 0; element?.shadowRoot && depth < 16; depth += 1) {
      const next = element.shadowRoot.elementFromPoint(x, y);
      if (!next || next === element) break;
      element = next;
    }
    return element === host || host.contains(element) ? null : element;
  }
  function select(
    element: Element | null,
    full: boolean,
    priority: 'hovered' | 'selected' = 'selected',
    precise = full,
    scope: ComponentBoundary | null = null,
  ): void {
    if (!element || element === host || disposed || !analysisEnabled) return;
    try {
      options.onPriority?.(element, priority);
    } catch {
      error = 'priorityUnavailable';
    }
    if (priority === 'selected' || element !== selected) deferExplanation = false;
    if (priority === 'selected') explicitlySelected = true;
    else if (element !== selected) explicitlySelected = false;
    const scopeChanged = scope?.element !== translationScope?.element;
    if (scopeChanged) translationScope = scope ? { ...scope, active: selected ?? element } : null;
    if (element === selected && full === detailed && precise === exact && !scopeChanged) return;
    if (full || clickedPreview !== element) clickedPreview = null;
    exact = precise;
    observer.disconnect();
    observer.observe(element);
    if (translationScope && translationScope.active !== element)
      observer.observe(translationScope.active);
    if (element === selected && full === detailed) {
      render();
      return;
    }
    selected = element;
    boundary = resolveComponentBoundary(element);
    const point = priority === 'hovered' && lastPoint ? viewportPoint(lastPoint) : null,
      bounds = point && rects(element)[0];
    restPoint = point && bounds ? { x: point.x - bounds.x, y: point.y - bounds.y } : null;
    hoverDismissed = false;
    detailed = full;
    metadata = null;
    notice = null;
    error = null;
    // An explicit selection needs its metadata immediately. Avoid laying out an empty
    // panel and waiting for a second task before starting both requests.
    clearTimeout(extractTimer);
    if (full) {
      extractTimer = undefined;
      refreshMetadata();
      return;
    }
    extractTimer = setTimeout(() => {
      extractTimer = undefined;
      refreshMetadata();
    }, 100);
    render();
  }
  function refreshMetadata(): void {
    if (!selected?.isConnected || disposed || !analysisEnabled) return;
    boundary = resolveComponentBoundary(selected);
    try {
      metadata = extractElementMetadata(selected);
      error = null;
    } catch {
      metadata = null;
      error = 'metadataUnavailable';
    }
    render();
  }
  function bridgeStatus(snapshot: BrowserBridgeSnapshot | undefined): string {
    return problem(snapshot) || label(displayLanguage, 'connected');
  }
  function renderProviders(ai: BrowserBridgeSnapshot['ai'] | undefined) {
    const route = ai?.routing;
    providerControls.hidden = !route;
    if (!route) return;
    providerLabel.hidden = providerSelect.hidden = !route.switchable;
    text(providerLabel, label(displayLanguage, 'aiProvider'));
    text(autoOption, label(displayLanguage, 'aiAuto'));
    text(checkProvider, label(displayLanguage, 'aiCheck'));
    checkProvider.disabled = ai?.state === 'checking';
    autoOption.disabled = autoOption.hidden = !route.automatic;
    if (providerSelect.value !== route.selection) providerSelect.value = route.selection;
  }
  /** Whether the configured CLI can be used; empty while the server has not said. */
  function aiSummary(snapshot: BrowserBridgeSnapshot | undefined): string {
    const ai = snapshot?.status === 'connected' ? snapshot.ai : null;
    if (!ai) return '';
    if (ai.state === 'off') return label(displayLanguage, 'aiStatusOff');
    if (ai.state === 'checking') return label(displayLanguage, 'aiStatusChecking');
    if (ai.state === 'ready')
      return label(
        displayLanguage,
        ai.verification === 'inference-verified' ? 'aiStatusVerified' : 'aiStatusLogin',
      );
    const known: Readonly<Record<string, Label>> = {
      CLI_NOT_INSTALLED: 'aiStatusNotInstalled',
      AI_AUTH_UNAVAILABLE: 'aiStatusSignedOut',
      AI_CLI_INCOMPATIBLE: 'aiStatusIncompatible',
      AI_QUOTA_EXHAUSTED: 'aiStatusQuota',
    };
    const code = ai.error ?? label(displayLanguage, 'unknown');
    const key = known[code];
    return key
      ? label(displayLanguage, key)
      : label(displayLanguage, 'aiStatusUnavailable').replace('{code}', code);
  }
  /** Routine connection states are silent; only conditions that limit the result are reported. */
  function problem(snapshot: BrowserBridgeSnapshot | undefined): string {
    if (snapshot?.status === 'connecting') return label(displayLanguage, 'connecting');
    if (snapshot?.status !== 'connected') return label(displayLanguage, 'disconnected');
    if (!snapshot.lastError) return '';
    return label(
      displayLanguage,
      snapshot.lastErrorScope === 'cache' ? 'cacheWarning' : 'bridgeError',
    );
  }
  let recoveryKey = '',
    recoverySince = 0,
    recovering = false,
    recoveryTimer: ReturnType<typeof setTimeout> | undefined;
  /** Asks again for the element that is still selected, with its current source and route. */
  function recoverNow(): void {
    if (recovering) return;
    recovering = true;
    const bridge = window.__DEVANALYST_BRIDGE__;
    if (bridge?.getSnapshot().status === 'failed') bridge.reconnect();
    else {
      options.onRetryInspection?.();
      if (components?.getSnapshot()?.state === 'FAILED') components.cancel();
    }
    render();
  }
  /** Explains a missing or slow result, and keeps the button in place while it is asked again. */
  function renderRecovery(
    bridge: BrowserBridgeSnapshot | undefined,
    inspection: InspectionSnapshot | null,
    facts: ComponentSnapshot | null,
  ): void {
    clearTimeout(recoveryTimer);
    const lost = bridge?.status === 'failed' && detailed;
    const failedFacts = facts?.state === 'FAILED' && canRetry(facts.error);
    const probe = bridge?.status === 'connected' && detailed && explicitlySelected;
    const kindOf = (elapsed: number) => (probe ? analysisNotice(inspection, elapsed) : null);
    const kind = lost ? 'lost' : failedFacts ? 'failed' : kindOf(0)?.kind;
    const key = kind ? kind + ':' + (inspection?.requestId ?? '') : '';
    if (key !== recoveryKey) {
      recoveryKey = key;
      recoverySince = performance.now();
    }
    const after = lost || failedFacts ? 0 : (kindOf(performance.now() - recoverySince)?.after ?? 0);
    if (after) recoveryTimer = setTimeout(schedule, after + 20);
    const settled = kind === 'failed' || kind === 'lost' || kind === 'stale';
    const waiting =
      bridge?.status === 'connecting' ||
      bridge?.status === 'reconnecting' ||
      bridge?.status === 'disconnected' ||
      kind === 'slow' ||
      facts?.state === 'ANALYZING';
    if (recovering && (settled ? !after : !waiting)) recovering = false;
    const shown = kind && !after ? kind : null;
    const visible = recovering || !!shown;
    const focused = shadow.activeElement === recover;
    text(
      recoveryText,
      shown === 'slow'
        ? label(displayLanguage, 'slowAnalysis')
        : recovering
          ? label(displayLanguage, 'waiting')
          : shown === 'failed'
            ? label(displayLanguage, 'failedAnalysis')
            : shown === 'stale'
              ? label(displayLanguage, 'staleAnalysis')
              : '',
    );
    text(recover, label(displayLanguage, lost ? 'reconnect' : 'analyzeAgain'));
    recover.hidden = !recovering && (!shown || shown === 'slow');
    recover.setAttribute('aria-disabled', String(recovering));
    recovery.hidden = !visible;
    if (focused && (recovery.hidden || recover.hidden))
      (panel.querySelector<HTMLElement>('.ide-tabs [aria-pressed=true]') ?? closeAction).focus();
  }
  /**
   * Component facts are source facts, so a private or unmapped element or an area without
   * content of its own can still be described through its component's own element. No text of either element is included.
   */
  function componentRequest(value: ElementMetadata): ElementMetadata {
    const area = !!selected && !describable(selected);
    if (!boundary || (value.mapping.status === 'VERIFIED' && !value.redacted && !area))
      return value;
    const mapping = resolveElementSource(boundary.element);
    if (mapping.status !== 'VERIFIED' || privateElement(boundary.element)) return value;
    return {
      ...value,
      tag: boundary.element.localName,
      attributes: {},
      text: '',
      japaneseText: [],
      accessibleLabel: '',
      redacted: false,
      mapping,
      source: mapping.source,
      sourceStatus: mapping.status,
    };
  }
  /** Follows the component while it leaves room for the card, otherwise the hovered element. */
  function placement(
    element: Element,
  ): DOMRect | { x: number; y: number; height: number } | undefined {
    const own = rects(element)[0];
    anchor = element;
    atPointer = null;
    if (detailed || exact || !own) return own;
    // A card beside a large area could be far from the pointer, with other components between.
    const rested = restPoint && { x: own.x + restPoint.x - 24, y: own.y + restPoint.y - 12 };
    const near = () => {
      if (!rested || own.height <= LARGE_AREA) return own;
      atPointer = { ...rested, width: 48, height: 24 };
      return atPointer;
    };
    const area = boundary && rects(boundary.element)[0];
    if (!boundary || !area) return near();
    const room = Math.max(area.y - 16, window.innerHeight - area.y - area.height - 16);
    if (area.height > LARGE_AREA || room < 140) return near();
    anchor = boundary.element;
    if (anchored !== boundary.element) {
      anchored = boundary.element;
      anchorOffset = (rested && own.width > LARGE_AREA ? rested.x : own.x) - area.x;
    }
    return { ...area, x: area.x + anchorOffset };
  }
  function rects(element: Element): { x: number; y: number; width: number; height: number }[] {
    const fragments = element.getClientRects();
    return Array.from({ length: Math.min(fragments.length, 32) }, (_, index) => fragments[index])
      .filter((rect): rect is DOMRect => rect !== undefined)
      .map((rect) => {
        let x = rect.left;
        let y = rect.top;
        let width = rect.width;
        let height = rect.height;
        let current = element.ownerDocument;
        for (let depth = 0; current !== document && depth < 16; depth += 1) {
          const container = current.defaultView?.frameElement;
          if (!container) break;
          const bounds = container.getBoundingClientRect();
          const sx = bounds.width / ((container as HTMLElement).offsetWidth || bounds.width || 1);
          const sy =
            bounds.height / ((container as HTMLElement).offsetHeight || bounds.height || 1);
          x = bounds.left + (container.clientLeft + x) * sx;
          y = bounds.top + (container.clientTop + y) * sy;
          width *= sx;
          height *= sy;
          current = container.ownerDocument;
        }
        return { x, y, width, height };
      });
  }
  function position(node: HTMLElement, x: number, y: number): void {
    const width = node.offsetWidth;
    const height = node.offsetHeight;
    node.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
    node.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
  }
  function text(node: HTMLElement, value: string): void {
    if (node.textContent !== value) node.textContent = value;
  }
  function render(): void {
    if (!selected || !analysisEnabled) return;
    if (!selected.isConnected) {
      close();
      return;
    }
    if (exit) finishExit();
    const opening = panel.hidden;
    panel.inert = false;
    panel.hidden = false;
    panel.classList.toggle('engaged', panelEngaged);
    const interactive = detailed || pinned || panelEngaged;
    panel.classList.toggle('passive', !interactive);
    panel.setAttribute('role', interactive ? 'region' : 'tooltip');
    details.tabIndex = interactive ? 0 : -1;
    text(hoverHelp, label(displayLanguage, inspecting ? 'inspecting' : 'hoverHint'));
    hoverHelp.hidden = !inspecting && (pinned || detailed);
    closeAction.hidden = !pinned && !detailed;
    quickEdit.hidden =
      detailed ||
      !options.coding ||
      !options.onReviewEdit ||
      !metadata ||
      metadata.redacted ||
      metadata.mapping.status !== 'VERIFIED' ||
      privateElement(selected);
    if (!quickEdit.hidden)
      text(
        quickEdit,
        options.coding?.menu.models.length
          ? label(displayLanguage, 'editSource')
          : { en: 'Edit locally', vi: 'Sửa cục bộ', ja: 'ローカル編集' }[displayLanguage],
      );
    if (boundary && !boundary.element.isConnected) boundary = resolveComponentBoundary(selected);
    const owner = boundary?.component ?? null;
    const overview = detailed && (!ide || !pinned || ide.overview);
    if (
      translationScope &&
      (!detailed ||
        !pinned ||
        !translationScope.element.isConnected ||
        !translationScope.element.contains(translationScope.active))
    ) {
      if (translationScope.active !== selected) observer.unobserve(translationScope.active);
      translationScope = null;
    }
    content.placeComponent(overview);
    ide?.update(pinned && detailed, displayLanguage, selected);
    chrome();
    const preview =
      ide &&
      !detailed &&
      metadata &&
      !metadata.redacted &&
      metadata.mapping.status === 'VERIFIED' &&
      boundary &&
      !privateElement(boundary.element)
        ? {
            metadata,
            source: metadata.mapping.source,
            root:
              (selected === boundary.element || metadata.tag === 'main') &&
              !['button', 'a', 'input', 'select', 'textarea'].includes(metadata.tag),
            purpose: options.cachedPurpose?.(
              metadata,
              selected ? componentTarget(componentChain(selected)) : null,
            ),
          }
        : null;
    const contextual =
      !!ide?.active && overview && !!metadata && metadata.mapping.status === 'VERIFIED' && !error;
    const field = contextual && !!metadata?.redacted && sourceField(selected);
    const kind = overviewKind(
      selected.localName,
      metadata?.attributes['role'],
      boundary?.element === selected,
    );
    const control = kind === 'button' || kind === 'link' || kind === 'select' || kind === 'field';
    if (view && components)
      view.update(
        (overview && translationScope) || boundary,
        !detailed ? 'compact' : overview ? 'overview' : null,
        displayLanguage,
        components.getSnapshot,
        components.getTranslations(),
        metadata,
        preview,
        (!!ide || clickedPreview === selected) && !metadata && !error,
        contextual && !translationScope && control,
        contextual,
        field,
      );
    if (overview && boundary && components && !content.component.hidden) {
      if (tree.section.nextSibling !== content.component) content.component.before(tree.section);
      tree.update(
        translationScope ?? boundary,
        boundary,
        selected,
        components.getSnapshot(),
        displayLanguage,
        !contextual || kind === 'component',
      );
    } else if (!detailed) tree.reset();
    else if (!tree.section.hidden && (!overview || metadata || !boundary || error)) {
      tree.section.hidden = true;
      tree.clearPicker();
    }
    const described = !detailed ? (view?.current() ?? null) : null;
    text(
      heading,
      `${described ? described.name : detailed || !owner ? `<${selected.localName}>${owner ? ' · ' + owner.name : ''}` : owner.name}${pinned && !ide?.active ? ' · ' + label(displayLanguage, 'pinned') : ''}`,
    );
    const mapping = resolveElementSource(selected);
    const exactPreview =
      preview &&
      described &&
      !view?.exploring &&
      described.file === preview.source.file &&
      described.name === owner?.name
        ? preview
        : null;
    const headerSource =
      ide?.active && mapping.status === 'VERIFIED' ? mapping.source : exactPreview?.source;
    ide?.showSource(headerSource ?? null);
    if (!headerSource)
      text(
        hint,
        described
          ? `${described.file}:${described.start.line}`
          : !detailed
            ? owner
              ? `${owner.source.file}:${owner.source.start?.line ?? label(displayLanguage, 'unknown')}`
              : mapping.status === 'VERIFIED'
                ? `${mapping.source.file}:${mapping.source.start?.line ?? label(displayLanguage, 'unknown')}`
                : label(displayLanguage, 'sourceUnknown')
            : mapping.status === 'VERIFIED'
              ? `${mapping.component?.name ?? label(displayLanguage, 'unknownComponent')} · ${mapping.source.file}:${mapping.source.start?.line}:${mapping.source.start?.column} · ${label(displayLanguage, 'verified')} ${label(displayLanguage, 'jsxOrigin')}`
              : [
                  label(displayLanguage, 'sourceUnknown'),
                  mappingReason(displayLanguage, mapping.reason),
                ].join(' · '),
      );
    if (
      metadata &&
      (metadata.mapping.status !== mapping.status ||
        (metadata.mapping.status === 'VERIFIED' &&
          mapping.status === 'VERIFIED' &&
          metadata.mapping.revision !== mapping.revision))
    ) {
      metadata = { ...metadata, mapping, source: mapping.source, sourceStatus: mapping.status };
    }
    // Each snapshot clones the whole page index. All indicators in this render
    // describe the same bridge state.
    const bridge = window.__DEVANALYST_BRIDGE__?.getSnapshot();
    const analysis = bridge?.pageAnalysis;
    const item =
      mapping.status === 'VERIFIED'
        ? analysis?.items.find(
            (entry) => entry.elementId === mapping.elementId && entry.revision === mapping.revision,
          )
        : null;
    const progress = analysis
      ? ` · ${label(displayLanguage, 'pageProgress')} ${analysis.completed}/${analysis.total}${analysis.limited ? ' · ' + label(displayLanguage, 'limited') : ''}`
      : '';
    const alert = error ?? notice;
    text(status, alert ? label(displayLanguage, alert) : problem(bridge));
    status.hidden = !status.textContent;
    const routing = bridge?.ai?.routing;
    const summary =
      routing?.active === 'codex'
        ? aiSummary(bridge)
            .replaceAll('Claude Code', 'Codex')
            .replaceAll('Claude', 'Codex')
            .replaceAll('`claude`', '`codex login`')
        : aiSummary(bridge);
    const fallback = routing?.notice
      ? routeMessage(displayLanguage, routing.notice) + ' (' + routing.notice.reason + ')'
      : '';
    text(aiLine, fallback ? summary + ' · ' + fallback : summary);
    renderProviders(bridge?.ai);
    renderModels?.(
      displayLanguage,
      bridge?.ai?.models,
      bridge?.status === 'connected' && !!bridge.ai,
      routing,
    );
    content.updateAI(bridge?.ai ?? undefined);
    aiLine.hidden = !aiLine.textContent;
    text(
      diagnostics,
      `${bridgeStatus(bridge)}${item ? ` · AST · ${analysisStateText(displayLanguage, item.state)} · ${cacheText(displayLanguage, item.cache)}` : ''}${progress}`,
    );
    pin.setAttribute('aria-pressed', String(pinned));
    text(
      details,
      metadata
        ? metadata.redacted
          ? label(displayLanguage, 'private')
          : metadata.text || metadata.accessibleLabel || label(displayLanguage, 'noText')
        : label(displayLanguage, 'loading'),
    );
    details.lang = metadata?.japaneseText.length ? 'ja' : 'und';
    // The component view replaces element analysis while hovering, so hover asks for one thing.
    if (metadata && !described)
      options.onInspection?.(
        detailed ? metadata : componentRequest(metadata),
        explicitlySelected && detailed,
        detailed && selected ? componentTarget(componentChain(selected)) : null,
        deferExplanation,
      );
    const inspection = options.getInspection?.() ?? null;
    if (ide?.active && !ide.sourceTab) ide.checkReader(inspection);
    let prepared: PreparedTranslation | null = null;
    if (
      detailed &&
      metadata &&
      !metadata.redacted &&
      !metadata.truncated &&
      metadata.mapping.status === 'VERIFIED'
    ) {
      prepared = options.getPreparedTranslation?.() ?? null;
      if (
        !prepared &&
        components &&
        view &&
        metadata.japaneseText.length &&
        inspection?.translation.error === 'NO_STATIC_TEXT' &&
        inspection.translation.state === 'READY'
      ) {
        prepared = view.numericLabel(
          metadata.text,
          components.getSnapshot,
          components.getTranslations(),
        );
      }
    }
    const runtime = overview && metadata ? options.getRuntimeText?.(metadata) : null;
    const context: OverviewContext | null =
      contextual && metadata && (!metadata.redacted || field)
        ? {
            kind,
            state: selected.matches(':disabled')
              ? 'disabled'
              : selected.matches('[aria-disabled="true" i]')
                ? 'aria'
                : field && selected.hasAttribute('readonly')
                  ? 'readonly'
                  : selected.matches(':enabled')
                    ? 'enabled'
                    : null,
            facts:
              !translationScope && boundary && components && (field || !content.component.hidden)
                ? components.getSnapshot()
                : null,
          }
        : null;
    content.update(
      metadata,
      inspection,
      detailed,
      interactive,
      boundary,
      described,
      prepared,
      runtime,
      exactPreview?.source,
      context,
    );
    let facts: ComponentSnapshot | null = null;
    if (ide?.business || ide?.sourceTab || ide?.testsTab) {
      const allowed =
        metadata &&
        !metadata.redacted &&
        metadata.mapping.status === 'VERIFIED' &&
        inspection?.analysis.error !== 'ROUTE_EXCLUDED' &&
        inspection?.analysis.error !== 'PRIVATE_CONTEXT';
      const controls = allowed && view?.requestControls() ? components?.getSnapshot() : null;
      facts = controls ?? null;
      if (ide.testsTab)
        ide.tests.update(displayLanguage, selected, metadata, controls ?? null, inspection);
      else if (ide.sourceTab) ide.evidence(displayLanguage, metadata, controls ?? null, inspection);
      else
        ide.flow.update(
          displayLanguage,
          metadata,
          boundary?.element === selected,
          controls ?? null,
          inspection,
          components?.getTranslations(),
        );
    }
    renderRecovery(bridge, inspection, facts);
    ide?.refresh();
    panel.classList.toggle('expanded', detailed);
    const component = described && components?.getSnapshot();
    const loading = !ide && component?.state === 'ANALYZING' && !component.items.length;
    if (opening || panel.classList.contains('loading') !== loading) {
      panel.classList.toggle('loading', loading);
      measureBody();
    }
    const outlined = !detailed && !exact && boundary ? boundary.element : selected;
    const previewRects = highlighted
      .filter(
        (element) =>
          resolveElementSource(element).status === 'VERIFIED' && !privateElement(element),
      )
      .flatMap(rects)
      .slice(0, 64);
    function outlines(fragments: ReturnType<typeof rects>, className: string) {
      return fragments.map((rect) => {
        const box = document.createElement('div');
        box.className = className;
        box.style.cssText = `left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px`;
        return box;
      });
    }
    if (overview && translationScope) {
      const active = translationScope.active;
      boxes.replaceChildren(
        ...outlines(
          rects(active),
          active === selected ? 'box active-selection coincident' : 'box active-selection',
        ),
        ...outlines(rects(selected), 'box text-selection'),
        ...outlines(previewRects, 'box tree-preview'),
      );
    } else if (previewRects.length) {
      boxes.replaceChildren(...outlines(previewRects, 'box tree-preview'));
    } else {
      boxes.replaceChildren(
        ...outlines(rects(outlined), outlined === selected ? 'box' : 'box component'),
      );
    }
    if (ide?.active) return;
    const moved = panel.classList.contains('moved');
    if (pinned && moved) {
      movement.fit();
      return;
    }
    panel.classList.remove('moved');
    const first = placement(selected);
    // Leave the master switch accessible below a compact panel on narrow screens.
    const bottomGap = ide && !detailed && window.innerWidth < 640 ? 58 : 8;
    if (first) {
      if (panelEngaged && !moved) {
        // Freeze the header under the pointer, including when switching view.
        const top = Math.min(
          panel.getBoundingClientRect().top,
          Math.max(8, window.innerHeight - 72),
        );
        panel.style.top = `${top}px`;
        panel.style.bottom = '';
        panel.style.setProperty(
          '--room',
          `${Math.max(64, window.innerHeight - top - bottomGap)}px`,
        );
      } else {
        // Limit height to the available side; async results must never grow over
        // the trigger between pointer-down and pointer-up.
        // Enough height to read the first sections without scrolling, when a side offers it.
        const wanted = detailed ? 140 : Math.min(window.innerHeight * 0.6, 320);
        const below = first.y + first.height + 8,
          spaceBelow = window.innerHeight - below - bottomGap,
          spaceAbove = first.y - 16;
        let edge = below,
          above = false;
        if (spaceBelow < wanted && spaceAbove > spaceBelow && spaceAbove >= 140) {
          above = true;
          edge = first.y - 8;
        } else if (spaceBelow < 140 && spaceAbove < 140) {
          const point = lastPoint ? viewportPoint(lastPoint) : null;
          const anchor = point?.y ?? Math.min(first.y + first.height, window.innerHeight / 2);
          above = window.innerHeight - anchor - 16 < wanted && anchor > window.innerHeight / 2;
          edge = anchor + (above ? -8 : 8);
        }
        // Anchor the near edge in CSS so late results grow away from the trigger.
        const inset = Math.max(
          8,
          Math.min(above ? window.innerHeight - edge : edge, window.innerHeight - 72),
        );
        panel.style.setProperty('--x', `${first.x}px`);
        panel.style.setProperty(
          '--room',
          `${Math.max(64, window.innerHeight - inset - (above ? 8 : bottomGap))}px`,
        );
        panel.style.top = above ? '' : `${inset}px`;
        panel.style.bottom = above ? `${inset}px` : '';
      }
    }
    if (opening) {
      // Establish the first size before enabling transitions on later updates.
      panel.getBoundingClientRect();
      panel.classList.add('sized');
    }
  }
  async function copyValue(value: string): Promise<void> {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      notice = 'copied';
    } catch {
      error = 'copyFailed';
    }
    if (!disposed) render();
  }
  async function copy(): Promise<void> {
    refreshMetadata();
    if (!metadata) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(metadata, null, 2));
      notice = 'metadataCopied';
    } catch {
      error = 'copyFailed';
    }
    if (!disposed) render();
  }
  function schedule(): void {
    if (disposed || !analysisEnabled || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      try {
        if (!pinned && !panelEngaged && menu.hidden && lastPoint) {
          const next = hit(lastPoint.doc, lastPoint.x, lastPoint.y);
          if (next && !inTransit(next, lastPoint)) queueHover(next, lastExact);
        }
        render();
      } catch {
        error = 'geometryUnavailable';
        if (!panel.hidden) status.textContent = label(displayLanguage, error);
      }
    });
  }
  /** Content and controls, as opposed to padding and layout areas. */
  function describable(element: Element): boolean {
    if (
      element.closest(
        'button,a[href],input,select,textarea,summary,label,svg,img,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch],[contenteditable]',
      )
    )
      return true;
    for (
      let node = element.firstChild, seen = 0;
      node && seen < 64;
      node = node.nextSibling, seen++
    )
      if (node.nodeType === 3 && node.textContent?.trim()) return true;
    // Click handlers on plain elements are invisible to the DOM; a pointer cursor is the usual sign.
    return element.ownerDocument.defaultView?.getComputedStyle(element).cursor === 'pointer';
  }
  // A single bounded dwell timer avoids replacing a preview while crossing to it.
  function queueHover(element: Element, precise: boolean): void {
    if (!analysisEnabled) return;
    if (element === selected) {
      cancelHover();
      candidate = element;
      ignored = null;
      if (detailed || precise !== exact) select(element, false, 'hovered', precise);
      return;
    }
    if (candidate === element && hoverTimer && candidatePrecise === precise) return;
    if (ignored === element && !precise) return;
    ignored = null;
    const owner = resolveComponentBoundary(element)?.element ?? null;
    if (waiting && !precise && owner && owner === waitingOwner) {
      // One wait covers the whole component, so small movements inside it do not start over.
      candidate = element;
      return;
    }
    candidate = element;
    candidatePrecise = precise;
    cancelHover();
    const content = describable(element);
    const commit = () => {
      const next = candidate;
      cancelHover();
      if (panelEngaged || pinned || !menu.hidden || !next) return;
      if (precise || content || owner) select(next, false, 'hovered', precise);
      else {
        // Nothing here belongs to a component, for example the page background.
        if (selected && !anchor?.contains(next)) close();
        ignored = next;
      }
    };
    // Alt+hover and inspection mode are deliberate, so only ordinary hover waits.
    const patient = !precise && hoverDelay > 0 && (content || !!owner);
    const wait = () => {
      hoverTimer = setTimeout(commit, hoverDelay);
      startWaiting();
      waitingOwner = owner;
    };
    if (!selected) {
      if (patient) wait();
      else commit();
    } else
      hoverTimer = setTimeout(() => {
        const same = !!owner && owner === boundary?.element;
        if (!ide && same && !precise && !exact && !content) {
          // The card already describes this component; padding gives no reason to move it.
          cancelHover();
          ignored = element;
          return;
        }
        // Moving inside the described component needs no new wait.
        if (!patient || panelEngaged || pinned || same) {
          commit();
          return;
        }
        // Keep the open preview available for a click during the next component's dwell.
        if (!boundary || !owner || privateElement(element)) {
          const point = lastPoint;
          close();
          lastPoint = point;
          candidate = element;
          candidatePrecise = precise;
        }
        wait();
      }, 180);
  }
  function viewportPoint(point: {
    x: number;
    y: number;
    doc: Document;
  }): { x: number; y: number } | null {
    let { x, y, doc } = point;
    for (let depth = 0; doc !== document && depth < 16; depth++) {
      const container = doc.defaultView?.frameElement;
      if (!container) return null;
      const bounds = container.getBoundingClientRect();
      x =
        bounds.x +
        ((container.clientLeft + x) * bounds.width) /
          ((container as HTMLElement).offsetWidth || bounds.width || 1);
      y =
        bounds.y +
        ((container.clientTop + y) * bounds.height) /
          ((container as HTMLElement).offsetHeight || bounds.height || 1);
      doc = container.ownerDocument;
    }
    return doc === document ? { x, y } : null;
  }
  function inTransit(element: Element, point: { x: number; y: number; doc: Document }): boolean {
    if (!selected || !anchor || panel.hidden || (!atPointer && anchor.contains(element)))
      return false;
    const topPoint = viewportPoint(point);
    if (!topPoint) return false;
    const { x, y } = topPoint;
    const origin = atPointer ?? rects(anchor)[0],
      card = panel.getBoundingClientRect();
    if (!origin) return false;
    // Only the narrow strip between the trigger and card is protected. Native clicks are never intercepted here.
    const top = Math.min(origin.y + origin.height, card.bottom),
      bottom = Math.max(origin.y, card.top);
    return (
      bottom >= top &&
      bottom - top <= 24 &&
      y >= top - 2 &&
      y <= bottom + 2 &&
      x >= Math.min(origin.x, card.left) - 4 &&
      x <= Math.max(origin.x + origin.width, card.right) + 4
    );
  }
  function pointer(event: PointerEvent): void {
    if (!analysisEnabled || owned(event) || pinned || !menu.hidden) return;
    const element = target(event);
    if (!element) return;
    lastPoint = { x: event.clientX, y: event.clientY, doc: element.ownerDocument };
    if (panelEngaged) return;
    // Moving here proves the pointer never left the page, e.g. it only left an iframe.
    clearTimeout(releaseTimer);
    releaseTimer = undefined;
    const card = panel.getBoundingClientRect();
    const topPoint = viewportPoint(lastPoint);
    // Read-only previews remain click-through until the pointer deliberately enters
    // their bounds. A preview can stay open over other controls in the same component.
    const inside =
      !!topPoint &&
      topPoint.x >= card.left &&
      topPoint.x <= card.right &&
      topPoint.y >= card.top &&
      topPoint.y <= card.bottom;
    if (!inside) hoverDismissed = false;
    const nestedControl =
      (anchor?.contains(element) || (clickedPreview && boundary?.element.contains(element))) &&
      element.closest(
        'button,a[href],input,select,textarea,summary,[contenteditable],[role=button]',
      );
    if (selected && !hoverDismissed && inside && !nestedControl) {
      pointerInPanel = true;
      engagePanel();
      return;
    }
    placeWaiting();
    if (inTransit(element, lastPoint)) {
      cancelHover();
      candidate = selected;
      return;
    }
    lastExact = inspecting || event.altKey;
    queueHover(element, lastExact);
    schedule();
  }
  function engagePanel(): void {
    if (!selected || panel.hidden || disposed) return;
    clearTimeout(releaseTimer);
    releaseTimer = undefined;
    cancelHover();
    candidate = selected;
    lastPoint = null;
    if (!panelEngaged) {
      if (document.activeElement !== host) previousFocus ??= document.activeElement;
      panelEngaged = true;
      render();
    }
  }
  function releasePanel(): void {
    clearTimeout(releaseTimer);
    releaseTimer = setTimeout(() => {
      releaseTimer = undefined;
      if (disposed || pointerInPanel || focusInPanel) return;
      panelEngaged = false;
      if (!pinned && lastPoint) {
        const next = hit(lastPoint.doc, lastPoint.x, lastPoint.y);
        if (next) queueHover(next, inspecting);
      }
      schedule();
    }, 180);
  }
  function pointerDown(event: PointerEvent): void {
    pointerSelection = false;
    if (!analysisEnabled) return;
    if (owned(event) || (!inspecting && !event.altKey) || event.button !== 0) return;
    const element = target(event);
    if (!element) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    pointerSelection = true;
    previousFocus = element.ownerDocument.activeElement;
    pinned = true;
    select(element, true);
    pin.focus({ preventScroll: true });
  }
  /** Pinning stops pointer tracking. A deliberate click can still change the component. */
  function plainClick(event: MouseEvent): boolean {
    const scope = translationScope ?? boundary;
    if (
      !selected ||
      (!pinned && (!scope || detailed)) ||
      (ide?.active && panel.dataset['window'] === 'min') ||
      !menu.hidden ||
      panel.hidden ||
      panel.inert ||
      event.button !== 0 ||
      event.detail === 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return false;
    const element = target(event);
    if (
      !element ||
      privateElement(element) ||
      element.ownerDocument.getSelection()?.isCollapsed === false
    )
      return false;
    const next = resolveComponentBoundary(element);
    if (!next || resolveElementSource(next.element).status !== 'VERIFIED') return false;

    // Text in the current component or inside the original selected subtree stays a text pick.
    // A shared page ancestor alone must not turn a different component into a text pick.
    const same = next.element === scope?.element;
    if (
      detailed &&
      (!ide?.active || ide.overview) &&
      scope?.element.contains(element) &&
      (same || (translationScope?.active ?? selected).contains(element)) &&
      resolveElementSource(scope.element).status === 'VERIFIED' &&
      resolveElementSource(element).status === 'VERIFIED' &&
      hitsVisibleText(element, event.clientX, event.clientY)
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      select(element, true, 'selected', true, scope);
      return true;
    }
    if (same && pinned) return true;
    if (detailed && resolveElementSource(element).status !== 'VERIFIED') return false;
    if (pinned && !ide?.active) movement.hold();
    cancelHover();
    clearTimeout(releaseTimer);
    releaseTimer = undefined;
    panelEngaged = pointerInPanel = focusInPanel = false;
    ignored = null;
    lastExact = false;
    // Compare mounted boundaries, including distinct rows rendered by one component.
    candidate = clickedPreview = same ? selected : element;
    if (same) {
      lastPoint = null;
      render();
      return true;
    }
    lastPoint = { x: event.clientX, y: event.clientY, doc: element.ownerDocument };
    select(element, detailed, detailed ? 'selected' : 'hovered');
    return true;
  }
  function click(event: MouseEvent): void {
    if (!analysisEnabled) return;
    // Opening the panel can move the mouse-up hit target. Consume the click
    // paired with our pointer-down instead of selecting its common ancestor.
    if (pointerSelection) {
      pointerSelection = false;
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (owned(event)) return;
    if (!inspecting && !event.altKey) {
      if (!plainClick(event) && !pinned) close();
      return;
    }
    const element = target(event);
    if (!element) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!pinned) previousFocus = element.ownerDocument.activeElement;
    pinned = true;
    select(element, true);
    pin.focus({ preventScroll: true });
  }
  function context(event: MouseEvent): void {
    if (!analysisEnabled) return;
    if (owned(event) || (!inspecting && !event.altKey)) return;
    const element = target(event);
    if (!element) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    previousFocus = element.ownerDocument.activeElement;
    pinned = true;
    select(element, true);
    menu.hidden = false;
    const bounds = rects(element)[0];
    position(menu, bounds?.x ?? 8, bounds?.y ?? 8);
    menu.querySelector('button')?.focus();
  }
  function key(event: KeyboardEvent): void {
    if (!analysisEnabled) return;
    const isOwned = owned(event);
    const element = target(event);
    if (element === analysisToggle && tools.contains(analysisToggle) && event.key === 'Escape')
      return;
    const editing = element?.matches(
      'input,textarea,select,[contenteditable]:not([contenteditable="false"])',
    );
    if (surface.querySelector('.edit-dialog:modal')) return;
    if (event.key === 'Escape' && ide?.sourceTab && isOwned && ide.escapeReader()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    // Let open inspector controls handle Escape before dismissing the whole inspector.
    if (event.key === 'Escape' && isOwned && element?.closest('.edit-source,.business-index[open]'))
      return;
    if (
      event.key === 'Escape' &&
      ide?.business &&
      menu.hidden &&
      (isOwned || pinned) &&
      ide.flow.closeProof()
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (event.key === 'Escape' && waiting) {
      // Dismissed before it opened: stay quiet until the pointer reaches something else.
      ignored = candidate;
      cancelHover();
    }
    if (event.key === 'Escape' && (inspecting || pinned || selected || !menu.hidden)) {
      if (isOwned || inspecting || pinned || !menu.hidden) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      setInspecting(false);
      if (isOwned) restoreFocus();
      else previousFocus = null;
      return;
    }
    if (matchesShortcut(event, shortcuts.toggle) && !editing && !event.repeat) {
      event.preventDefault();
      setInspecting(!inspecting);
      return;
    }
    if (inspecting && !editing && event.key === 'Enter' && element && !isOwned) {
      event.preventDefault();
      event.stopImmediatePropagation();
      previousFocus = element;
      pinned = true;
      select(element, true);
      pin.focus();
      return;
    }
    if (isOwned && matchesShortcut(event, shortcuts.pin) && !editing && !event.repeat) {
      event.preventDefault();
      togglePin(true);
    }
    if (isOwned && matchesShortcut(event, shortcuts.copy) && !editing && !event.repeat) {
      event.preventDefault();
      void copy();
    }
    if (
      !menu.hidden &&
      isOwned &&
      ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab'].includes(event.key)
    ) {
      event.preventDefault();
      const items = [...menu.querySelectorAll('button')];
      const active = shadow.activeElement;
      const index = items.findIndex((item) => item === active);
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? items.length - 1
            : (index + (event.key === 'ArrowUp' || event.shiftKey ? -1 : 1) + items.length) %
              items.length;
      items[next]?.focus();
    }
  }
  function listen(
    node: EventTarget,
    type: string,
    callback: EventListener,
    capture = true,
  ): () => void {
    node.addEventListener(type, callback, capture);
    return () => node.removeEventListener(type, callback, capture);
  }
  function observeRoot(root: Document | ShadowRoot): void {
    if (roots.has(root) || roots.size >= 64) return;
    const mutation = new MutationObserver((records) => {
      if (!analysisEnabled) return;
      if (records.every((record) => record.target === host || host.contains(record.target))) return;
      schedule();
      if (
        selected &&
        records.some((record) => {
          let node: Node | null = record.target;
          for (let depth = 0; node && depth < 128; depth += 1) {
            if (node === selected) return true;
            const root = node.getRootNode();
            node =
              node.parentNode ??
              (root.nodeType === 11 && 'host' in root ? (root.host as Node) : null);
          }
          return (
            record.type === 'attributes' &&
            record.target.nodeType === 1 &&
            (record.target as Element).contains(selected)
          );
        })
      ) {
        extractTimer ??= setTimeout(() => {
          extractTimer = undefined;
          refreshMetadata();
        }, 120);
      }
      if (tree.changed(records)) positionsChanged = true;
      if (records.some((record) => record.type === 'childList'))
        discoveryTimer ??= setTimeout(() => {
          discoveryTimer = undefined;
          discover();
          if (positionsChanged && !tree.section.hidden) tree.showPosition();
          positionsChanged = false;
        }, 200);
    });
    mutation.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
    roots.set(root, mutation);
  }
  function attach(doc: Document): void {
    if (documents.has(doc) || documents.size >= 32) return;
    const stops = [
      listen(doc, 'pointermove', pointer as EventListener),
      listen(doc, 'pointerdown', pointerDown as EventListener),
      listen(doc, 'click', click as EventListener),
      listen(doc, 'contextmenu', context as EventListener),
      listen(doc, 'keydown', key as EventListener),
      // A frame can finish loading before debounced subtree discovery runs.
      // Capture load in its parent document so the first child interaction is observed.
      listen(doc, 'load', (event) => {
        if (target(event)?.localName === 'iframe') discover();
      }),
      listen(doc, 'scroll', schedule),
      listen(doc.defaultView ?? doc, 'resize', schedule),
      listen(doc, 'pointerleave', (event) => {
        // Capture receives descendant pointerleave events too; leaving a trigger
        // is not leaving its document, and must not destroy the handoff corridor.
        if (event.target !== doc && event.target !== doc.documentElement) return;
        if (!pinned && !panelEngaged) {
          lastPoint = null;
          cancelHover();
          clearTimeout(releaseTimer);
          releaseTimer = setTimeout(() => {
            releaseTimer = undefined;
            if (!panelEngaged && !pinned) close();
          }, 180);
        }
      }),
    ];
    documents.set(doc, () => stops.forEach((stop) => stop()));
    observeRoot(doc);
  }
  function discover(): void {
    if (disposed || !analysisEnabled) return;
    for (const [doc, release] of documents)
      if (
        doc !== document &&
        (!doc.defaultView?.frameElement?.isConnected ||
          (doc.defaultView.frameElement as HTMLIFrameElement).contentDocument !== doc)
      ) {
        release();
        documents.delete(doc);
        roots.get(doc)?.disconnect();
        roots.delete(doc);
      }
    for (const [iframe, release] of frames)
      if (!iframe.isConnected) {
        release();
        frames.delete(iframe);
      }
    for (const [root, mutation] of roots)
      if (root.nodeType === 11 && 'host' in root && !(root.host as Element).isConnected) {
        mutation.disconnect();
        roots.delete(root);
      }
    const queue: (Document | ShadowRoot)[] = [document];
    let budget = 3000;
    for (let index = 0; index < queue.length && index < 64 && budget > 0; index += 1) {
      const root = queue[index];
      if (!root) continue;
      observeRoot(root);
      const walker = document.createTreeWalker(root, 1);
      for (let node = walker.nextNode(); node && budget-- > 0; node = walker.nextNode()) {
        const element = node as Element;
        if (element === host) continue;
        if (element.shadowRoot && queue.length < 64) queue.push(element.shadowRoot);
        if (element.localName !== 'iframe') continue;
        const iframe = element as HTMLIFrameElement;
        if (!frames.has(iframe) && frames.size < 32)
          frames.set(iframe, listen(iframe, 'load', discover));
        try {
          const doc = iframe.contentDocument;
          if (doc && queue.length < 64) {
            attach(doc);
            queue.push(doc);
          }
        } catch {
          /* Cross-origin/sandbox boundaries are intentionally opaque. Select the frame itself. */
        }
      }
    }
  }
  for (const type of [
    'click',
    'dblclick',
    'contextmenu',
    'pointerdown',
    'pointerup',
    'keydown',
    'keyup',
    'input',
    'change',
    'focusin',
    'focusout',
    'wheel',
  ]) {
    cleanups.push(listen(shadow, type, (event) => event.stopPropagation(), false));
  }
  cleanups.push(
    listen(
      panel,
      'pointerenter',
      () => {
        pointerInPanel = true;
        engagePanel();
      },
      false,
    ),
    listen(
      panel,
      'pointerleave',
      () => {
        pointerInPanel = false;
        releasePanel();
      },
      false,
    ),
    listen(
      panel,
      'focusin',
      () => {
        focusInPanel = true;
        engagePanel();
      },
      false,
    ),
    listen(
      panel,
      'focusout',
      () => {
        focusInPanel = false;
        releasePanel();
      },
      false,
    ),
  );
  cleanups.push(listen(window, 'devanalyst:mapping-invalidated', tree.reset));
  const switchNotice = make('div', 'ai-switch');
  switchNotice.hidden = true;
  switchNotice.setAttribute('role', 'status');
  switchNotice.setAttribute('aria-live', 'polite');
  let seenSwitch: number | undefined;
  let hideSwitch: number | undefined;
  cleanups.push(() => clearTimeout(hideSwitch), content.clearProviderTimer);
  cleanups.push(
    listen(window, 'devanalyst:bridge', () => {
      schedule();
      const next = options.getSwitchNotice?.();
      if (!next) {
        switchNotice.hidden = true;
        seenSwitch = undefined;
      } else if (seenSwitch !== next.id) {
        seenSwitch = next.id;
        switchNotice.hidden = false;
        text(switchNotice, routeMessage(displayLanguage, next));
        clearTimeout(hideSwitch);
        hideSwitch = window.setTimeout(() => {
          switchNotice.hidden = true;
        }, 6500);
      }
    }),
  );
  cleanups.push(listen(window, 'blur', movement.stop, false));
  cleanups.push(listen(window, 'devanalyst:inspection', schedule));
  cleanups.push(
    listen(window, 'pagehide', () => {
      close();
      finishExit();
    }),
  );
  cleanups.push(
    listen(reducedMotion, 'change', () => {
      if (reducedMotion.matches && exit) finishExit();
    }),
  );
  // A low-frequency geometry check covers CSS animation/transforms without scanning the DOM.
  const geometryTimer = setInterval(() => {
    if (selected && !document.hidden) schedule();
  }, 100);
  const handle: ElementInspectorHandle = {
    setAnalysisEnabled,
    setInspecting,
    getSnapshot: () => {
      const mapping = selected && metadata ? resolveElementSource(selected) : null;
      return {
        analysisEnabled,
        inspecting,
        pinned,
        interacting: panelEngaged,
        inspection: options.getInspection?.() ?? null,
        metadata:
          metadata && mapping
            ? structuredClone({
                ...metadata,
                mapping,
                source: mapping.source,
                sourceStatus: mapping.status,
              })
            : null,
        component: boundary
          ? structuredClone({ name: boundary.component.name, source: boundary.component.source })
          : null,
        described: selected && !detailed ? (view?.current()?.name ?? null) : null,
        translations: components
          ? (({ language, state, completed, total }) => ({ language, state, completed, total }))(
              components.getTranslations(),
            )
          : null,
        error: error ? label(displayLanguage, error) : null,
      };
    },
    stop: () => {
      if (disposed) return;
      disposed = true;
      close();
      bodyObserver.disconnect();
      finishExit();
      cancelAnimationFrame(frame);
      clearInterval(geometryTimer);
      clearTimeout(discoveryTimer);
      releaseObservation();
      cleanups.forEach((release) => release());
      previousFocus = null;
      content.reviewPopup.dispose();
      host.remove();
      if (window.__DEVANALYST_INSPECTOR__ === handle) delete window.__DEVANALYST_INSPECTOR__;
    },
  };
  attach(document);
  discover();
  window.__DEVANALYST_INSPECTOR__ = handle;
  return handle;
}
