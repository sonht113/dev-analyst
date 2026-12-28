export function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
  });
}

export function snippet(file, source) {
  return `<div class="snippet">
  <div class="snippet-bar"><span>${escapeHtml(file)}</span><button class="copy" data-copy hidden>Sao chép</button></div>
  <pre tabindex="0" aria-label="${escapeHtml(file)}"><code>${highlight(source.trim())}</code></pre>
</div>`;
}

export function installCommands(pnpm, npm) {
  return `<div class="install" data-install>
  <div class="command-options" role="group" aria-label="Trình quản lý package" hidden>
    <button data-manager="pnpm" aria-pressed="true">pnpm</button>
    <button data-manager="npm" aria-pressed="false">npm</button>
  </div>
  <div data-command="pnpm">${snippet('pnpm', pnpm)}</div>
  <div data-command="npm">${snippet('npm', npm)}</div>
</div>`;
}

export function callout(title, body) {
  return `<aside class="callout"><strong>${title}</strong><p>${body}</p></aside>`;
}

export const repository = 'https://github.com/sonht113/dev-analyst';
export const npmScope = 'https://www.npmjs.com/package/@devanalyst';

export function upstream(file) {
  return `${repository}/blob/master/${file}`;
}
const paths = {
  vite: 'M13 2 4 13h7l-1 9 10-13h-7z',
  next: 'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M9 16V8l10 12M15 8v5',
  inspector: 'M9 3H3v6m12-6h6v6M3 15v6h6m1-11 11 4-5 2-2 5z',
  lab: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2M10 9l5 3-5 3z',
  configuration: 'M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11M9 4h4v4H9zM14 10h4v4h-4zM6 16h4v4H6z',
  claude: 'M10 4q1 7 8 8-7 1-8 8-1-7-8-8 7-1 8-8M19 2v6m-3-3h6m-2 11v5m-2.5-2.5h5',
  troubleshooting: 'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01',
  packages: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  compatibility: 'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0m5 0 3 3 5-6',
  tests: 'M9 3h6M10 3v6L4.5 18.5q-1 2.5 1.5 2.5h12q2.500 0 1.500-2.500L14 9V3M7.500 15h9',
  qa: 'M4 6l2 2 3-4M4 16l2 2 3-4M13 6h8m-8 10h8',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  terminal: 'm5 6 6 6-6 6m8-1h6',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 3l-4 18',
  translate: 'M2 5h12M8 2v3M4 9l7 7M12 5Q10 14 2 17m10 4 5-13 5 13m-8-4h6',
  menu: 'M3 6h18M3 12h18M3 18h18',
  moon: 'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z',
  sun: 'M7 12a5 5 0 1 1 10 0 5 5 0 1 1-10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  copy: 'M9 8h11v13H9zM5 16H4V3h11v1',
  clock: 'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M12 7v5l3 2',
};
export function icon(name) {
  return `<svg class="icon icon-${name}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

// Tokenize the authored examples at build time, keeping their clipboard text intact.
function highlight(source) {
  const tokens =
    /(\/\/[^\n]*|^# [^\n]*)|('[^'\n]*'|"[^"\n]*")|\b(import|from|const|export|default|return|await|function|true|false|pnpm|npm|npx|node)\b|([\w$]+)(?=\s*\()/gm;
  let out = '',
    last = 0;
  for (const match of source.matchAll(tokens)) {
    const kind = match[1] ? 'comment' : match[2] ? 'string' : match[3] ? 'keyword' : 'function';
    out +=
      escapeHtml(source.slice(last, match.index)) +
      `<span class="tok-${kind}">${escapeHtml(match[0])}</span>`;
    last = match.index + match[0].length;
  }
  return out + escapeHtml(source.slice(last));
}
