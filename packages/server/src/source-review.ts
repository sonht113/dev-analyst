import { reviewDiff, escapeHtml } from './review-diff.js';
import { reviewScript, style } from './review-ui.js';
import { randomInt, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { WorkspaceAccess } from '@sonht113/analyzer';
import {
  DevAnalystError,
  codingSelectionSchema,
  type CodingSelection,
  inspectorQuestionSchema,
} from '@sonht113/core';
import { commitEdit, type SourceEdit } from './source-edit.js';

const labels = {
  vi: {
    title: 'Duyệt thay đổi',
    close: 'Đóng',
    expand: 'Toàn màn hình',
    restore: 'Thu nhỏ',
    guard: 'Nhập mã',
    apply: 'Áp dụng',
    reject: 'Từ chối',
    undo: 'Hoàn tác',
    done: 'Đã cập nhật file',
    undone: 'Đã hoàn tác',
    rejected: 'Đã bỏ đề xuất',
    failed: 'Không thể tạo hoặc áp dụng thay đổi. Kiểm tra quyền AI và chọn lại đoạn mã mới nhất.',
    invalid: 'AI chưa tạo được thay đổi hợp lệ trong đoạn mã này. Hãy thử yêu cầu cụ thể hơn.',
    changed: 'Phiên đã hết hạn hoặc mã nguồn đã thay đổi. Chọn lại phần tử để tiếp tục.',
    note: 'Kiểm tra toàn bộ đoạn thay thế trước khi ghi file. Đề xuất hết hạn sau 5 phút.',
    undoNote: 'Có thể hoàn tác trong 5 phút nếu nội dung file vẫn khớp.',
  },
  en: {
    title: 'Review change',
    close: 'Close',
    expand: 'Full screen',
    restore: 'Restore',
    guard: 'Enter code',
    apply: 'Apply',
    reject: 'Reject',
    undo: 'Undo',
    done: 'File updated',
    undone: 'Change undone',
    rejected: 'Proposal discarded',
    failed: 'Change unavailable. Check AI permissions and reselect the current source.',
    invalid: 'No valid replacement for this fragment. Try a more specific request.',
    changed: 'The session expired or the source changed. Select the element again.',
    note: 'Review the entire replacement before writing. This proposal expires in 5 minutes.',
    undoNote: 'Undo is available for 5 minutes while the file still matches.',
  },
  ja: {
    title: '変更を確認',
    close: '閉じる',
    expand: '全画面',
    restore: '元のサイズ',
    guard: 'コードを入力',
    apply: '適用',
    reject: '却下',
    undo: '元に戻す',
    done: 'ファイルを更新しました',
    undone: '変更を元に戻しました',
    rejected: '変更案を破棄しました',
    failed: '変更できません。AI の権限を確認し、最新のソースを選択してください。',
    invalid: '有効な変更案がありません。指示を具体的にしてください。',
    changed: '期限切れかソースが変更されました。要素を選び直してください。',
    note: '書き込む前に置換範囲全体を確認してください。変更案は5分間有効です。',
    undoNote: 'ファイル内容が同じ場合は5分以内に元に戻せます。',
  },
};
async function fields(request: IncomingMessage) {
  const length = Number(request.headers['content-length']);
  if (
    !Number.isInteger(length) ||
    length <= 0 ||
    length > 8192 ||
    request.headers['content-type'] !== 'application/x-www-form-urlencoded'
  )
    return null;
  let text = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    if (typeof chunk !== 'string' || text.length + chunk.length > 8192) return null;
    text += chunk;
  }
  return new URLSearchParams(text);
}

type Propose = (
  key: string,
  target: string,
  instruction: string,
  signal: AbortSignal,
  coding: CodingSelection,
  progress: (phase: 'thinking' | 'validating') => void,
) => Promise<SourceEdit>;

