import type {
  TestDraft,
  TestDraftIntent,
  TestReport,
  TestRunEvidence,
  TestTarget,
} from '@devanalyst/core';
import type { createComponentClient } from './component-client.js';
import { paintBlock } from './code-view.js';
import { label as uiLabel, type DisplayLanguage } from './inspection-strings.js';
import { words } from './qa-cases.js';
import { validRun, type createReview } from './test-review.js';

export type DraftPreview = Extract<TestDraft, { stage: 'preview' }>;
export type ReadyDraft = Extract<TestDraft, { stage: 'ready' }>;
export type DraftRequest = Exclude<TestDraftIntent, { action: 'cancel' }>;
type Review = ReturnType<typeof createReview>;

export function providerName(preview?: DraftPreview) {
  if (!preview) return 'AI';
  return preview.destination.provider === 'claude' ? 'Claude' : 'Codex';
}

/** What to do about a failed connection. Other errors have no message here. */
export function connectionMessage(error: string, locale: DisplayLanguage, provider: string) {
  const { t } = words(locale);
  switch (error) {
    case 'AI_PROVIDER_UNAVAILABLE':
      return t(
        `Chưa kết nối được với ${provider}. Kiểm tra mạng hoặc đợi một lát rồi thử lại.`,
        `Couldn’t reach ${provider}. Check your connection or wait a moment and try again.`,
        `${provider} に接続できません。ネットワークを確認するか、少し待ってから再試行してください。`,
      );
    case 'AI_TIMEOUT':
      return t(
        `${provider} chưa phản hồi kịp. Hãy thử lại sau ít phút.`,
        `${provider} took too long to respond. Try again in a few minutes.`,
        `${provider} の応答がタイムアウトしました。数分後に再試行してください。`,
      );
    case 'AI_AUTH_UNAVAILABLE':
      return t(
        `Hãy đăng nhập lại vào ${provider} trong terminal rồi thử lại.`,
        `Sign in to ${provider} again in your terminal, then retry.`,
        `ターミナルで ${provider} に再ログインしてから再試行してください。`,
      );
    case 'AI_RATE_LIMITED':
      return t(
        'Đã gửi quá nhiều yêu cầu. Đợi một lát rồi thử lại.',
        'Too many requests. Wait a moment and try again.',
        'リクエストが多すぎます。少し待ってから再試行してください。',
      );
    case 'AI_QUOTA_EXHAUSTED':
      return t(
        `Đã hết lượt sử dụng ${provider}. Thử lại khi tài khoản có thêm lượt.`,
        `The ${provider} usage limit was reached. Retry when quota is available.`,
        `${provider} の利用上限に達しました。利用枠が回復してから再試行してください。`,
      );
    case 'AI_CLI_FAILED':
      return t(
        `Không chạy được yêu cầu. Kiểm tra ${provider} trong terminal rồi thử lại.`,
        `The request failed. Check ${provider} in your terminal and try again.`,
        `リクエストに失敗しました。ターミナルで ${provider} を確認してから再試行してください。`,
      );
    case 'ANALYSIS_BUSY':
    case 'AI_QUEUE_FULL':
      return t(
        'DevAnalyst đang bận. Đợi một lát rồi thử lại.',
        'DevAnalyst is busy. Try again shortly.',
        'DevAnalyst は処理中です。少し待ってから再試行してください。',
      );
    case 'BRIDGE_DISCONNECTED':
      return uiLabel(locale, 'followupDisconnected');
  }
}

/** Selecting the same element again changes the inspection, but can keep the component snapshot. */
export const analysisOf = (report: TestReport) => report.snapshot + '@' + report.inspection;

