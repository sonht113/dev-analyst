import type { EditSelection } from '@devanalyst/core';
import type { DisplayLanguage } from './inspection-strings.js';

const messages = {
  en: {
    title: 'Review change',
    preparing: 'Preparing context…',
    queued: 'Waiting in queue…',
    context: 'Checking context…',
    startup: 'Starting CLI and checking login…',
    provider: 'Waiting for provider…',
    retry: 'Waiting to retry…',
    validating: 'Validating changes…',
    stop: 'Stop',
    stopped: 'Stopped. No changes made.',
    error: 'Review unavailable. Check the local bridge and frame permissions.',
  },
  vi: {
    title: 'Duyệt thay đổi',
    preparing: 'Đang chuẩn bị ngữ cảnh…',
    queued: 'Đang xếp hàng…',
    context: 'Đang kiểm tra ngữ cảnh…',
    startup: 'Đang khởi động CLI và kiểm tra đăng nhập…',
    provider: 'Đang chờ nhà cung cấp…',
    retry: 'Đang chờ thử lại…',
    validating: 'Đang kiểm tra thay đổi…',
    stop: 'Dừng',
    stopped: 'Đã dừng. Chưa ghi thay đổi.',
    error: 'Không mở được bản duyệt. Kiểm tra kết nối và quyền nhúng khung cục bộ.',
  },
  ja: {
    title: '変更を確認',
    preparing: 'コンテキストを準備中…',
    queued: '順番待ち…',
    context: 'コンテキストを確認中…',
    startup: 'CLI の起動とログインの確認中…',
    provider: '応答待ち…',
    retry: '再試行待ち…',
    validating: '変更を確認中…',
    stop: '停止',
    stopped: '停止しました。変更はありません。',
    error: 'ローカル接続とフレームの許可を確認してください。',
  },
};

export const reviewStyles = `
.edit-progress{display:flex;align-items:center;gap:9px;padding:9px 0 2px;font-size:12px;color:var(--accent)}
.edit-progress time{font:12px var(--mono);font-variant-numeric:tabular-nums}
.edit-progress button{margin-left:auto;font-size:12px}.edit-progress button:before{content:'■';font-size:10px;margin-right:6px}
.edit-progress:before{content:'';display:block;width:14px;height:14px;border-radius:50%;border:2px solid var(--edge);border-top-color:currentColor;animation:edit-spin .8s linear infinite}
@keyframes edit-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.edit-progress:before{animation:none}}
.edit-dialog{position:fixed;inset:0;margin:auto;width:min(920px,94vw);height:min(720px,86dvh);max-width:none;max-height:none;padding:0;overflow:hidden;pointer-events:auto;border:1px solid var(--edge);border-radius:16px;box-shadow:var(--shadow);background:var(--bg);z-index:10}
.edit-dialog::backdrop{background:#040d20a3;pointer-events:auto}
.edit-dialog iframe{display:block;width:100%;height:100%;border:0}
.edit-dialog.compact{height:min(540px,86dvh);width:min(800px,94vw)}
.edit-dialog.large{width:100vw;height:100dvh;border-radius:0;border:0}
.edit-dialog.toast{inset:auto 12px 58px auto;width:min(500px,calc(100vw - 24px));height:94px;border-radius:12px}
.edit-dialog.toast.failure{height:140px}
`;

