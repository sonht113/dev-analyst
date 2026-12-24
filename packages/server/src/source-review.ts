import { escapeHtml } from './review-diff.js';
import { reviewScript, style, comparisonStyle } from './review-ui.js';
import { randomInt, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { WorkspaceAccess } from '@devanalyst/analyzer';
import {
  DevAnalystError,
  codingSelectionSchema,
  inspectorQuestionSchema,
  type EditSelection,
} from '@devanalyst/core';
import { commitEdit, EditLimitError, PartialEditError } from './source-edit.js';
import { editClock, reviewSessions, type Propose } from './review-session.js';

const labels = {
  vi: {
    shared: 'Mã dùng chung có thể ảnh hưởng nhiều nơi.',
    caller: 'Nơi gọi JSX suy ra có thể hiển thị nhiều lần.',
    literal: 'Sửa cục bộ · Không gọi AI',
    inline: 'Nội tuyến',
    compare: 'So sánh với',
    useDraft: 'Dùng lại',
    requests: 'Lượt AI còn lại',
    local: 'Lượt cục bộ còn lại',
    localLimit: 'Đã hết lượt cục bộ. Chọn lại phần tử.',
    budget: 'Vượt giới hạn đầu vào. Rút ngắn yêu cầu, bớt tham khảo hoặc chọn vùng nhỏ hơn.',
    providerBudget: 'Vượt giới hạn của lượt AI. Hãy chọn vùng nhỏ hơn.',
    bytes: 'Byte yêu cầu',
    time: 'Lần tạo gần nhất (ms)',
    queued: 'Hàng đợi',
    context: 'Ngữ cảnh',
    startup: 'Khởi động CLI',
    provider: 'Nhà cung cấp',
    validating: 'Kiểm tra',
    retryWait: 'Chờ thử lại',
    diff: 'Dựng diff',
    display: 'Hiển thị',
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
    shared: 'Shared code may affect other instances.',
    caller: 'One inferred JSX call may render multiple times.',
    literal: 'Local edit · No AI request',
    inline: 'Inline',
    compare: 'Compare with',
    useDraft: 'Use draft',
    requests: 'AI requests left',
    local: 'Local attempts left',
    localLimit: 'Local attempt limit reached. Select the element again.',
    budget:
      'Input budget exceeded. Shorten the instruction, remove references or select a smaller target.',
    providerBudget: 'AI request budget exceeded. Try a smaller target.',
    bytes: 'Instruction bytes',
    time: 'Last proposal (ms)',
    queued: 'Queue',
    context: 'Context',
    startup: 'CLI startup',
    provider: 'Provider',
    validating: 'Validation',
    retryWait: 'Retry wait',
    diff: 'Diff',
    display: 'Display',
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
    shared: '共有コードは他の箇所にも影響する可能性があります。',
    caller: '推定した JSX 呼び出しは複数回描画される場合があります。',
    literal: 'ローカル編集 · AI への送信なし',
    inline: 'インライン',
    compare: '比較元',
    useDraft: 'この案を使用',
    requests: 'AI 残り回数',
    local: 'ローカル残り回数',
    localLimit: 'ローカル上限です。要素を選び直してください。',
    budget: '入力上限を超えました。指示、参照または対象を短くしてください。',
    providerBudget: 'AI の上限を超えました。対象を小さくしてください。',
    bytes: '指示のバイト数',
    time: '最新の提案 (ms)',
    queued: '待機',
    context: 'コンテキスト',
    startup: 'CLI 起動',
    provider: '応答待ち',
    validating: '確認',
    retryWait: '再試行待ち',
    diff: '差分生成',
    display: '表示',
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
export async function fields(request: IncomingMessage) {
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
      const stream =
        body.get('action') === 'refine' && request.headers.accept === 'application/x-ndjson';
      response.writeHead(200, {
        'Content-Type': stream ? 'application/x-ndjson' : 'application/json',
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
      return reply(
        await sessions.refine(key, body, disconnected.signal, (stage) => {
          if (stream && !disconnected.signal.aborted)
            response.write(JSON.stringify({ stage }) + '\n');
        }),
      );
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
        const method = body.get('method');
        if (
          body.getAll('method').length > 1 ||
          body.getAll('additional').length > 1 ||
          (body.has('additional') && method !== 'attribute')
        )
          return result('failed', t.failed);
        const instruction = inspectorQuestionSchema.safeParse(
          body.get('instruction')?.replaceAll('\r\n', '\n'),
        );
        const coding =
          method === 'local' &&
          body.get('context') === 'selection' &&
          !body.get('include') &&
          !body.has('provider') &&
          !body.has('model') &&
          !body.has('effort')
            ? {
                success: true as const,
                data: {
                  method: 'local',
                  context: 'selection',
                  include: [],
                } satisfies EditSelection,
              }
            : codingSelectionSchema.safeParse({
                ...(method !== null ? { method } : {}),
                ...(body.has('additional')
                  ? { additional: body.get('additional')?.split(',') }
                  : {}),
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
        const clock = editClock((phase) => {
          if (!controller.signal.aborted) response.write(script("tell('" + phase + "')"));
        });
        const local = coding.data.method === 'local';
        const value = local ? (body.get('instruction') ?? '') : instruction.data;
        const description =
          coding.data.method === 'local'
            ? t.literal
            : [
                coding.data.method === 'attribute' ? 'Structured Edit' : '',
                coding.data.provider,
                escapeHtml(coding.data.model),
                coding.data.effort,
                coding.data.context,
              ]
                .filter(Boolean)
                .join(' · ');
        const { edit, remaining, localRemaining } = await propose(
          key,
          target,
          value,
          AbortSignal.any([controller.signal, shutdown.signal]),
          coding.data,
          clock.stage,
        );
        if (controller.signal.aborted || edit.signal.aborted || sessions.full())
          return result('failed', t.changed);
        const { file, start, end } = edit.source;
        const location = edit.peer
          ? escapeHtml(file) + ' + ' + escapeHtml(edit.peer.source.file)
          : edit.parts
            ? escapeHtml(file) + ' · ' + edit.parts.map((p) => p.line + ':' + p.column).join(' · ')
            : `${escapeHtml(file)}:${start?.line}:${start?.column} – ${end?.line}:${end?.column}`;
        const { diff, timings } = clock.render(edit);
        const token = sessions.remember(edit, origin, {
          selection: key,
          target,
          coding: coding.data,
          remaining,
          ...(localRemaining ? { localRemaining } : {}),
        });
        const expires = sessions.lookup(token)?.expires;
        return finish(
          'ready',
          `${script('const displayStart=performance.now()')}<main><header><h1>${t.title}</h1>
          <div class="modes" role="group" aria-label="${t.layout}"><button id="inline" aria-pressed="true">${t.inline}</button><button id="split" aria-pressed="false">${t.split}</button></div>
          <button class="icon" id="expand" aria-label="${t.expand}" title="${t.expand}" aria-pressed="false" data-expand="${t.expand}" data-restore="${t.restore}"></button>${close}</header>
          <div class="summary"><strong id="version">v1</strong> <small>${description}${edit.impact ? ' · ' + t[edit.impact] : ''}</small><div id="history"><p>v1 · ${escapeHtml(value)}</p></div></div>
          <div class="versions" data-expires="${expires}">
            <label hidden>${t.compare} <select id="baseline"><option value="0">${t.original}</option></select></label>
            <button type="button" id="use-draft" hidden>${t.useDraft}</button>
            <details id="timings" data-times="${JSON.stringify(timings).replaceAll('"', '&quot;')}"><summary>${t.time}</summary><div>${(['queued', 'context', 'startup', 'provider', 'validating', 'retry', 'diff', 'display'] as const).map((stage) => `<span>${stage === 'retry' ? t.retryWait : t[stage]} <b data-stage="${stage}"></b></span>`).join('')}</div></details>
            <span class="budget">${t.local} <b id="local-left">${localRemaining?.() ?? 0}</b> <span ${local ? 'hidden' : ''}>· ${t.requests} <b id="requests">${remaining()}</b></span> · <span id="countdown" aria-label="${t.timeLeft}"></span></span>
          </div>
          <div class="file"><strong>${location}</strong><b class="added">+${diff.added}</b><b class="removed">−${diff.removed}</b></div>
          <details id="checks" data-lang="${lang}" data-report="${escapeHtml(JSON.stringify(edit.report ?? null)).replaceAll('"', '&quot;')}"><summary></summary><div></div></details>
          <div class="columns" hidden><span>${t.original}</span><span>${t.proposal}</span></div>
          <div class="diff" tabindex="0" role="region" aria-label="${t.title}">${diff.html}</div>
          <section class="refine" ${coding.data.method ? 'hidden' : ''} data-budget="${t.budget}" data-provider-budget="${t.providerBudget}" data-local-limit="${t.localLimit}" data-bytes="${edit.instructionBytes}" data-compare="${t.compareNote}" data-use="${t.useDraft}" data-remaining="${remaining()}" data-working="${t.working}" data-quota="${t.quota}" data-retry="${t.retry}" data-stopped="${t.stopped}" data-stale="${t.changed}" data-limit="${t.limit}">
          <div class="composer"><textarea rows="2" maxlength="500" autocomplete="off" spellcheck="false" aria-label="${t.refine}" placeholder="${t.refine}"></textarea>
          <button id="send" disabled>${t.send}</button><button id="stop" hidden>${t.stop}</button></div>
          <time hidden></time><small>${t.bytes} <span id="input-budget"></span></small><div role="status"></div></section>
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
      if (error instanceof PartialEditError)
        return result(
          'failed',
          lang === 'vi'
            ? 'Chỉ một file đã thay đổi. Kiểm tra cả hai file trước khi tiếp tục.'
            : lang === 'ja'
              ? '一部のみ変更されました。両方のファイルを確認してください。'
              : 'Partial change. Check both files before continuing.',
        );
      if (error instanceof EditLimitError)
        return result('failed', error.limit === 'local' ? t.localLimit : t.limit);
      const code = error instanceof DevAnalystError ? error.code : null;
      return result(
        'failed',
        code === 'AI_BUDGET_EXCEEDED'
          ? t.providerBudget
          : code === 'AI_QUOTA_EXHAUSTED'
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