/** Ask the bridge for a draft. Accept only an answer to exactly this review and request. */
export async function requestDraft(options: {
  request: ReturnType<typeof createComponentClient>['testTargets'];
  report: TestReport;
  review: Review;
  target: TestTarget;
  runner: 'vitest' | 'jest';
  intent: DraftRequest;
  signal: AbortSignal;
}): Promise<{ draft: TestDraft } | { error: string }> {
  const { request, report, review, target, runner, intent, signal } = options;
  let error = 'SOURCE_CHANGED';
  const response = await request(report.snapshot, report.inspection, target.id, {
    intent,
    signal,
    failed: (code) => {
      error = code;
    },
  });
  const draft = response?.draft;
  const answers =
    draft &&
    response.graph === review.revision &&
    (draft.runner ?? 'vitest') === runner &&
    draft.target === target.id &&
    (intent.action === 'generate'
      ? draft.stage === 'ready' && draft.grant === intent.grant
      : intent.local
        ? draft.stage === 'ready' && draft.destination === null
        : draft.stage === 'preview');
  return answers ? { draft } : { error };
}

/** What the approval page reports. It never contains code, values or process output. */
export interface ApprovalMessage {
  status: string;
  saved: boolean;
  /** The file already had every approved case. */
  duplicate: boolean;
  run: TestRunEvidence | undefined;
  /** Failed tests of the same file that are not approved cases. */
  others: number;
  /** Summary of the fault detection. */
  faults: string;
}

/** Show the approval page of the bridge. Only that page can write or run the test file. */
export function openApproval(options: {
  parent: HTMLElement;
  locale: DisplayLanguage;
  port: number;
  key: string;
  title: string;
  cases: NonNullable<Review['locked']>['cases'];
  /** False once the approved cases or the selection changed. */
  current: () => boolean;
  message: (message: ApprovalMessage) => void;
  closed: (failed: boolean) => void;
}): (() => void) | undefined {
  const { parent, locale, key, title, cases } = options;
  const { t } = words(locale);
  const origin = new URL('http://127.0.0.1:' + options.port).origin;
  const dialog = document.createElement('dialog');
  dialog.className = 'edit-dialog test-dialog';
  dialog.setAttribute('aria-label', title);
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = t('Đóng', 'Close', '閉じる');
  const frame = document.createElement('iframe');
  frame.name = 'devanalyst-' + crypto.randomUUID();
  frame.title = title;
  dialog.append(close, frame);
  parent.append(dialog);
  const form = document.createElement('form');
  form.method = 'post';
  form.action = origin + '/__devanalyst/test-review';
  form.target = frame.name;
  for (const [name, value] of Object.entries({ key, language: locale })) {
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = name;
    field.value = value;
    form.append(field);
  }
  let open = true;
  function dispose(failed = false) {
    if (!open) return;
    open = false;
    window.clearTimeout(timeout);
    window.removeEventListener('message', receive);
    dialog.close();
    dialog.remove();
    options.closed(failed);
  }
  function receive(event: MessageEvent<unknown>) {
    const data = event.data;
    if (
      event.origin !== origin ||
      event.source !== frame.contentWindow ||
      !options.current() ||
      !data ||
      typeof data !== 'object' ||
      !('type' in data) ||
      data.type !== 'devanalyst.test' ||
      !('status' in data) ||
      typeof data.status !== 'string' ||
      data.status.length > 640
    )
      return;
    window.clearTimeout(timeout);
    dialog.toggleAttribute('data-running', 'running' in data && data.running === true);
    const saved = 'saved' in data && data.saved === true;
    const duplicate = 'duplicate' in data && data.duplicate === true;
    options.message({
      status: data.status,
      saved,
      duplicate,
      run:
        (saved || duplicate) && 'run' in data && validRun(data.run, cases) ? data.run : undefined,
      others:
        'others' in data &&
        typeof data.others === 'number' &&
        Number.isSafeInteger(data.others) &&
        data.others > 0
          ? data.others
          : 0,
      faults:
        'faults' in data && typeof data.faults === 'string' && data.faults.length <= 200
          ? data.faults
          : '',
    });
  }
  // Every page of the bridge reports its state while it loads. A refused approval does not.
  frame.onload = () => {
    if (dialog.hasAttribute('data-running')) dispose(true);
  };
  const timeout = window.setTimeout(() => dispose(true), 10000);
  close.onclick = () => dispose();
  dialog.oncancel = () => dispose();
  window.addEventListener('message', receive);
  document.body.append(form);
  try {
    dialog.showModal();
    close.focus();
    form.submit();
  } catch {
    dispose(true);
  } finally {
    form.remove();
  }
  return open ? () => dispose() : undefined;
}