interface Job {
  dispose: () => void;
  pending: boolean;
}
export function createEditReview(
  surface: HTMLElement,
  composer: HTMLElement,
  instruction: HTMLTextAreaElement,
  notice: HTMLElement,
) {
  const progress = document.createElement('div');
  progress.className = 'edit-progress';
  progress.hidden = true;
  const status = document.createElement('span'),
    elapsed = document.createElement('time'),
    stop = document.createElement('button');
  status.setAttribute('role', 'status');
  stop.type = 'button';
  progress.append(status, elapsed, stop);
  instruction.parentElement?.after(progress);
  let active: Job | null = null;
  let toast: Job | null = null;
  let undo: Job | null = null;
  function cancel() {
    if (active?.pending) active.dispose();
  }
  function start(
    grant: { origin: string; key: string },
    target: string,
    text: string,
    language: DisplayLanguage,
    coding: EditSelection,
  ) {
    if (active) return;
    const t = messages[language];
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', t.title);
    dialog.className = 'edit-dialog';
    const frame = document.createElement('iframe');
    frame.title = t.title;
    frame.name = 'devanalyst-' + crypto.randomUUID();
    dialog.append(frame);
    surface.append(dialog);
    const form = document.createElement('form');
    form.method = 'post';
    form.acceptCharset = 'UTF-8';
    form.target = frame.name;
    form.action = grant.origin + '/__devanalyst/review';
    for (const [name, value] of Object.entries({
      key: grant.key,
      target,
      instruction: text,
      language,
      theme: surface.dataset['theme'] ?? 'system',
      ...coding,
      additional: coding.method === 'attribute' ? coding.additional?.join(',') : undefined,
      include: coding.include.join(','),
    })) {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      if (value === undefined) continue;
      input.value = value;
      form.append(input);
    }
    const started = performance.now();
    const tick = () => {
      elapsed.textContent = ((performance.now() - started) / 1000).toFixed(1) + 's';
    };
    const controls = [...composer.querySelectorAll('textarea,select,input,button')].filter(
      (node) => node !== stop && !node.matches(':disabled, .edit-close'),
    );
    for (const node of controls) node.setAttribute('disabled', '');
    progress.hidden = false;
    status.textContent = t.preparing;
    stop.textContent = t.stop;
    tick();
    const interval = window.setInterval(tick, 100);
    // A page CSP may block the initial POST before a frame even loads.
    let timeout = window.setTimeout(failed, 10000);
    let deciding = false;
    let released = false;
    const job: Job = { dispose, pending: true };
    active = job;
    function release() {
      if (released) return;
      released = true;
      clearInterval(interval);
      progress.hidden = true;
      stop.onclick = null;
      for (const node of controls) node.removeAttribute('disabled');
      if (active === job) active = null;
    }
    function dispose() {
      release();
      clearTimeout(timeout);
      window.removeEventListener('message', receive);
      if (toast === job) toast = null;
      if (undo === job) undo = null;
      dialog.close();
      dialog.remove();
    }
    function failed() {
      dispose();
      notice.textContent = t.error;
    }
    stop.onclick = () => {
      dispose();
      notice.textContent = t.stopped;
      instruction.focus({ preventScroll: true });
    };
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      if (!deciding) dispose();
    });
    function receive(event: MessageEvent<unknown>) {
      if (!event.isTrusted || event.origin !== grant.origin || event.source !== frame.contentWindow)
        return;
      for (const stage of [
        'queued',
        'context',
        'startup',
        'provider',
        'validating',
        'retry',
      ] as const) {
        if (event.data === 'devanalyst.edit.' + stage) {
          if (job.pending) status.textContent = t[stage];
          return;
        }
      }
      switch (event.data) {
        case 'devanalyst.edit.preparing':
          clearTimeout(timeout);
          timeout = window.setTimeout(failed, 310000);
          break;
        case 'devanalyst.edit.compact':
        case 'devanalyst.edit.ready':
          if (!job.pending) return;
          job.pending = false;
          clearInterval(interval);
          progress.hidden = true;
          clearTimeout(timeout);
          // The bridge reports expiry inside the frame and disables approval.
          dialog.classList.toggle('compact', event.data === 'devanalyst.edit.compact');
          dialog.showModal();
          frame.focus();
          break;
        case 'devanalyst.edit.expand':
        case 'devanalyst.edit.restore':
          dialog.classList.toggle('large', event.data === 'devanalyst.edit.expand');
          break;
        case 'devanalyst.edit.deciding':
          deciding = true;
          clearTimeout(timeout);
          timeout = window.setTimeout(failed, 30000);
          break;
        case 'devanalyst.edit.close':
          dispose();
          break;
        case 'devanalyst.edit.done':
        case 'devanalyst.edit.failed':
        case 'devanalyst.edit.rejected':
        case 'devanalyst.edit.undone': {
          deciding = false;
          job.pending = false;
          release();
          clearTimeout(timeout);
          if (toast !== job) toast?.dispose();
          const error = event.data === 'devanalyst.edit.failed';
          const applied = event.data === 'devanalyst.edit.done';
          if (applied) {
            undo?.dispose();
            undo = job;
          } else {
            if (undo === job) undo = null;
            toast = job;
          }
          dialog.close();
          dialog.className = 'edit-dialog toast' + (error ? ' failure' : '');
          if (undo && undo !== job) dialog.style.bottom = '162px';
          dialog.show();
          if (!applied && instruction.isConnected) instruction.focus({ preventScroll: true });
          timeout = window.setTimeout(dispose, applied ? 300000 : error ? 15000 : 3500);
          break;
        }
      }
    }
    window.addEventListener('message', receive);
    frame.addEventListener('load', () => {
      const waitingForDecision = deciding;
      if (!job.pending && !deciding) return;
      // A blocked frame or rejected POST has no status script.
      window.setTimeout(() => {
        if (dialog.isConnected && (waitingForDecision ? deciding : job.pending)) failed();
      }, 500);
    });
    document.body.append(form);
    try {
      form.submit();
    } catch {
      failed();
    } finally {
      form.remove();
    }
  }
  return {
    start,
    cancel,
    dispose() {
      active?.dispose();
      toast?.dispose();
      undo?.dispose();
    },
  };
}
