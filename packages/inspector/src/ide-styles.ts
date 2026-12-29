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
#panel.ide-preview:not(.ide) :is(.ide-top,.ide-tabs,.ide-footer,.ide-grip,.ide-empty,.ide-prefs,.ide-reset) {display:none}
#panel.ide-preview.passive .component-view:has([data-section=summary]) > :not([data-section=summary]),
#panel.ide-preview.passive .component-view [data-section=summary] h3 {display:none}
#panel.ide-preview.passive .component-view .summary {margin-bottom:0}
#panel.ide-preview:not(.ide) {--width:min(424px,100vw - 16px);scrollbar-gutter:auto}
#panel.ide-preview:not(.ide) #panel-header {align-items:center}
#panel.ide-preview:not(.ide) #heading {font-size:13px;color:var(--muted)}
#panel.ide-preview:not(.ide) #actions {gap:2px}
#panel.ide-preview:not(.ide) #actions button[aria-pressed=true],
#panel.ide-preview:not(.ide) #actions button[aria-expanded=true] {background:var(--tint);color:var(--active)}
#panel.ide-preview:not(.ide) #hint {margin:0 0 8px;opacity:1;color:var(--muted);font:12px/1.6 var(--mono)}
#panel .quick-file {color:inherit;background:none;border:0;padding:0;max-width:100%;overflow-wrap:anywhere}
#panel .quick-file:hover {text-decoration:underline;color:var(--active)}
.quick-settings {background:var(--surface);padding:8px 12px;border-radius:6px;margin-bottom:8px}
.quick-settings .translation-target {flex-wrap:wrap}
.quick-config {position:relative}
.quick-config::after {content:"";position:absolute;width:6px;height:6px;border-radius:50%;right:0;bottom:1px;background:var(--muted);box-shadow:0 0 0 2px var(--bg)}
.quick-config[data-state=ready]::after {background:var(--active)}
.quick-config:not([data-state=off],[data-state=ready])::after {background:#e09432}
#panel.ide-preview.passive :is(.quick-settings,#actions) {display:none}
.quick-summary {border-top:1px solid var(--line);padding-top:11px;overflow-wrap:anywhere}
.quick-title,.quick-flow {display:flex;align-items:center;gap:5px 9px;flex-wrap:wrap}
.quick-title {margin-bottom:10px}
.quick-title strong {font-size:16px;font-weight:650;line-height:1.35}
.quick-type {background:var(--tint);color:var(--active);font-weight:600;font-size:12px;padding:2px 7px;border-radius:5px}
.quick-example {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;font-weight:400;color:var(--muted);max-width:45%}
.quick-raw,.quick-note {font-size:12px;color:var(--muted)}
.quick-note {display:block;margin:7px 0}
.quick-flow {background:var(--surface);padding:9px 10px;border-radius:6px;margin:6px 0 10px}
.quick-arrow {color:var(--active)}
.quick-gate {margin:8px 0}
.quick-gate>strong {display:block;font-size:12px;margin-top:6px;color:var(--muted)}
.component-view .quick-gate ul {padding-left:18px;list-style:disc}
.quick-gate li::marker {color:var(--active)}
.quick-gate .quick-fold {font-size:12px;color:var(--muted)}
.quick-phase,.quick-impact {margin:10px 0;padding-left:10px;border-left:2px solid var(--active)}
.quick-phase[data-moment=error] {border-color:#d48a35}
#panel .quick-phase p {margin:2px 0}
.quick-code {display:block;margin:5px 0;white-space:pre-wrap}
#panel.ide-preview:not(.ide) .component-view :is(.quick-fold,details[data-section=translation]),
#panel.ide-preview:not(.ide) .component-view:has(.quick-summary)>details {border-top:1px solid var(--line)}
#panel.ide-preview:not(.ide) .component-view:has(.quick-summary) :is(.quick-fold,details[data-section=translation],.component-view>details)>summary {display:flex;align-items:center;gap:6px;list-style:none;font-weight:550;padding:8px 2px;cursor:pointer}
#panel.ide-preview:not(.ide) .component-view:has(.quick-summary) :is(.quick-fold,details[data-section=translation],.component-view>details)>summary::after {content:"";flex:none;width:6px;height:6px;margin:0 4px 0 auto;border:solid var(--muted);border-width:0 1.5px 1.5px 0;transform:rotate(-45deg)}
#panel.ide-preview:not(.ide) .component-view:has(.quick-summary) details[open]>summary::after {transform:rotate(45deg)}
#panel.ide-preview:not(.ide) .component-view:has(.quick-summary) summary:focus-visible {outline:2px solid var(--active)}
#panel.ide-preview:not(.ide) .component-view:has(.quick-summary)>details>:not(summary) {margin-left:0}
#panel.ide-preview.passive .component-view:has(.quick-summary)>details {display:none}
#panel.ide-preview:not(.ide) #hover-help {margin-bottom:0;color:var(--active)}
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
.ide-top,.ide-tabs,.ide-footer,#panel.ide #panel-header,.ide-layout {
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
#panel.ide .ide-top button[aria-pressed=true] {background:var(--tint);color:var(--active);font-weight:600}
.ide-layout {border-right:1px solid var(--line);padding-right:6px;margin-right:4px}
#panel.ide .ide-top button[data-icon=close]:hover {background:#bb3548;color:white}
#panel.ide #panel-header {position:static;padding:8px 12px;margin:0;gap:8px}
#panel.ide #move-panel {display:none}
#panel.ide #heading {font:600 13px/1.6 var(--mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#panel.ide #actions {gap:2px}
#panel.ide #actions button {color:var(--muted)}
#panel.ide #actions button[aria-pressed=true] {color:var(--active)}
#panel.ide .ide-related:not([hidden]) {display:flex;flex-wrap:wrap;gap:6px;padding:6px 14px;border-bottom:1px solid var(--line)}
#panel.ide .ide-related button {background:var(--tint);color:var(--active);padding:5px 9px;font-size:12px;font-weight:600}
#panel.ide .ide-tabs {padding:0 10px;gap:4px;background:var(--bg);overflow-x:auto;scrollbar-width:thin}
#panel.ide .ide-tabs button {position:relative;height:35px;padding:0 10px;border-radius:5px 5px 0 0}
#panel.ide .ide-tabs button[aria-pressed=true] {color:var(--active);font-weight:600}
#panel.ide[data-tab=tests] .technical-info {display:none}
#panel.ide .test-targets-panel {
  --violet:light-dark(#6841b3,#c8adff);
  --blue:light-dark(#1556a4,#89c3ff);
  --amber:light-dark(#8b4d00,#ffbf70);
  --error:light-dark(#ac243e,#ff95a5);
  --tok-string:light-dark(#14613f,#99dfad);
  --tok-constant:var(--amber);--tok-function:var(--violet);--tok-variable:var(--blue);
  font:13px/1.5 var(--ui);overflow-wrap:anywhere;
}
.test-targets-panel p {color:var(--muted)}
.test-targets-panel p:empty {display:none}
.test-targets-panel code,.test-targets-panel pre {display:block;white-space:pre-wrap;font:12px/1.55 var(--mono);overflow-wrap:anywhere}
.test-targets-panel .source-code,.test-json,.test-draft pre {background:var(--code-bg);color:var(--code-fg);border:1px solid var(--code-line);border-radius:7px;margin:6px 0;overflow:auto;overscroll-behavior:contain}
.test-targets-panel :is(.tok-property,.tok-string:has(+ .tok-operator)) {color:var(--blue)}
.test-targets-panel .code-line:not([data-line]) {padding-left:10px}
.test-targets-panel .code-line[data-assertion] {background:var(--tint);box-shadow:inset 2px 0 var(--active)}
.test-targets-panel summary {cursor:pointer;padding:6px 0;color:var(--muted);font-size:12px}
.test-targets-panel summary:hover {color:var(--active)}
.test-targets-panel label {display:flex;align-items:center;gap:7px;cursor:pointer}
.test-targets-panel input[type=checkbox] {accent-color:var(--active);width:15px;height:15px;margin:0}
.test-guide {border-radius:9px;background:linear-gradient(110deg,var(--tint),color-mix(in srgb,var(--violet) 8%,var(--bg)));padding:12px 14px;margin-bottom:8px}
.test-guide ol {display:flex;align-items:center;gap:7px;list-style:none;margin:0;padding:0}
.test-guide li {display:flex;align-items:center;gap:6px;font:600 12px/1.35 var(--ui);color:var(--muted)}
.test-guide li:not(:last-child) {flex:1}
.test-guide li:not(:last-child)::after {content:'';height:1px;flex:1;background:color-mix(in srgb,var(--muted) 42%,transparent)}
.test-guide li::before {content:attr(data-marker);display:grid;place-items:center;flex:none;border-radius:50%;height:22px;width:22px;background:var(--bg);box-shadow:inset 0 0 0 1px var(--line)}
.test-guide li[data-marker="✓"],.test-guide li[aria-current] {color:var(--active)}
.test-guide li[aria-current]::before {background:var(--active);color:var(--bg);box-shadow:none}
#panel.ide .test-guide p {color:var(--fg);margin:9px 0 0}
.test-case-footer,.test-label,.test-draft-head {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px}
#panel.ide .test-targets-panel button {white-space:normal;text-align:left;overflow-wrap:anywhere;max-width:100%;color:var(--active);font:inherit}
.test-targets-panel[data-view=target] > .test-runtime {display:none}
#panel.ide .test-targets-panel .test-pick {display:flex;align-items:center;gap:14px;width:100%;padding:11px 4px;border:0;border-bottom:1px solid var(--line);border-radius:0;background:none;color:var(--fg)}
#panel.ide .test-targets-panel .test-pick:hover {background:var(--surface)}
#panel.ide .test-pick::after {content:'';flex:none;width:6px;height:6px;border:solid var(--muted);border-width:1.5px 1.5px 0 0;transform:rotate(45deg);margin-right:4px}
.test-pick > span:first-child {flex:1;min-width:0;font-size:12px;color:var(--muted)}
.test-pick strong {display:block;font:600 14px/1.5 var(--mono);color:var(--active)}
.test-pick .test-state {flex:none;font-size:12.5px;color:var(--muted)}
.test-targets-panel :is(.test-state,.test-side span)[data-result=passed] {color:var(--active);font-weight:600}
.test-targets-panel :is(.test-state,.test-side span)[data-result=failed] {color:var(--error);font-weight:600}
.test-others > div {padding:6px 0;border-top:1px solid var(--line)}
.test-others p,.test-time {margin:2px 0;font-size:12px}
.test-targets-panel .test-file,#panel.ide .test-targets-panel button.test-file {display:inline;padding:0;border:0;font:12px/1.5 var(--mono);color:var(--blue);background:none}
#panel.ide .test-targets-panel button.test-link {padding:3px 0;border:0;background:none;font:550 12.5px/1.45 var(--ui);color:var(--active)}
#panel.ide .test-targets-panel button.test-link:disabled {color:var(--muted)}
.test-review {margin:10px 0 18px;min-width:0}
.test-review h4 {display:flex;flex-wrap:wrap;align-items:center;gap:6px 12px;margin:12px 0 0;font-size:14px}
.test-review h4 code {color:var(--muted)}
.test-review-actions {position:sticky;top:-12px;display:flex;align-items:center;flex-wrap:wrap;gap:6px;background:var(--bg);padding:9px 0;z-index:1;border-bottom:1px solid var(--line)}
#panel.ide .test-review-actions .test-blocker {order:1;flex-basis:100%;margin:0;color:var(--amber)}
.test-review > [role=status] {font:500 12px/1.55 var(--ui)}
.test-review > [data-state=confirmed] {color:var(--active)}
.test-coverage {margin:8px 0;font:500 12px/1.55 var(--ui);overflow-wrap:anywhere}
.test-coverage details {margin:5px 0;padding:8px;border:1px solid var(--line);border-radius:7px}
.test-coverage summary {cursor:pointer;font-weight:600}
.test-coverage button {margin:4px 4px 0 0;overflow-wrap:anywhere}
.test-coverage [data-result=failed] {color:var(--error)}
.test-coverage [data-result=passed] {color:var(--active)}
.test-coverage details[data-complete=false] summary {color:var(--amber)}
.test-review > [data-state=incomplete],.test-review .test-diff {color:var(--amber)}
#panel.ide .test-review button {border:1px solid var(--line);border-radius:6px;padding:6px 10px;font:550 12px/1.45 var(--ui)}
#panel.ide .test-review .test-primary:enabled {background:var(--active);color:var(--bg);border-color:var(--active);font-weight:650}
#panel.ide .test-review-actions .test-primary:last-child:enabled {background:var(--violet);border-color:var(--violet)}
#panel.ide .test-review .test-primary:enabled:hover {filter:brightness(.92)}
#panel.ide .test-review button:disabled {color:var(--muted);opacity:.78;cursor:default}
.test-review fieldset {scroll-margin-top:88px;min-width:0;margin:14px 0;padding:8px 13px 10px;border:1px solid var(--line);border-radius:9px;background:var(--surface)}
.test-review fieldset:has([data-error=true]) {border-color:var(--error)}
.test-review legend {font-weight:650;color:var(--active);background:var(--bg);padding:4px 9px;border:1px solid var(--line);border-radius:6px}
.test-review fieldset:has(input[type=checkbox]:not(:checked)) legend {color:var(--muted)}
.test-fields {display:grid;gap:12px;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);margin:6px 0}
.test-fields>div {min-width:0}
.test-fields>div>span,.test-review fieldset>span,.test-label span,.test-fields p {display:block;margin:6px 0;font-size:12px}
.test-label {min-height:30px}
.test-case-footer {font-size:12px;margin:8px 0 0;color:var(--muted)}
#panel.ide .test-label button,#panel.ide .test-case-footer button,#panel.ide .test-review fieldset>button {border:none;padding:3px 5px;font-size:12px;color:var(--blue)}
#panel.ide .test-case-footer button {color:var(--error)}
#panel.ide .test-review fieldset>button {font:11.5px var(--mono);padding-left:0}
.test-review [data-error=true],.test-draft [role=alert] {font-weight:600;color:var(--error)}
.test-json {max-height:126px;padding:7px 9px;margin:0;scrollbar-width:thin}
#panel.ide .test-review :is(textarea,input:not([type=checkbox])) {display:block;width:100%;max-width:100%;background:var(--bg);color:var(--fg);border:1px solid var(--line);padding:7px 9px;border-radius:6px;resize:vertical;font:12px/1.5 var(--mono)}
#panel.ide .test-review .test-fields input {color:var(--violet);font-size:14px;font-weight:600}
#panel.ide .test-review :is(textarea,input,.test-json,pre):focus-visible {outline:2px solid var(--active);outline-offset:1px}
.test-unit {margin:0}
.test-unit [hidden] {display:none}
.test-unit h4 {margin:6px 0 2px;font:600 16px/1.4 var(--mono)}
.test-unit .test-row {display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr) 66px;gap:4px 12px;align-items:start}
.test-unit .test-head {margin-top:12px;padding-bottom:5px;font-size:12px;color:var(--muted);align-items:end}
.test-cells {display:flex;gap:8px}
.test-cells > span {flex:1;min-width:0}
.test-case {padding:9px 0;border-top:1px solid var(--line)}
.test-case[data-skipped] .test-given {opacity:.7}
.test-given {padding-top:5px;color:var(--fg)}
.test-given code {background:none;padding:0;border:0}
.test-review .test-given table {border:0;font:12.5px/1.6 var(--mono)}
.test-review .test-given thead {position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.test-review .test-given td:nth-child(n) {width:auto;border:0;padding:0 8px 0 0;background:none}
.test-review .test-given tbody tr {background:none}
.test-side {display:flex;flex-direction:column;align-items:flex-end;padding-top:4px;text-align:right;font-size:12.5px}
#panel.ide .test-unit :is(.test-row,.test-more) :is(input,textarea,select) {box-sizing:border-box;width:100%;padding:5px 8px;font:13px/1.5 var(--mono)}
#panel.ide .test-unit [aria-invalid=true] {border-color:var(--error)}
.test-unit .test-note {margin:4px 0 0;font-size:12.5px;color:var(--amber)}
.test-more {display:grid;gap:8px;margin-top:9px;padding:11px 12px;border-radius:8px;background:var(--surface);font-size:12.5px}
.test-more p {margin:0}
.test-more > div {display:flex;gap:16px}
.test-more > .test-file {justify-self:start}
.test-targets-panel .test-more label {display:grid;gap:4px;color:var(--muted)}
.test-options {margin:8px 0}
.test-options > label {margin:8px 0}
.test-options select {width:auto}
.test-actions {position:sticky;bottom:-12px;z-index:1;display:flex;align-items:center;flex-wrap:wrap;gap:6px 14px;margin:10px 0 -12px;padding:10px 0;border-top:1px solid var(--line);background:var(--bg)}
.test-actions > div {display:flex;align-items:center;flex-wrap:wrap;gap:4px 14px}
#panel.ide .test-actions .test-primary {padding:7px 16px;font-size:13px}
#panel.ide .test-actions .test-primary[aria-busy=true] {opacity:.7;cursor:progress}
.test-actions > p {flex:1 1 150px;margin:0;font-size:12.5px}
.test-actions [data-state=passed] {color:var(--active);font-weight:600}
.test-actions :is([data-state=failed],[data-state=error]) {color:var(--error);font-weight:600}
.test-actions time {font-size:12.5px;font-variant-numeric:tabular-nums;color:var(--muted)}
.test-review table {table-layout:fixed;width:100%;border-collapse:collapse;font-size:12px}
.test-review :is(td,th){border:1px solid var(--line);padding:7px;text-align:left;vertical-align:top}
.test-review th {background:var(--tint);color:var(--active)}
.test-review tr:nth-child(even){background:var(--surface)}
.test-review :is(td,th):nth-child(2){width:50%}
.test-compare {margin:8px 0;padding:8px 12px;border:1px solid var(--line);border-radius:8px;font:500 12px/1.55 var(--ui);overflow-wrap:anywhere}
.test-compare[hidden] {display:none}
.test-compare :is(h5,h6) {margin:4px 0;font:600 12.5px/1.5 var(--ui)}
.test-compare p {margin:6px 0}
.test-compare :is(td,th):nth-child(n) {width:25%}
.test-compare td>span {display:block;margin-top:4px}
.test-compare tr[data-compare=match] td>span {color:var(--active)}
.test-compare tr[data-compare=differ] td>span,.test-compare p[data-compare=differ] {color:var(--error);font-weight:600}
.test-compare tr[data-compare=unknown] td>span,.test-compare h6 {color:var(--amber)}
.test-compare-item {margin:6px 0;padding:6px 10px;border-left:3px solid var(--amber);background:var(--surface)}
#panel.ide .test-compare :is(td,.test-compare-item) button {border:none;padding:2px 0;font:11.5px var(--mono);color:var(--blue)}
.test-spec {margin:8px 0;padding:4px 12px;border:1px solid var(--line);border-radius:8px}
.test-spec[open] {padding-bottom:10px}
.test-spec textarea {min-height:120px}
.test-spec > button {margin-top:8px}
.test-spec ul {margin:6px 0;padding-left:18px;max-height:180px;overflow:auto;font:12px/1.6 var(--ui);overflow-wrap:anywhere}
.test-spec-status[data-state=error] {color:var(--error);font-weight:600}
.test-review .test-rule {margin:4px 0 8px;color:var(--fg);overflow-wrap:anywhere}
.test-review .test-rule[hidden] {display:none}
.test-api {margin:8px 0;padding-top:8px;border-top:1px solid var(--line)}
.test-api[hidden],.test-api label[hidden] {display:none}
.test-api-row {display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px 12px;margin:6px 0}
.test-api-reply {border-left:2px solid var(--line);padding-left:10px}
.test-targets-panel .test-api label {display:grid;gap:4px;font-size:12px;min-width:0}
.test-api label:has(textarea) {flex:1 1 220px}
.test-api-row > label:has(input:not([type=number])) {flex:1 1 200px}
#panel.ide .test-review .test-api input[type=number] {width:90px}
.test-api textarea {min-height:52px}
.test-api > [role=status] {white-space:pre-line}
.test-api > [data-state=error] {color:var(--error);font-weight:600}
.test-draft {margin:10px 0}
.test-draft:empty {display:none}
.test-review select {font:inherit;color:inherit;background:var(--surface);border:1px solid var(--line);border-radius:6px;padding:5px 7px;max-width:100%}
.test-runtime {padding:8px 10px;margin:0 0 12px;background:var(--surface);border-radius:8px;border:1px solid var(--line)}
.test-runtime summary {color:var(--active);cursor:pointer;font-weight:600}
.test-runtime label {display:grid;gap:4px;margin-bottom:8px}
.test-runtime [hidden] {display:none}
.test-runtime details {margin:8px 0;padding:8px;border:1px solid var(--line);border-radius:6px}
.test-runtime textarea {font:12px/1.45 var(--mono);resize:vertical;margin:4px 0}
.test-runtime input,.test-runtime select,.test-runtime textarea {box-sizing:border-box;width:100%;min-width:0;padding:6px;border-radius:6px;border:1px solid var(--line);color:inherit;background:var(--bg)}
.test-runtime button {margin:2px}
.test-runtime ul,.test-runtime ol {list-style-position:inside;padding-left:0;overflow-wrap:anywhere;max-height:170px;overflow:auto;font:12px/1.65 var(--mono)}
.test-runtime pre {overflow:auto;max-height:300px}
.test-retry {margin:10px 0;padding:11px 13px;border-radius:8px;border-left:3px solid var(--error);background:color-mix(in srgb,var(--error) 8%,var(--bg))}
#panel.ide .test-retry p {margin:5px 0 0;color:var(--fg);font-weight:400}
.test-review .test-dialog[open]{display:flex;flex-direction:column}
.test-review .test-dialog > button{align-self:flex-end;margin:6px 12px}
.test-review .test-dialog iframe{flex:1;min-height:0}
.test-draft-head {margin:6px 0;font-size:12px;color:var(--violet)}
.test-draft>code {color:var(--blue)}
.test-draft pre {max-height:min(150px,22vh);padding:9px}
.test-draft pre.source-code {max-height:clamp(130px,calc(var(--ide-height) * .34),380px);padding:7px 0}
.test-draft time {margin-inline:8px;font-variant-numeric:tabular-nums;color:var(--muted)}
.test-draft > button {margin:4px 6px 4px 0}
.test-lines {display:flex;flex-wrap:wrap;gap:4px}
#panel.ide .test-lines button {font:11.5px var(--mono);color:var(--violet);background:color-mix(in srgb,var(--violet) 9%,var(--bg));padding:4px 6px}
#panel.ide .test-lines button:hover {border-color:currentColor}
@container (max-width:520px) {
  .test-fields {grid-template-columns:minmax(0,1fr);gap:3px}
  .test-guide {padding:10px}
  .test-guide ol {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
  .test-guide li:not(:last-child)::after {display:none}
  #panel.ide .test-review-actions button {padding:5px 7px}
  .test-unit .test-row {grid-template-columns:minmax(0,1.5fr) minmax(0,1fr) 54px;gap:4px 8px}
  .test-cells {gap:4px}
  .test-unit .test-head,.test-review .test-given table {font-size:11.5px}
  .test-review .test-given td:nth-child(n) {padding-right:4px}
}
@container (max-width:420px) {
  .test-unit .test-row {grid-template-columns:minmax(0,1fr) 66px}
  .test-unit .test-head > span {display:none}
  .test-unit .test-head > .test-cells,.test-given {grid-column:1/-1}
  .test-result::before {content:attr(data-label);display:block;margin-bottom:3px;font-size:11.5px;color:var(--muted)}
  .test-side {align-self:end}
}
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
#panel.ide #hint {display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px}
#panel.ide #hint .quick-file {padding:0;min-height:0;min-width:0;overflow-wrap:anywhere;text-align:left}
#panel.ide #hint .jsx-verified {margin-left:auto;display:flex;align-items:center;gap:4px;color:var(--active);font:500 11.5px/1.5 var(--ui)}
#panel.ide #hint .jsx-verified:before {content:"";width:8px;height:4px;border:solid currentColor;border-width:0 0 1.5px 1.5px;transform:translateY(-1px) rotate(-45deg)}
#panel.ide .inspection-details>.technical-info {order:5;border-top:1px solid var(--line);font-size:12px;color:var(--muted);overflow-wrap:anywhere}
#panel.ide .technical-info>summary {padding:9px 0;cursor:pointer;color:var(--fg);font-weight:600;font-size:13px}
#panel.ide .technical-info>code {font:12px/1.5 var(--mono);color:var(--fg)}
#panel.ide .technical-info>p {white-space:pre-line;font-size:12px;line-height:1.55;margin:5px 0}
#panel.ide .inspection-details>.analysis-warning {margin:4px 0 8px;font-size:12px;color:light-dark(#874605,#ffca7b)}
#panel.ide[data-tab=settings] :is(.technical-info,.analysis-warning) {display:none}
#panel.ide .analysis-content>h3 {display:none}
#panel.ide .flow-summary section {border:0;padding:10px 0 4px}
#panel.ide .flow-summary h4 {font-size:11px;letter-spacing:.065em;text-transform:uppercase;margin-bottom:6px;color:var(--muted)}
#panel.ide .flow-step {position:relative;border-left:1px solid var(--line);padding:7px 0 6px 16px;margin-left:5px}
#panel.ide .flow-step:before {content:"";position:absolute;left:-4px;top:14px;width:6px;height:6px;border-radius:50%;background:var(--active);box-shadow:0 0 0 3px var(--bg)}
#panel.ide .flow-step p {font-size:13px}
#panel.ide .action-evidence {min-width:0;margin:5px 0 0;overflow-wrap:anywhere}
.src-workspace {display:flex;flex-direction:column;min-width:0}
.src-reader,.src-index {min-width:0}
.src-nav,.src-nav nav,.src-search {display:flex;align-items:center;gap:4px;min-width:0}
.src-nav,.src-search {margin:0 0 6px}
.src-nav nav {flex:1;overflow:auto;white-space:nowrap;scrollbar-width:thin}
#panel.ide :is(.src-nav,.src-search) button {flex:none;min-width:26px;height:26px;padding:0 5px;font:16px/1 var(--ui);background:transparent;border:1px solid transparent;color:var(--muted)}
#panel.ide .src-nav nav button {font:12px/1.4 var(--mono);max-width:min(145px,100%);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#panel.ide .src-nav nav button+button:before {content:'›';margin-right:9px;color:var(--muted)}
#panel.ide .src-nav nav [aria-current],#panel.ide .src-nav button[aria-expanded=true]{color:var(--active);background:var(--tint)}
#panel.ide :is(.src-nav,.src-search) button:disabled {opacity:.42}
#panel.ide :is(.src-nav,.src-search) button:enabled:hover {background:var(--line);color:var(--fg)}
#panel.ide .src-search input {min-width:0;flex:1;padding:4px 6px}
.src-search output {white-space:nowrap;font:12px var(--mono)}
#panel.ide .src-reader mark.src-hit {background:#ffdb75;color:#162536;text-decoration:none}
.src-symbol {cursor:pointer;user-select:text;text-decoration:underline dotted var(--active);text-underline-offset:3px}
.src-symbol[data-confidence] {text-decoration-style:double;text-decoration-color:light-dark(#854302,#f6c077)}
.src-symbol:is(:hover,:focus-visible){color:var(--active);background:var(--tint);outline:1px solid var(--active)}
.src-choices {max-height:120px;overflow:auto;overscroll-behavior:contain;margin-bottom:6px}
#panel.ide .src-choices button {display:block;width:100%;text-align:left;font:12px/1.6 var(--mono);white-space:normal;overflow-wrap:anywhere}
.src-nav,.src-bar,.src-search,.src-more,.src-message {flex-shrink:0}
.src-choices {color:var(--muted);font-size:12px}
.src-search:not([hidden]) {background:var(--surface);padding:4px;border-radius:6px}
.src-bar,.src-heading {display:flex;align-items:center;gap:6px}
.src-bar {padding:3px 0 8px}
.src-path {flex:1;min-width:0}
.src-path>summary {cursor:pointer;font:600 13px/1.6 var(--mono);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.src-path>code {display:block;color:var(--muted);padding:4px 0;font-size:12px}
#panel.ide .src-bar button,#panel.ide .src-more {font:500 12px/1.4 var(--ui);padding:4px 7px;min-height:27px;white-space:normal}
#panel.ide .src-bar :is(.src-editor,.src-focus) {width:28px;flex:none;padding:0;font-size:16px}
#panel.ide .src-reader .code-frame {margin:0}
#panel.ide .src-reader .source-code {max-height:clamp(180px,calc(var(--ide-height) * .43),640px);padding:8px 0;font-size:13px;line-height:1.65;scrollbar-gutter:auto;overscroll-behavior:contain}
#panel.ide .src-reader.nowrap .source-code {white-space:pre;overflow-wrap:normal}
#panel.ide .src-reader .code-line {padding-inline:39px 6px;letter-spacing:-.12px}
#panel.ide :is(.src-bar,.src-nav) svg {width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.7;vertical-align:middle}
#panel.ide .src-reader .code-line:first-child {padding-right:34px}
#panel.ide .src-reader mark {color:inherit;background:color-mix(in srgb,var(--active) 16%,transparent);text-decoration:underline;text-decoration-color:var(--active);text-underline-offset:3px}
#panel.ide .src-reader .code-line:before {font-size:11px;width:30px;user-select:none}
#panel.ide .src-reader .code-line[data-selected] {background:var(--tint);box-shadow:inset 2px 0 var(--active)}
#panel.ide .src-reader .code-line[data-selected]:before {color:var(--active)}
#panel.ide .src-reader .code-copy {top:4px;right:5px;width:25px;height:25px}
#panel.ide .src-whole {margin-top:6px;align-self:flex-start;flex-shrink:0;font:500 12px/1.4 var(--ui);color:var(--active);padding:4px 8px}
#panel.ide .src-whole[aria-pressed=true] {background:var(--tint)}
.src-more,.src-message:not(:empty) {margin-top:6px}
.src-message,.src-proof>div,.src-warnings {font:12px/1.5 var(--ui);color:var(--muted)}
.src-warnings:not(:empty) {color:light-dark(#854302,#f6c077);margin:4px 0}
.src-heading {justify-content:space-between;margin:12px 0 5px;font-size:13px}
.src-heading small {color:var(--muted);font-size:11.5px}
.src-index {container-type:inline-size}
#panel.ide .src-row {display:grid;grid-template-columns:minmax(68px,22%) minmax(0,1fr) minmax(0,30%);align-items:center;width:100%;height:33px;gap:8px;padding:0 8px;border:0;background:none;color:var(--fg);text-align:left;font:12px/1.5 var(--ui)}
#panel.ide .src-row>* {display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
#panel.ide .src-row code {font-size:12.5px}
#panel.ide .src-row[aria-pressed=true] {box-shadow:inset 2px 0 var(--active);background:var(--tint);color:var(--active)}
#panel.ide .src-row:hover {background:var(--line)}
.src-row:not([aria-pressed=true]) :is(.src-type,.src-ref),.src-sub {color:var(--muted)}
#panel.ide .src-row .src-ref {display:flex;justify-content:flex-end;align-items:center;font:11px/1.6 var(--mono)}
.src-base {overflow:hidden;text-overflow:ellipsis}
.src-pos {flex:none}
.src-ref .src-dir {position:absolute;clip-path:inset(50%);width:1px;height:1px}
.src-row[aria-pressed=true] .src-type {font-weight:600}
#panel.ide .src-row .src-sub {display:none}
#panel.ide .src-row[data-kind=api] .src-type {color:light-dark(#3c5ba2,#91beff)}
#panel.ide .src-row[data-kind=action] .src-type {color:light-dark(#784899,#caaaf9)}
#panel.ide .src-row:is([data-kind=disabled],[data-kind=visible]):not([aria-pressed=true]) .src-type {color:light-dark(#825113,#e2be86)}
.src-group>summary,.src-proof>summary {padding:7px 3px;cursor:pointer;font-size:12px;color:var(--muted);font-weight:550}
.src-group>summary:hover,.src-proof>summary:hover {color:var(--active)}
.src-proof {border-top:1px solid var(--line);margin-top:5px}
.src-proof>div {padding:4px 5px 9px;white-space:pre-wrap}
#panel.ide:not([data-tab=source]) .raw-facts {display:none}
#panel.ide .raw-facts>h4 {margin:12px 0 0;font-size:12px;color:var(--fg)}
#panel.ide .raw-findings {list-style:none;margin:0;padding:0}
#panel.ide .raw-findings>li {display:flex;flex-wrap:wrap;align-items:center;gap:2px 8px;padding:2px 0}
#panel.ide .raw-findings .confidence {margin:0}
#panel.ide .raw-findings code {flex:1 1 0;min-width:90px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:12px/1.6 var(--mono);color:var(--fg)}
#panel.ide .raw-findings .source-link {font:11px/1.6 var(--mono);padding:3px 0;max-width:55%;overflow-wrap:anywhere}
#panel.ide .raw-findings :is(small,pre) {flex-basis:100%;min-width:0;margin:0}
.src-divider {display:none}
.src-workspace:has(.src-divider[aria-orientation=vertical]) {flex-direction:row;height:max(225px,calc(var(--ide-height) - 285px))}
.src-workspace:has(.src-divider[aria-orientation=vertical]) .src-reader {order:3;flex:calc(100 - var(--src-share)) 1 0;display:flex;flex-direction:column;min-height:0}
.src-divider[aria-orientation=vertical] {order:2;display:grid;place-items:center;cursor:col-resize;flex:0 0 18px;touch-action:none;user-select:none}
.src-divider[aria-orientation=vertical]::before {content:'';width:4px;height:44px;background:var(--line);border-radius:3px}
.src-divider:is(:hover,:focus-visible,:active)::before {background:var(--active)}
.src-divider:focus-visible {outline:2px solid var(--active)}
.src-divider[aria-orientation=vertical]+.src-index {flex:var(--src-share) 1 0;overflow:auto;scrollbar-width:thin;overscroll-behavior:contain}
.src-divider[aria-orientation=vertical]+.src-index .src-heading {margin-top:5px}
#panel.ide .src-workspace.reading :is(.src-index,.src-divider) {display:none}
#panel.ide .src-workspace.reading .src-reader {display:flex;flex-direction:column;height:max(210px,calc(var(--ide-height) - 285px))}
#panel.ide .src-workspace:is(.reading,:has(.src-divider[aria-orientation=vertical])) .src-code {flex:1;min-height:0}
#panel.ide .src-workspace:is(.reading,:has(.src-divider[aria-orientation=vertical])) :is(.code-frame,.source-code) {height:100%;max-height:none}
@container (max-width:390px) {
  #panel.ide .src-row {height:auto;min-height:42px;grid-template-columns:30% minmax(0,1fr);gap:0 6px;padding-block:3px}
  #panel.ide .src-row .src-ref {grid-column:2;justify-content:flex-start}
}
#panel.ide .selection-overview{min-width:0;overflow-wrap:anywhere;padding:2px 0 12px;font-size:13px;line-height:1.5}
#panel.ide .selection-overview h4{margin:12px 0 5px;font-size:13px;color:var(--fg)}
#panel.ide .overview-state{display:flex;align-items:center;justify-content:space-between;gap:8px;border-radius:6px;background:var(--tint);padding:7px 10px}
#panel.ide .overview-state strong{display:flex;align-items:center;gap:6px;color:var(--active)}
#panel.ide .overview-state strong:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}
#panel.ide .overview-state:not([data-state=enabled]){background:color-mix(in srgb,#e09432 12%,var(--bg))}
#panel.ide .overview-state:not([data-state=enabled]) strong{color:light-dark(#874605,#ffca7b)}
#panel.ide .overview-rules{margin:0;padding:0;list-style:none}
#panel.ide :is(.overview-rules li,.overview-line){display:flex;align-items:baseline;gap:3px 8px;flex-wrap:wrap;padding:3px 0}
#panel.ide .overview-rules li span{flex:1 1 170px}
#panel.ide .overview-rules li span:before{content:"•";margin-right:7px;color:var(--muted)}
#panel.ide .overview-line span{color:var(--muted)}
#panel.ide .selection-overview code{font:12px/1.55 var(--mono);font-variant-ligatures:none;white-space:pre-wrap;overflow-wrap:anywhere}
#panel.ide .overview-path{display:block;color:var(--active);margin:4px 0}
#panel.ide .selection-overview .overview-ref{font:11px/1.5 var(--mono);color:var(--muted);padding:0;margin-left:auto;white-space:normal;overflow-wrap:anywhere;border:0;min-width:0;max-width:100%;background:none}
#panel.ide .selection-overview button.overview-ref:hover{color:var(--active);text-decoration:underline}
#panel.ide .overview-text{order:3}
#panel.ide :is(.overview-text,.overview-code) summary{font-size:12px;font-weight:500;cursor:pointer;color:var(--muted);margin:8px 0 0}
#panel.ide .overview-code code{display:block;background:var(--surface);padding:3px 8px}
#panel.ide .overview-text .translation-card{margin:5px 0;border-radius:6px;border:1px solid var(--line)}
#panel.ide .overview-note{display:block;font-size:11.5px;color:var(--muted);margin-top:4px}
#panel.ide :is(.overview-tree,.overview-evidence,.component-view>details){border-top:1px solid var(--line);margin:0;padding:0}
#panel.ide :is(.overview-tree,.overview-evidence,.component-view>details)>summary{font-size:13px;font-weight:600;cursor:pointer;padding:9px 0}
#panel .overview-tree>summary h3{display:inline;font-size:13px}
#panel.ide .component-view:empty{display:none}
#panel.ide:not([data-tab=overview]) :is(.overview-evidence,.selection-overview){display:none}
#panel.ide .flow-step summary {color:var(--muted);opacity:1;padding-top:3px}
#panel.ide .confidence {border:0;background:color-mix(in srgb,currentColor 9%,transparent);padding:2px 5px;border-radius:4px;font:600 10px/1.35 var(--mono);margin:0 0 0 6px}
#panel.ide .flow-explanation {border-color:var(--active);background:var(--tint);padding:10px 12px}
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
#panel.ide:not([data-tab=overview]) :is(.translation-card,.analysis-content>.source-notice,.flow-summary,.analysis-content>.empty-evidence),
#panel.ide:not([data-tab=source]) .technical-details,
#panel.ide:not([data-tab=chat]) .followup,
#panel.ide:not([data-tab=settings]) .more-options,
#panel.ide[data-tab=settings] [data-testid=analysis-status] {display:none}
#panel.ide .ide-footer {border-top:1px solid var(--line);border-bottom:0;justify-content:space-between;gap:8px;padding:2px 14px}
#panel.ide .ide-footer button {font-size:11.5px;padding:0;gap:6px;box-shadow:none;min-height:0}
#panel.ide .ide-footer button:before {content:"";width:7px;height:7px;border-radius:50%;background:var(--muted)}
#panel.ide .ide-footer :is([data-state=ready],#analysis-toggle):before {background:var(--active)}
#panel.ide .ide-footer button[data-state=unavailable]:before {background:#f59e0b}
#panel.ide .ide-ai:after {content:"";width:5px;height:5px;border:solid currentColor;border-width:0 1px 1px 0;transform:rotate(45deg);margin:-3px 0 0 2px}
#panel.ide .ide-footer button:hover {color:var(--active)}
#panel.ide[data-window=min]>:not(.ide-top),#panel.ide[data-window=min] .ide-layout {display:none}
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
#panel.ide .business-pane {min-width:0;overflow-wrap:anywhere}
#panel.ide .business-section>summary {position:sticky;top:0;z-index:1;background:var(--bg);display:flex;align-items:center;gap:9px;cursor:pointer;list-style:none;padding:6px 3px;border-radius:5px;color:var(--active)}
.business-section>summary::-webkit-details-marker {display:none}
#panel.ide .business-section>summary:hover {background:var(--surface)}
#panel.ide .business-section>summary:focus-visible {outline:2px solid var(--active)}
.business-section>summary::before {content:"";width:6px;height:6px;flex:none;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(-45deg)}
.business-section[open]>summary::before {transform:rotate(45deg) translate(-1px,-1px)}
#panel.ide .business-section>summary h3 {color:inherit;margin:0;font-size:13px}
#panel.ide .business-pane .finding {background:var(--surface);border-color:var(--line);border-inline-start-color:var(--active);padding:10px 12px;line-height:1.55}
#panel.ide .business-pane .finding-time {display:block;margin-top:5px;color:var(--muted)}
#panel.ide .business-pane .confidence {margin-left:0}
#panel.ide[data-tab=business] #panel-body {overflow-anchor:auto}
#panel.ide .business-flow {position:relative;margin:0 0 6px;min-width:0;border-bottom:1px solid var(--line);padding-bottom:6px}
#panel.ide .business-flow>summary {position:static;min-height:32px;box-sizing:border-box;gap:6px;flex-wrap:wrap}
#panel.ide .business-flow[open]:has(.business-scale:not([hidden]))>summary {margin-right:136px}
.business-status {display:inline-flex;align-items:center;gap:5px;margin-left:auto;font-size:11px;font-weight:500;color:var(--muted)}
.business-status::before {content:'';flex:none;width:6px;height:6px;border-radius:50%;background:currentColor}
.business-status[data-state=ready] {color:light-dark(#08744f,#70dbb3)}
.business-status[data-state=loading] {color:light-dark(#995200,#ffc682)}
.business-provider,.business-info {font-size:11.5px;color:var(--muted);margin:5px 0 0}
.business-info summary {cursor:pointer;padding:3px}
.business-tools,.business-chooser,.business-scale,.business-location {display:flex;align-items:center;gap:5px}
.business-tools {position:relative;margin:5px 0 8px}
.business-chooser {min-width:0;flex:1}
.business-owner {max-width:34%;font-size:12px;text-overflow:ellipsis;overflow:hidden;white-space:nowrap}
#panel.ide .business-tools select {min-width:0;height:30px;text-overflow:ellipsis;font-size:12px;padding:0 4px;max-width:100%}
#panel.ide .business-actions {width:0;flex:1}
#panel.ide .business-original {height:30px;padding:0 6px;font-size:12px;color:var(--active);white-space:nowrap}
#panel.ide .business-original[aria-expanded=true] {background:var(--tint);border-color:var(--active)}
.business-original-text {margin:0 0 6px;padding:5px 8px;border-left:2px solid var(--active);background:var(--tint);overflow-wrap:anywhere;user-select:text}
#panel.ide .business-scope {max-width:39%}
#panel.ide .business-index {font-size:12px;margin:0}
.business-index>summary {display:flex;align-items:center;gap:4px;cursor:pointer;padding:0 6px;height:28px;color:var(--active);border-radius:5px;border:1px solid var(--line);list-style:none}
.business-index[open]>summary,.business-index>summary:hover {background:var(--tint)}
.business-matches {position:absolute;z-index:3;left:0;right:0;top:calc(100% + 4px);padding:10px;background:var(--bg);border:1px solid var(--line);border-radius:7px;box-shadow:0 6px 16px #0002}
#panel.ide .business-search {box-sizing:border-box;width:100%;font:inherit;padding:7px 9px;background:var(--surface);color:var(--fg);border:1px solid var(--line);margin-bottom:6px}
.business-groups {max-height:min(28vh,240px);overflow:auto;overscroll-behavior:contain}
.business-groups summary {font-weight:600;cursor:pointer;padding:4px 0}
#panel.ide .business-index ol {margin:6px 0;padding-left:22px}
#panel.ide .business-index button {border:0;background:none;color:var(--active);padding:4px 0;white-space:normal;text-align:start}
.business-scale {position:absolute;right:0;top:2px;gap:2px}
#panel.ide .business-scale button {padding:0;width:26px;height:28px;font-size:15px}
#panel.ide .business-scale .business-reset {font-size:11px;width:44px;font-variant-numeric:tabular-nums}
.business-viewport {max-height:clamp(215px,calc(var(--ide-height) - 355px),530px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;border-radius:9px;border:1px solid var(--line);background:radial-gradient(circle,var(--line) .8px,transparent 1px) 0 0/14px 14px,var(--surface);cursor:grab;user-select:none}
#panel.ide[data-window=max] .business-viewport {max-height:65vh}
.business-viewport:active {cursor:grabbing}
.business-workspace:has(.business-proof:not([hidden])) {display:flex;flex-direction:column;height:min(max(320px,calc(var(--ide-height) - 308px)),max(164px,calc(var(--ide-height) - 202px)));min-width:0}
#panel.ide[data-short][data-tab=business] .ide-top {height:30px}
#panel.ide[data-short][data-tab=business] #panel-header {padding-block:0}
#panel.ide[data-short][data-tab=business] .ide-tabs button {height:30px}
#panel.ide[data-short] .business-location {padding-block:1px}
#panel.ide[data-short] .business-more {position:static}
#panel.ide[data-short] .business-proof .business-more+.business-block .code-copy {top:4px}
.business-workspace:has(.business-divider[aria-orientation=vertical]:not([hidden])) {flex-direction:row}
#panel.ide .business-workspace:has(.business-proof:not([hidden])) .business-viewport {min-width:0;min-height:0;max-height:none;flex:var(--diagram-share) 1 0;overflow-anchor:none}
.business-divider {display:grid;place-items:center;flex:0 0 14px;cursor:row-resize;touch-action:none;user-select:none;border-radius:5px}
.business-divider::before {content:'';height:4px;width:38px;border-radius:3px;background:var(--muted);opacity:.65}
.business-divider[aria-orientation=vertical] {cursor:col-resize}
.business-divider[aria-orientation=vertical]::before {height:38px;width:4px}
.business-divider:is(:hover,:active,:focus-visible)::before {background:var(--active);opacity:1}
.business-divider:focus-visible,.business-sources:focus-visible {outline:2px solid var(--active);outline-offset:-2px}
.business-proof {display:flex;flex-direction:column;flex:calc(100 - var(--diagram-share)) 1 0;min-width:0;min-height:0;background:var(--bg);border:1px solid var(--line);border-radius:9px;overflow:hidden}
.business-sources {min-height:0;flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;overflow-anchor:none}
.business-sources>.business-guard {padding:0 9px}

.business-diagram {--wire:color-mix(in srgb,var(--muted) 75%,var(--surface));width:100%;padding:12px 9px;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;gap:16px;margin:auto}
.business-diagram>* {position:relative}
.business-diagram>:not(:last-child)::after {content:'';position:absolute;left:50%;top:100%;width:1px;height:16px;background:var(--wire)}
.business-diagram>:not(:first-child)::before {content:'';position:absolute;top:-6px;left:calc(50% - 4px);border:4px solid transparent;border-top:6px solid var(--wire);border-bottom:0}
.business-column {display:flex;flex-direction:column;align-items:stretch;gap:6px;min-width:0;flex:1;position:relative}
.business-gates,.business-branches {display:flex;align-items:stretch;justify-content:center;gap:14px;width:100%;max-width:640px}
.business-diagram>.business-column,.business-diagram>.business-step,.business-branches>.business-column:only-child,.business-gates>.business-column:only-child {width:86%;max-width:320px;flex:none}
.business-branches:has(>:nth-child(2)) {padding-top:12px}
.business-branches:has(>:nth-child(2))::before {left:calc(25% - 4px);top:0;width:calc(50% + 7px);border:1px solid var(--wire);border-radius:7px 7px 0 0;border-bottom:none;height:12px}
.business-branches:has(>:nth-child(2)):not(:last-child) {padding-bottom:12px}
.business-branches:has(>:nth-child(2)):not(:last-child)>.business-column::after {content:'';position:absolute;top:100%;height:12px;width:calc(50% + 7px);border-bottom:1px solid var(--wire)}
.business-branches>.business-column:first-child::after {left:50%;border-left:1px solid var(--wire);border-radius:0 0 0 6px}
.business-branches>.business-column:last-child::after {right:50%;border-right:1px solid var(--wire);border-radius:0 0 6px 0}
.business-diagram {--guard:light-dark(#995200,#ffc682);--tone:light-dark(#3157aa,#a7baff)}
.business-column[data-moment=after] {--tone:light-dark(#08744f,#70dbb3)}
.business-column[data-moment=error] {--tone:light-dark(#ae293e,#ffa5a5)}
.business-column[data-moment=always] {--tone:var(--muted)}
.business-flow svg {width:14px;height:14px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.business-phase,.business-step small {display:flex;gap:4px;align-items:center;justify-content:center;color:var(--tone);font-size:11px;font-weight:650;text-align:center}
.business-group {text-align:center;font-size:11.5px}
.business-group>summary {display:list-item;list-style-position:inside;cursor:pointer;color:var(--tone);border:1px dashed color-mix(in srgb,var(--tone) 65%,var(--line));background:var(--bg);border-radius:7px;padding:6px 10px;font-weight:600}
.business-group>summary:hover {background:var(--tint)}
.business-group[open]>:not(summary) {margin-top:6px}
.business-conditions {--tone:var(--guard);width:100%;max-width:640px}
.business-conditions>summary {width:fit-content;margin:auto;border-style:solid;border-radius:18px}
#panel.ide .business-step {display:flex;align-items:center;flex-direction:column;gap:2px;padding:6px 8px;min-width:0;box-sizing:border-box;border:1px solid color-mix(in srgb,var(--tone) 50%,var(--line));background:var(--bg);border-radius:8px;white-space:normal;overflow-wrap:anywhere;line-height:1.35;font-size:12px;cursor:pointer}
#panel.ide .business-setup .business-step {width:100%}
#panel.ide .business-step[data-kind=action] {border-radius:20px;font-weight:600;background:color-mix(in srgb,var(--tone) 8%,var(--bg))}
#panel.ide .business-step:is([data-kind=disabled],[data-kind=visible]) {--tone:var(--guard)}
#panel.ide .business-step:is([data-kind=api],[data-kind=navigation]) {--tone:light-dark(#7046ac,#d3adff)}
#panel.ide .business-step[aria-pressed=true] {box-shadow:0 0 0 2px var(--active)}
.business-guard {color:light-dark(#995200,#ffc682);font-size:11.5px}
.business-step .business-guard {display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.business-location {flex:none;padding:4px 6px 4px 10px;background:var(--surface);border-bottom:1px solid var(--line);font:11.5px var(--mono)}
.business-location strong {flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;direction:rtl;text-align:left;unicode-bidi:plaintext}
#panel.ide .business-location button {display:grid;place-items:center;flex:none;width:28px;height:27px;padding:0;font-size:18px}
#panel.ide .business-proof .source-code {max-height:none;overflow:visible;border-radius:0;border:none}
#panel.ide .business-proof .code-frame {display:grid;grid-template-columns:minmax(0,1fr);margin:0}
#panel.ide .business-proof .code-frame>.source-code {grid-area:1/1}
#panel.ide .business-proof .code-frame>.code-copy {grid-area:1/1;position:sticky;align-self:start;justify-self:end;top:4px;margin:4px;z-index:1}
#panel.ide .business-full {margin:3px 6px;color:var(--active);font-size:11.5px}
.business-more {position:sticky;top:0;z-index:2;background:var(--bg);border-bottom:1px solid var(--line)}
#panel.ide .business-proof .business-more+.business-block .code-copy {top:40px}
#panel.ide .business-full[aria-busy] {cursor:progress}
#panel.ide .business-proof .code-line[data-selected] {background:color-mix(in srgb,var(--active) 15%,transparent);box-shadow:inset 3px 0 var(--active)}
.business-together {color:var(--muted);font-size:11px}
.request-status {flex:none;margin:0 4px 0 8px;color:var(--active);font:600 11.5px var(--ui)}
.request-status:not([data-certainty=verified]) {color:light-dark(#995200,#ffc682)}
.request-observed {color:var(--muted)}
.request-trace {padding:6px 10px;border-bottom:1px solid var(--line);font:500 11.5px/1.55 var(--ui);overflow-wrap:anywhere}
.request-trace p {margin:2px 0}
.request-trace ul {margin:4px 0 0;padding-left:16px}
#panel.ide .request-trace button {display:inline;border:none;background:none;padding:2px 0;min-height:0;font:11.5px var(--mono);color:light-dark(#1556a4,#89c3ff);text-align:left;white-space:normal;overflow-wrap:anywhere}
#panel.ide .request-trace button:hover {text-decoration:underline}
.business-related {border-top:1px solid var(--line);padding:6px}
.business-related summary {cursor:pointer;overflow-wrap:anywhere}
.business-pane .section-note {font-size:11.5px}
@container (max-width:340px) {
  #panel.ide .business-flow[open]:has(.business-scale:not([hidden]))>summary {margin-right:0}
  .business-scale {position:static;justify-content:center;margin-bottom:6px}
}
@container (max-width:560px){
  #panel.ide .ide-tabs button {flex:1;padding:0 4px}
}
@container (max-width:478px){
  #panel.ide:not([data-window=min]) .ide-title span {display:none}
  #panel.ide .ide-top {gap:0;padding:0 5px}
  .ide-layout {gap:0;margin-right:0;padding:0 2px}
}
@container (max-width:510px){
  #panel.ide .ide-tabs button svg {display:none}
  #panel.ide .ide-tabs {gap:0;padding:0 4px}
}
@container (max-width:399px){
  #panel.ide .ide-tabs button {font-size:11px;white-space:normal;padding:0 3px}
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
