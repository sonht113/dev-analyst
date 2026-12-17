export const ideStyles = `
#panel.ide-preview {
  --surface:light-dark(#f4f6fa,#20242d);
  --line:light-dark(#dfe3ea,#353b47);
  --muted:light-dark(#596579,#a5afc1);
  --active:light-dark(#006c67,#63dfcc);
  --tint:color-mix(in srgb,var(--active) 12%,transparent);
  --bg:light-dark(#fff,#181b22);
  --fg:light-dark(#232d3d,#e3e7ef);
  --accent:var(--active);
  --edge:var(--line);
  border-radius:10px;
}
#panel.ide-preview:not(.ide) :is(.ide-top,.ide-tabs,.ide-footer,.ide-grip,.ide-empty,.ide-prefs,.ide-reset),
#panel.ide-preview.passive :is(#ai-status,#provider-controls,.translation-target) {display:none}
#panel.ide-preview.passive .component-view:has([data-section=summary]) > :not([data-section=summary]),
#panel.ide-preview.passive .component-view [data-section=summary] h3 {display:none}
#panel.ide-preview.passive .component-view .summary {margin-bottom:0}
#panel.ide-preview.passive #hover-help {margin-bottom:0;color:var(--active)}
#panel.ide {
  display:flex;flex-direction:column;
  left:var(--ide-x);top:var(--ide-y)!important;bottom:auto!important;translate:none;
  width:var(--ide-width);height:var(--ide-height);
  max-height:calc(100vh - 16px);max-width:calc(100vw - 16px);
  scrollbar-gutter:auto;overflow:hidden;transition:none;
  box-shadow:0 16px 52px #05091536,0 2px 8px #05091524;
  container-type:inline-size;
}
#panel.ide #panel-body {flex:1;overflow:auto;overscroll-behavior:contain;padding:12px 16px;min-height:0;overflow-anchor:none}
#panel.ide :is(button,select,input,textarea) {border-radius:5px}
#panel.ide button[aria-pressed=true] {background:var(--tint);color:var(--active)}
#panel.ide button:enabled:hover {background:var(--line);color:var(--fg)}
#panel.ide button:focus-visible,.ide-grip:focus-visible {outline:2px solid var(--active);outline-offset:-2px}
.ide-top,.ide-tabs,.ide-footer,#panel.ide #panel-header,.ide-role,.ide-layout {
  display:flex;align-items:center;flex:none;gap:2px;
}
.ide-top,.ide-tabs,.ide-footer {
  background:var(--surface);border-bottom:1px solid var(--line);
  padding:0 9px;
}
.ide-top {height:44px;user-select:none}
#panel.ide :is(.ide-top,.ide-tabs,.ide-footer) button {
  display:flex;align-items:center;justify-content:center;gap:6px;
  padding:0 6px;height:28px;font-size:12px;font-weight:500;
  border:0;background:transparent;color:var(--muted);white-space:nowrap;
}
#panel.ide :is(.ide-top,.ide-tabs) svg {width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
#panel.ide .ide-top .ide-title {flex:1;justify-content:start;font-weight:680;font-size:13px;color:var(--fg);padding-left:0;touch-action:none;cursor:grab}
#panel.ide .ide-title:disabled {cursor:default}
#panel.ide .ide-title:enabled:active {cursor:grabbing}
#panel.ide .ide-title svg {stroke-width:3.4;color:var(--active)}
#panel.ide .ide-top .ide-role {background:var(--bg);border-radius:6px;border:1px solid var(--line);padding:2px;margin:0 8px}
#panel.ide .ide-role button {height:22px;padding:0 8px;font-size:11.5px}
#panel.ide .ide-top button[aria-pressed=true] {background:var(--tint);color:var(--active);font-weight:600}
.ide-layout {border-right:1px solid var(--line);padding-right:6px;margin-right:4px}
#panel.ide .ide-top button[data-icon=close]:hover {background:#bb3548;color:white}
#panel.ide #panel-header {position:static;padding:8px 12px;margin:0;gap:8px}
#panel.ide #move-panel {display:none}
#panel.ide #heading {font:600 13px/1.6 var(--mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#panel.ide #actions {gap:2px}
#panel.ide #actions button {color:var(--muted)}
#panel.ide #actions button[aria-pressed=true] {color:var(--active)}
#panel.ide .ide-tabs {padding:0 10px;gap:4px;background:var(--bg)}
#panel.ide .ide-tabs button {position:relative;height:35px;padding:0 10px;border-radius:5px 5px 0 0}
#panel.ide .ide-tabs button[aria-pressed=true] {color:var(--active);font-weight:600}
#panel.ide .ide-tabs button[aria-pressed=true]::after {content:"";position:absolute;inset:auto 2px -1px;height:2px;background:currentColor}
#panel.ide #hint {font:11.5px/1.5 var(--mono);color:var(--muted);opacity:1;margin:0 0 12px}
#panel.ide .inspection-details {display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
#panel.ide .inspection-details>* {grid-column:1/-1}
#panel.ide .translation-card {grid-column:auto;padding:10px 12px;margin-bottom:8px;background:var(--surface);border:1px solid var(--line);border-radius:7px 0 0 7px;min-width:0}
#panel.ide .translated-text {border-radius:0 7px 7px 0;border-left:0}
#panel.ide .translation-card h3 {font-size:11px;font-weight:500;color:var(--muted);margin-bottom:5px}
#panel.ide #details,#panel.ide [data-testid=translation-text] {font:600 15px/1.5 var(--ui);margin:0;overflow-wrap:anywhere;max-height:110px;overflow:auto}
#panel.ide [data-testid=translation-text] {color:var(--active)}
#panel.ide .translation-card .cache-chip {margin:3px 0 0;font-size:10.5px}
#panel.ide :is(.source-notice,.cache-chip,.section-note,.empty-evidence) {color:var(--muted);opacity:1;line-height:1.6}
#panel.ide [data-testid=analysis-status] {order:5;border-top:1px solid var(--line);padding-top:10px}
#panel.ide .analysis-content>h3 {display:none}
#panel.ide .flow-summary section {border:0;padding:10px 0 4px}
#panel.ide .flow-summary h4 {font-size:11px;letter-spacing:.065em;text-transform:uppercase;margin-bottom:6px;color:var(--muted)}
#panel.ide .flow-step {position:relative;border-left:1px solid var(--line);padding:7px 0 6px 16px;margin-left:5px}
#panel.ide .flow-step:before {content:"";position:absolute;left:-4px;top:14px;width:6px;height:6px;border-radius:50%;background:var(--active);box-shadow:0 0 0 3px var(--bg)}
#panel.ide .flow-step p {font-size:13px}
#panel.ide .flow-step summary {color:var(--muted);opacity:1;padding-top:3px}
#panel.ide .confidence {border:0;background:color-mix(in srgb,currentColor 9%,transparent);padding:2px 5px;border-radius:4px;font:600 10px/1.35 var(--mono);margin:0 0 0 6px}
#panel.ide .flow-explanation {border-color:var(--active);background:var(--tint);padding:10px 12px}
#panel.ide[data-mode=tester] :is(#hint,.developer-action) {display:none}
#panel.ide .analysis-results details {background:var(--surface);border:1px solid var(--line);border-radius:6px;padding:8px 10px;margin-top:8px}
#panel.ide .analysis-results details[open] {border-left:2px solid var(--active)}
#panel.ide .analysis-results details>:not(summary) {margin-left:0}
#panel.ide :is(.followup,.more-options) {border-top:none;margin:0;padding:0}
#panel.ide :is(.followup-form,.inspection-filters) {gap:8px}
#panel.ide .followup-form textarea {min-height:82px}
#panel.ide .followup-form button:enabled {background:var(--active);color:var(--bg);font-weight:600}
#panel.ide .more-options>summary,#panel.ide .technical-details>summary {display:none}
#panel.ide .more-options .translation-target {margin:10px 0}
#panel.ide .more-options label {color:var(--muted)}
#panel.ide .more-options #ai-status {font-size:12px;opacity:1}
#panel.ide:not([data-tab=overview]) :is(.translation-card,.analysis-content>.source-notice,.flow-summary,.empty-evidence),
#panel.ide:not([data-tab=source]) .technical-details,
#panel.ide:not([data-tab=chat]) .followup,
#panel.ide:not([data-tab=settings]) .more-options,
#panel.ide:is([data-tab=settings],[data-tab=qa]) [data-testid=analysis-status] {display:none}
#panel.ide .ide-footer {border-top:1px solid var(--line);border-bottom:0;justify-content:space-between;gap:8px;padding:2px 14px}
#panel.ide .ide-footer button {font-size:11.5px;padding:0;gap:6px;box-shadow:none;min-height:0}
#panel.ide .ide-footer button:before {content:"";width:7px;height:7px;border-radius:50%;background:var(--muted)}
#panel.ide .ide-footer :is([data-state=ready],#analysis-toggle):before {background:var(--active)}
#panel.ide .ide-footer button[data-state=unavailable]:before {background:#f59e0b}
#panel.ide .ide-ai:after {content:"";width:5px;height:5px;border:solid currentColor;border-width:0 1px 1px 0;transform:rotate(45deg);margin:-3px 0 0 2px}
#panel.ide .ide-footer button:hover {color:var(--active)}
#panel.ide[data-window=min]>:not(.ide-top),#panel.ide[data-window=min] :is(.ide-role,.ide-layout) {display:none}
.ide-grip {position:absolute;z-index:3;touch-action:none}
.ide-grip:is([data-edge=n],[data-edge=s]) {left:12px;right:12px;height:6px}
.ide-grip:is([data-edge=w],[data-edge=e]) {top:12px;bottom:12px;width:6px}
.ide-grip[data-edge^=n] {top:0}
.ide-grip[data-edge^=s] {bottom:0}
.ide-grip[data-edge$=e] {right:0}
.ide-grip[data-edge$=w] {left:0}
.ide-grip:is([data-edge=ne],[data-edge=sw],[data-edge=nw],[data-edge=se]) {height:16px;width:16px}
.ide-grip[data-edge=se] {background:repeating-linear-gradient(135deg,transparent 0 2px,var(--muted) 2px 3px);clip-path:polygon(100% 18%,100% 100%,18% 100%)}
#panel.ide:not([data-dock=float]) .ide-grip:after {content:"";position:absolute;top:44%;left:1px;width:3px;height:44px;border-radius:4px;background:var(--muted)}
@container (max-width:478px){
  #panel.ide:not([data-window=min]) .ide-title span {display:none}
  #panel.ide .ide-tabs button {flex:1;padding:0 4px}
  #panel.ide .ide-top {gap:0;padding:0 5px}
  #panel.ide .ide-top .ide-role {margin:0 3px}
  #panel.ide .ide-role button {padding:0 5px}
  .ide-layout {gap:0;margin-right:0;padding:0 2px}
}
@container (max-width:399px){
  #panel.ide .ide-tabs button svg {display:none}
  #panel.ide .ide-top button {padding:0 4px}
  #panel.ide .ide-footer {padding:2px 14px 2px 8px}
}
@container (max-width:319px){
  #panel.ide .ide-top {flex-wrap:wrap;height:auto;padding:4px}
  #panel.ide .ide-tabs {overflow-x:auto}
  #panel.ide .ide-footer {overflow-x:auto}
  #panel.ide .translation-card {grid-column:1/-1;border-radius:5px;border:1px solid var(--line)}
}
`;
