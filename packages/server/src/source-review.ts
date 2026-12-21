import { reviewDiff, escapeHtml } from './review-diff.js';
import { reviewScript, style, comparisonStyle } from './review-ui.js';
import { randomInt, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { WorkspaceAccess } from '@devanalyst/analyzer';
import { DevAnalystError, codingSelectionSchema, inspectorQuestionSchema } from '@devanalyst/core';
import { commitEdit } from './source-edit.js';
import { reviewSessions, type Propose } from './review-session.js';

const labels = {
  vi: {
    inline: 'Nội tuyến',
    compare: 'So sánh với',
    useDraft: 'Dùng lại',
    requests: 'Lượt AI còn lại',
    timeLeft: 'Thời gian còn lại',
    compareNote: 'Chọn Mã gốc để chỉnh tiếp hoặc áp dụng.',
    split: 'Song song',
    original: 'Mã gốc',
    proposal: 'Đề xuất',
    layout: 'Bố cục diff',
    refine: 'Yêu cầu chỉnh sửa thêm',
    send: 'Gửi',
    stop: 'Dừng',
    working: 'Đang chỉnh sửa…',
    stopped: 'Đã dừng. Giữ bản trước.',
    retry: 'Chưa chỉnh được. Giữ bản trước. Hãy thử lại.',
    limit: 'Đã dùng 8 lượt. Chọn lại phần tử để tiếp tục chỉnh sửa.',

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
    quota:
      'Đã hết hạn mức. Yêu cầu sửa không tự chuyển. Hãy thử lại sau hoặc chọn nhà cung cấp khác trong ô sửa.',
    failed: 'Không thể tạo hoặc áp dụng thay đổi. Kiểm tra quyền AI và chọn lại đoạn mã mới nhất.',
    invalid: 'AI chưa tạo được thay đổi hợp lệ trong đoạn mã này. Hãy thử yêu cầu cụ thể hơn.',
    changed: 'Phiên đã hết hạn hoặc mã nguồn đã thay đổi. Chọn lại phần tử để tiếp tục.',
    note: 'Kiểm tra toàn bộ đoạn thay thế trước khi ghi file. Đề xuất hết hạn sau 5 phút.',
    undoNote: 'Có thể hoàn tác trong 5 phút nếu nội dung file vẫn khớp.',
  },
  en: {
    inline: 'Inline',
    compare: 'Compare with',
    useDraft: 'Use draft',
    requests: 'AI requests left',
    timeLeft: 'Time left',
    compareNote: 'Select Original to refine or apply.',
    split: 'Side by side',
    original: 'Original',
    proposal: 'Proposal',
    layout: 'Diff layout',
    refine: 'Request further changes',
    send: 'Send',
    stop: 'Stop',
    working: 'Refining…',
    stopped: 'Stopped. Previous draft kept.',
    retry: 'Could not refine. Previous draft kept. Try again.',
    limit: '8 requests used. Select the element again for more edits.',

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
    quota:
      'Quota exhausted. Edits never switch automatically. Retry later or choose another provider in the editor.',
    failed: 'Change unavailable. Check AI permissions and reselect the current source.',
    invalid: 'No valid replacement for this fragment. Try a more specific request.',
    changed: 'The session expired or the source changed. Select the element again.',
    note: 'Review the entire replacement before writing. This proposal expires in 5 minutes.',
    undoNote: 'Undo is available for 5 minutes while the file still matches.',
  },
  ja: {
    inline: 'インライン',
    compare: '比較元',
    useDraft: 'この案を使用',
    requests: 'AI 残り回数',
    timeLeft: '残り時間',
    compareNote: '編集または適用するには元のコードを選択してください。',
    split: '左右に表示',
    original: '元のコード',
    proposal: '変更案',
    layout: '差分の表示',
    refine: '追加の変更を依頼',
    send: '送信',
    stop: '停止',
    working: '変更中…',
    stopped: '停止しました。前の案を保持しています。',
    retry: '変更できません。前の案を保持しています。再試行してください。',
    limit: '8回の上限に達しました。さらに変更するには要素を選び直してください。',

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
    quota:
      '利用枠を使い切りました。編集時は自動切替を行いません。後で再試行するか、編集欄で別のプロバイダーを選んでください。',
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

/** Only the isolated bridge origin receives a one-use decision key. No WS action can write. */
export function createSourceReview(
  root: string,
  access: Promise<WorkspaceAccess>,
  propose: Propose,
) {
  const sessions = reviewSessions(access, propose);
  const shutdown = new AbortController();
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
    const proposal = review ? undefined : sessions.lookup(key);
    if (request.url === '/__devanalyst/refine') {
      response.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      const reply = (data: unknown) => {
        response.end(JSON.stringify(data));
      };
      if (!proposal?.scope || !origins.includes(proposal.origin)) return reply({ state: 'stale' });
      if (body.get('action') === 'watch' && body.size === 2 && !proposal.watching) {
        // One long-lived notification per iframe. Closing it revokes the entire proposal.
        proposal.watching = true;
        proposal.closed.addEventListener('abort', () => reply({ state: 'stale' }), { once: true });
        response.once('close', proposal.dispose);
        return;
      }
      const disconnected = new AbortController();
      response.once('close', () => disconnected.abort());
      return reply(await sessions.refine(key, body, disconnected.signal));
    }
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
      'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors ${origin}; form-action 'self'`,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
    });
    const script = (code: string) => `<script nonce="${nonce}">${code}</script>`;
    response.write(
      `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>DevAnalyst · ${t.title}</title><style nonce="${nonce}">${style}${comparisonStyle}:root{color-scheme:${scheme}}</style><body data-parent="${origin}">${script(reviewScript)}`,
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
        if (!coding.success || !instruction.success || sessions.full())
          return result('failed', t.failed);
        response.write(script("tell('preparing')"));
        const controller = new AbortController();
        response.once('close', () => controller.abort());
        const target = body.get('target') ?? '';
        const { edit, remaining } = await propose(
          key,
          target,
          instruction.data,
          AbortSignal.any([controller.signal, shutdown.signal]),
          coding.data,
          (phase) => {
            if (!controller.signal.aborted) response.write(script("tell('" + phase + "')"));
          },
        );
        if (controller.signal.aborted || edit.signal.aborted || sessions.full())
          return result('failed', t.changed);
        const { file, start, end } = edit.source;
        const location = `${escapeHtml(file)}:${start?.line}:${start?.column} – ${end?.line}:${end?.column}`;
        const diff = reviewDiff(edit.before, edit.after, start?.line ?? 1);
        const token = sessions.remember(edit, origin, {
          selection: key,
          target,
          coding: coding.data,
          remaining,
        });
        const expires = sessions.lookup(token)?.expires;
        return finish(
          'ready',
          `<main><header><h1>${t.title}</h1>
          <div class="modes" role="group" aria-label="${t.layout}"><button id="inline" aria-pressed="true">${t.inline}</button><button id="split" aria-pressed="false">${t.split}</button></div>
          <button class="icon" id="expand" aria-label="${t.expand}" title="${t.expand}" aria-pressed="false" data-expand="${t.expand}" data-restore="${t.restore}"></button>${close}</header>
          <div class="summary"><strong id="version">v1</strong> <small>${coding.data.provider} · ${escapeHtml(coding.data.model)} · ${coding.data.effort} · ${coding.data.context}</small><div id="history"><p>v1 · ${escapeHtml(instruction.data)}</p></div></div>
          <div class="versions" data-expires="${expires}">
            <label hidden>${t.compare} <select id="baseline"><option value="0">${t.original}</option></select></label>
            <button type="button" id="use-draft" hidden>${t.useDraft}</button>
            <span class="budget">${t.requests} <b id="requests">${remaining()}</b> · <span id="countdown" aria-label="${t.timeLeft}"></span></span>
          </div>
          <div class="file"><strong>${location}</strong><b class="added">+${diff.added}</b><b class="removed">−${diff.removed}</b></div>
          <div class="columns" hidden><span>${t.original}</span><span>${t.proposal}</span></div>
          <div class="diff" tabindex="0" role="region" aria-label="${t.title}">${diff.html}</div>
          <section class="refine" data-compare="${t.compareNote}" data-use="${t.useDraft}" data-remaining="${remaining()}" data-working="${t.working}" data-quota="${t.quota}" data-retry="${t.retry}" data-stopped="${t.stopped}" data-stale="${t.changed}" data-limit="${t.limit}">
          <div class="composer"><textarea rows="2" maxlength="500" autocomplete="off" spellcheck="false" aria-label="${t.refine}" placeholder="${t.refine}"></textarea>
          <button id="send" disabled>${t.send}</button><button id="stop" hidden>${t.stop}</button></div>
          <time hidden></time><div role="status"></div></section>
          <footer><span>${t.note}</span>${form(token, false)}</footer></main>`,
        );
      }
      if (!proposal || proposal.expires <= Date.now()) return result('failed', t.changed);
      const action = body.get('action');
      if ((proposal.turn || proposal.comparison) && action !== 'reject')
        return result('failed', t.failed);
      proposal.dispose();
      if (action === 'reject') return result('rejected', t.rejected);
      if (
        action !== (proposal.scope ? 'apply' : 'undo') ||
        request.headers['sec-fetch-user'] !== '?1'
      )
        return result('failed', t.failed);
      await commitEdit(root, await access, proposal.edit, !proposal.scope, shutdown.signal);
      if (!proposal.scope) return result('undone', t.undone);
      return result(
        'done',
        t.done,
        t.undoNote,
        form(sessions.remember(proposal.edit, origin, null), true),
      );
    } catch (error) {
      const code = error instanceof DevAnalystError ? error.code : null;
      return result(
        'failed',
        code === 'AI_QUOTA_EXHAUSTED'
          ? t.quota
          : code === 'SOURCE_CHANGED'
            ? t.changed
            : code === 'AI_INVALID_OUTPUT'
              ? t.invalid
              : t.failed,
        code ? escapeHtml(code) : '',
      );
    }
  }
  return {
    handle,
    stop() {
      shutdown.abort();
      sessions.stop();
    },
  };
}