/** Only the isolated bridge origin receives a one-use decision key. No WS action can write. */
export function createSourceReview(
  root: string,
  access: Promise<WorkspaceAccess>,
  propose: Propose,
) {
  const pending = new Map<
    string,
    { edit: SourceEdit; origin: string; undo: boolean; expires: number; dispose: () => void }
  >();
  const shutdown = new AbortController();
  const lifetime = 5 * 60 * 1000;
  function remember(edit: SourceEdit, undo: boolean, origin: string) {
    const key = randomUUID();
    function dispose() {
      pending.delete(key);
      clearTimeout(timer);
      edit.signal.removeEventListener('abort', dispose);
    }
    const timer = setTimeout(dispose, lifetime);
    timer.unref();
    if (!undo) edit.signal.addEventListener('abort', dispose, { once: true });
    pending.set(key, { edit, origin, undo, expires: Date.now() + lifetime, dispose });
    return key;
  }
  async function handle(
    request: IncomingMessage,
    response: ServerResponse,
    review: boolean,
    origins: readonly string[],
  ) {
    const body = await fields(request);
    if (!body || shutdown.signal.aborted) {
      response.writeHead(400).end();
      return;
    }
    const language = body.get('language');
    const lang = language === 'vi' || language === 'ja' ? language : 'en';
    const t = labels[lang];
    const key = body.get('key') ?? '';
    const proposal = review ? undefined : pending.get(key);
    const origin = review ? request.headers.origin : (proposal?.origin ?? body.get('parent'));
    if (!origin || !origins.includes(origin)) {
      response.writeHead(403).end();
      return;
    }
    const theme = body.get('theme');
    const scheme = theme === 'dark' || theme === 'light' ? theme : 'light dark';
    const nonce = randomUUID();
    response.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors ${origin}; form-action 'self'`,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
    });
    const script = (code: string) => `<script nonce="${nonce}">${code}</script>`;
    response.write(
      `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>DevAnalyst · ${t.title}</title><style nonce="${nonce}">${style}:root{color-scheme:${scheme}}</style><body data-parent="${origin}">${script(reviewScript)}`,
    );
    const close = `<button class="icon" id="close" type="button" aria-label="${t.close}" title="${t.close}">×</button>`;
    const finish = (state: 'ready' | 'done' | 'undone' | 'rejected' | 'failed', content: string) =>
      response.end(`${content}${script("ready('" + state + "')")}</body></html>`);
    const result = (
      state: 'done' | 'undone' | 'rejected' | 'failed',
      title: string,
      extra = '',
      action = '',
    ) =>
      finish(
        state,
        `<div class="result ${state === 'failed' ? 'error' : ''}" role="status"><div><h1>${title}</h1><small>${extra}</small></div>${action}${close}</div>`,
      );
    const form = (
      token: string,
      undo: boolean,
    ) => `<form method="post" action="/__devanalyst/decision">
      <input type="hidden" name="key" value="${token}"><input type="hidden" name="language" value="${lang}">
      <input type="hidden" name="parent" value="${origin}"><input type="hidden" name="theme" value="${scheme}">
      <label hidden id="guard">${t.guard} <b>${randomInt(1000, 10000)}</b> <input inputmode="numeric" maxlength="4" autocomplete="off"></label>
      ${undo ? '' : `<button name="action" value="reject">${t.reject}</button>`}
      <button disabled class="primary" name="action" value="${undo ? 'undo' : 'apply'}">${undo ? t.undo : t.apply}</button></form>`;
    try {
      if (review) {
        const instruction = inspectorQuestionSchema.safeParse(
          body.get('instruction')?.replaceAll('\r\n', '\n'),
        );
        const coding = codingSelectionSchema.safeParse({
          provider: body.get('provider'),
          model: body.get('model'),
          effort: body.get('effort'),
          context: body.get('context'),
          include: body.get('include')?.split(',').filter(Boolean).map(Number) ?? [],
        });
        if (!coding.success || !instruction.success || pending.size >= 32)
          return result('failed', t.failed);
        response.write(script("tell('preparing')"));
        const controller = new AbortController();
        response.once('close', () => controller.abort());
        const edit = await propose(
          key,
          body.get('target') ?? '',
          instruction.data,
          AbortSignal.any([controller.signal, shutdown.signal]),
          coding.data,
          (phase) => {
            if (!controller.signal.aborted) response.write(script("tell('" + phase + "')"));
          },
        );
        if (controller.signal.aborted || edit.signal.aborted || pending.size >= 32)
          return result('failed', t.changed);
        const { file, start, end } = edit.source;
        const location = `${escapeHtml(file)}:${start?.line}:${start?.column} – ${end?.line}:${end?.column}`;
        const diff = reviewDiff(edit.before, edit.after, start?.line ?? 1);
        return finish(
          'ready',
          `<main><header><h1>${t.title}</h1>
          <button class="icon" id="expand" aria-label="${t.expand}" title="${t.expand}" aria-pressed="false" data-expand="${t.expand}" data-restore="${t.restore}"></button>${close}</header>
          <div class="summary"><small>${coding.data.provider} · ${escapeHtml(coding.data.model)} · ${coding.data.effort} · ${coding.data.context}</small><p>${escapeHtml(instruction.data)}</p></div>
          <div class="file"><strong>${location}</strong><b class="added">+${diff.added}</b><b class="removed">−${diff.removed}</b></div>
          <div class="diff" tabindex="0" role="region" aria-label="${t.title}">${diff.html}</div>
          <footer><span>${t.note}</span>${form(remember(edit, false, origin), false)}</footer></main>`,
        );
      }
      if (!proposal || proposal.expires <= Date.now()) return result('failed', t.changed);
      proposal.dispose();
      const action = body.get('action');
      if (action === 'reject') return result('rejected', t.rejected);
      if (
        action !== (proposal.undo ? 'undo' : 'apply') ||
        request.headers['sec-fetch-user'] !== '?1'
      )
        return result('failed', t.failed);
      await commitEdit(root, await access, proposal.edit, proposal.undo, shutdown.signal);
      if (proposal.undo) return result('undone', t.undone);
      return result('done', t.done, t.undoNote, form(remember(proposal.edit, true, origin), true));
    } catch (error) {
      const code = error instanceof DevAnalystError ? error.code : null;
      return result(
        'failed',
        code === 'SOURCE_CHANGED' ? t.changed : code === 'AI_INVALID_OUTPUT' ? t.invalid : t.failed,
        code ? escapeHtml(code) : '',
      );
    }
  }
  return {
    handle,
    stop() {
      shutdown.abort();
      for (const proposal of pending.values()) proposal.dispose();
    },
  };
}