/** An action the user approved is in progress, so closing its page would end it. */
export const approvalRunning = (host: HTMLElement) => !!host.querySelector('dialog[data-running]');

export function approvalUnavailable(locale: DisplayLanguage) {
  return words(locale).t(
    'Không thể mở xác nhận. Kiểm tra kết nối hoặc tạo lại bản nháp.',
    'Review unavailable. Check the connection or regenerate the draft.',
    '接続を確認するか下書きを再生成してください。',
  );
}

/** A question about failed cases for the chat. The user reviews and sends it there. */
export function failureQuestion(
  locale: DisplayLanguage,
  name: string,
  rows: readonly { id: string; input: string; expected: string }[],
) {
  const intro = words(locale).t(
    'Phân tích các ca lỗi và đề xuất sửa mã. Giữ nguyên kỳ vọng. Nêu rõ nếu thiếu bằng chứng.',
    'Diagnose the failed cases and propose a source fix. Preserve expectations. Identify missing evidence.',
    '失敗の原因と修正案を示し、期待値は変更しないでください。根拠不足を明記してください。',
  );
  const details = rows
    .map(
      (r) =>
        r.id +
        ' ' +
        (r.expected.length < 200
          ? (r.input.length + r.expected.length < 320 ? r.input : '…') + ' → ' + r.expected
          : ''),
    )
    .join('\n');
  return (
    intro +
    '\n' +
    name +
    '\n' +
    (intro.length + name.length + details.length + 2 <= 500
      ? details
      : rows.map((r) => r.id).join(', '))
  );
}

/** The complete draft with one link per case and a copy button that also works without permission. */
export function draftCode(
  locale: DisplayLanguage,
  draft: ReadyDraft,
  label: string,
  /** Called after a case link scrolled the code, for example to undo an overlap. */
  revealed: (code: HTMLElement) => void,
  usable: () => boolean,
) {
  const { t } = words(locale);
  const code = document.createElement('pre');
  code.tabIndex = 0;
  code.setAttribute('aria-label', label);
  paintBlock(code, [{ code: draft.code, line: 1, verbatim: true }]);
  function select(first: Node, last: Node) {
    code.focus({ preventScroll: true });
    const range = document.createRange();
    range.setStartBefore(first);
    range.setEndAfter(last);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  code.onkeydown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      select(code, code);
    }
  };
  const links = document.createElement('div');
  links.className = 'test-lines';
  for (const { id, line } of draft.lines) {
    const row = code.children.item(line - 1);
    if (!(row instanceof HTMLElement)) continue;
    row.dataset['assertion'] = id;
    const link = document.createElement('button');
    link.type = 'button';
    link.textContent = id + ' · L' + line;
    link.onclick = () => {
      let last = row;
      while (
        !last.textContent?.trimEnd().endsWith(';') &&
        last.nextElementSibling instanceof HTMLElement
      )
        last = last.nextElementSibling;
      select(row, last);
      revealed(code);
      code.scrollTop += row.getBoundingClientRect().top - code.getBoundingClientRect().top - 28;
    };
    links.append(link);
  }
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = t('Sao chép mã', 'Copy code', 'コードをコピー');
  copy.onclick = () => {
    if (!usable() || !code.isConnected) return;
    void Promise.resolve()
      .then(() => navigator.clipboard.writeText(draft.code))
      .then(() => {
        copy.textContent = t('Đã sao chép', 'Copied', 'コピー済み');
      })
      .catch(() => {
        select(code, code);
        copy.textContent = t('Dùng Ctrl/Cmd+C', 'Use Ctrl/Cmd+C', 'Ctrl/Cmd+C でコピー');
      });
  };
  return { code, links, copy };
}
