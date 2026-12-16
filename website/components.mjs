export function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
  });
}

export function snippet(file, source) {
  return `<div class="snippet">
  <div class="snippet-bar"><span>${escapeHtml(file)}</span><button class="copy" data-copy hidden>Sao chép</button></div>
  <pre tabindex="0" aria-label="${escapeHtml(file)}"><code>${escapeHtml(source.trim())}</code></pre>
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
export const npmScope = 'https://www.npmjs.com/package/@sonht113';

export function upstream(file) {
  return `${repository}/blob/master/${file}`;
}
