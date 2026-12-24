import { randomUUID, randomInt } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { escapeHtml, highlight } from './review-diff.js';
import { approvalScript } from './review-ui.js';
import type { ReadyDraft, Outcome } from './test-runner.js';
import type { VitestMerge } from '@devanalyst/analyzer';

export function renderTestReview(
  response: ServerResponse,
  options: {
    origin: string;
    language: string | null;
    draft: ReadyDraft;
    token: string;
    state:
      'absent' | 'saved' | 'conflict' | 'denied' | 'stale' | 'error' | 'busy' | VitestMerge['kind'];
    change: VitestMerge | undefined;
    result: Outcome | undefined;
    action: 'write' | 'merge' | 'run' | undefined;
  },
) {
  const { draft, origin, language, token, state, result, action } = options;
  const lang = language === 'vi' || language === 'ja' ? language : 'en';
  const runner = draft.runner === 'jest' ? 'Jest' : 'Vitest';
  const t = (vi: string, en: string, ja: string) =>
    (lang === 'vi' ? vi : lang === 'ja' ? ja : en).replaceAll('Vitest', runner);
  const change = options.change;
  const merge =
    change?.kind === 'merge' && (state === 'merge' || state === 'saved') ? change : undefined;
  const lines = merge?.lines ?? draft.lines;
  const list = change?.kind === 'conflicting' ? change.ids.join(', ') : '';
  const labels = {
    merge: t(
      'Xem phần thêm vào cuối file. Giữ nguyên mã hiện có.',
      'Review the addition below. Existing code stays intact.',
      '末尾への追加内容を確認してください。既存のコードは保持されます。',
    ),
    duplicate: t(
      'Các ca đã có trong file. Không cần ghép thêm.',
      'All cases already exist. No changes needed.',
      'すべてのケースが既存です。変更はありません。',
    ),
    conflicting:
      t(
        'Cùng đầu vào nhưng khác kỳ vọng. Hãy kiểm tra lại các ca ',
        'Same input with a different expectation. Review ',
        '同じ入力で期待値が異なります。確認してください ',
      ) + list,
    unsupported: t(
      'Chưa thể ghép an toàn. Kiểm tra cú pháp và import Vitest hoặc sao chép thủ công.',
      'Cannot safely merge. Check syntax and Vitest imports or copy manually.',
      '安全に統合できません。構文と Vitest インポートを確認してください。',
    ),
    absent:
      action === 'write'
        ? t(
            'Tạo file mới. Không ghi đè file có sẵn.',
            'Create a new file. Existing files are never overwritten.',
            '新規作成のみ。既存のファイルは上書きしません。',
          )
        : t(
            'Hãy lưu đúng bản nháp trước khi chạy.',
            'Save the exact draft before running.',
            '下書きを保存してから実行してください。',
          ),
    saved: merge
      ? t(
          'Đã ghép vào file test',
          'Merged into the existing test file',
          'テストファイルに追加しました',
        )
      : t(
          'Đã lưu đúng bản nháp',
          'Saved file matches the draft',
          '保存済みの内容は下書きと一致しています',
        ),
    denied: t(
      'Đường dẫn ngoài phạm vi được phép.',
      'Path outside allowed sources.',
      '許可されていないパスです。',
    ),
    conflict:
      !draft.runner && !draft.file.endsWith('.component.test.ts') && !draft.actions?.merge
        ? t(
            'File đã tồn tại. Bật source.mergeTests để duyệt phần ghép.',
            'File differs. Enable source.mergeTests to review a merge.',
            '既存のファイルへの追加には source.mergeTests を有効にしてください。',
          )
        : t(
            'File đã tồn tại với nội dung khác. Không ghi đè hoặc chạy.',
            'File differs. Write and run blocked.',
            '既存の内容が異なるため、上書きも実行もしません。',
          ),
    stale: t(
      'Nguồn đã thay đổi hoặc hết hạn. Hãy tạo lại bản nháp.',
      'Source changed or review expired. Generate a fresh draft.',
      'ソース変更または期限切れです。再生成してください。',
    ),
    error: t(
      'Không thể hoàn tất. Kiểm tra file và quyền truy cập.',
      'Action failed. Check the file and permissions.',
      'ファイルと権限を確認してください。',
    ),
    busy: t(
      'Đang xử lý yêu cầu khác. Mở lại sau.',
      'Another request is active. Reopen shortly.',
      '処理中です。後で開き直してください。',
    ),
    timeout: t(
      'Vitest quá hạn 30 giây.',
      'Vitest exceeded 30 seconds.',
      '30秒でタイムアウトしました。',
    ),
    missing: t(
      'Thiếu Vitest hoặc TypeScript trong dự án.',
      'Check the Vitest and TypeScript installations in this workspace.',
      'Vitest が見つかりません。',
    ),
  };
  const completed = typeof result === 'object' ? result : undefined;
  const old = completed?.existing;
  const cov = completed?.coverage;
  const metrics = cov
    ? ' · ' +
      t('Độ phủ', 'Coverage', 'カバレッジ') +
      ' · ' +
      t('Dòng', 'Lines', '行') +
      ' ' +
      cov.lines +
      ' · ' +
      t('Nhánh', 'Branches', '分岐') +
      ' ' +
      cov.branches +
      ' · ' +
      t('Hàm', 'Functions', '関数') +
      ' ' +
      cov.functions +
      ' · ' +
      t('Lệnh', 'Statements', '命令') +
      ' ' +
      cov.statements
    : completed
      ? ' · ' + t('Không có độ phủ', 'Coverage unavailable', 'カバレッジなし')
      : '';
  const totals = old
    ? ' · ' +
      t('Ca cũ', 'Existing', '既存') +
      ' ' +
      old.passed +
      ' PASS · ' +
      old.failed +
      ' FAIL · ' +
      old.skipped +
      ' SKIP'
    : '';
  const summary = completed
    ? (merge ? t('Ca mới ', 'New ', '新規 ') : '') +
      (lines.length - completed.failed.length) +
      '/' +
      lines.length +
      ' ' +
      t('ca đạt', 'passed', '成功') +
      ' · ' +
      completed.duration +
      ' ms' +
      totals +
      metrics
    : result === 'error'
      ? t(
          'Vitest không trả đủ kết quả. Kiểm tra import và chạy lại trong terminal.',
          'Incomplete Vitest results. Check imports and retry in a terminal.',
          'Vitest の結果が不完全です。インポートを確認してください。',
        )
      : typeof result === 'string'
        ? labels[result]
        : '';
  const report = completed
    ? lines
        .map(
          ({ id, line }) =>
            `<b class="${completed.failed.includes(id) ? 'bad' : 'ok'}">${id} · L${line} ${completed.failed.includes(id) ? 'FAIL' : 'PASS'}</b>`,
        )
        .join(' ')
    : '';
  const nonce = randomUUID();
  response.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors ${origin}; form-action 'self'`,
    'X-Content-Type-Options': 'nosniff',
  });
  const message =
    (summary || labels[state]) +
    (completed?.failed.length ? ' · FAIL ' + completed.failed.join(', ') : '');
  response.end(`<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
  <title>DevAnalyst · ${runner}</title>
  <style nonce="${nonce}">
  :root{color-scheme:light dark;font:14px/1.5 system-ui;--accent:light-dark(#006c67,#63dfcc);--line:light-dark(#dfe3ea,#353b47);background:light-dark(#fff,#181b22);color:light-dark(#232d3d,#e3e7ef)}
  body{margin:0;padding:16px;display:flex;flex-direction:column;gap:12px;box-sizing:border-box;height:100dvh;overflow-wrap:anywhere}
  strong{color:var(--accent)}h2,p{margin:0}h2{font-size:16px}
  pre{flex:1;min-height:100px;margin:0;overflow:auto;padding:12px;background:light-dark(#f6f8fa,#0f1726);border:1px solid var(--line);border-radius:8px;font:13px/1.65 ui-monospace,monospace;tab-size:2;white-space:pre-wrap}
  .tok-string{color:light-dark(#14613f,#99dfad)}.tok-number,.tok-constant{color:light-dark(#8b4d00,#ffbf70)}
  .tok-function,.tok-type{color:light-dark(#6841b3,#c8adff)}.tok-keyword,.tok-operator{color:light-dark(#a40e26,#ff9492)}
  .tok-property,.tok-variable,.tok-string:has(+ .tok-operator){color:light-dark(#1556a4,#89c3ff)}
  [role=status]{background:color-mix(in srgb,var(--accent) 8%,transparent);padding:10px 12px;border-radius:8px}
  button{background:var(--accent);color:light-dark(white,#181b22);font:inherit;font-weight:600;padding:9px 18px;border:0;border-radius:8px;cursor:pointer}
  button:disabled{opacity:.65;cursor:default}form{text-align:right}#guard{margin-right:10px}#guard input{width:5em}b{display:inline-block;border:1px solid;padding:2px 6px;border-radius:5px;margin-top:4px;font:600 12px monospace}
  .ok{color:light-dark(#136135,#77e8ba)}.bad{color:light-dark(#ae241c,#ffa99d)}
  </style><body><h2><strong>${runner}</strong> · ${escapeHtml(draft.file)}</h2>
  <div role="status">${labels[state]}${summary ? '<br><strong>' + summary + '</strong><br>' + report : ''}</div>
  ${merge ? `<p><strong>+ ${lines.length} ${t('ca mới', 'new cases', '件追加')}</strong> · ${t('Bỏ qua ca trùng', 'Duplicates skipped', '重複を除外')} ${merge.skipped.join(', ') || '0'}</p>` : ''}
  ${merge?.related?.length ? `<p>${t('Giữ lại vì cùng đầu vào nhưng chưa xác nhận trùng', 'Kept for review because only the inputs match', '入力のみ一致したため確認用に保持')} <strong>${escapeHtml(merge.related.join(', '))}</strong></p>` : ''}
  <pre tabindex="0">${highlight(merge?.addition ?? draft.code)}</pre>
  ${merge && action === 'run' ? '<p><strong>' + t('Vitest sẽ chạy cả ca cũ và ca mới trong file này.', 'Vitest will run both existing and new tests in this file.', 'このファイルの既存および新規テストを実行します。') + '</strong></p>' : ''}
  ${action === 'run' ? '<p>' + t('Chỉ chạy file trên, tối đa 30 giây. Mã dự án có quyền của bạn trên máy. Chỉ chạy nếu tin cậy dự án.', 'Only this file, up to 30 seconds. Project code runs with your local privileges. Run only in trusted workspaces.', 'このファイルのみ最大30秒実行します。ユーザー権限で動作するため、信頼できるプロジェクトでのみ実行してください。') + '</p>' : ''}
  ${
    action
      ? `<form method="post" action="/__devanalyst/test-decision">
  <input type="hidden" name="key" value="${token}"><input type="hidden" name="language" value="${lang}">
  <label hidden id="guard">${t('Nhập mã để xác nhận', 'Enter code to confirm', '確認コードを入力')} <b>${randomInt(1000, 10000)}</b> <input inputmode="numeric" maxlength="4" autocomplete="off"></label>
  <button disabled>${action === 'merge' ? t('Ghép vào file hiện có', 'Merge into existing file', '既存ファイルに追加') : action === 'write' ? t('Ghi file mới', 'Write new file', '新規保存') : t('Chạy Vitest', 'Run Vitest', 'Vitest を実行')}</button></form>`
      : ''
  }
  <script nonce="${nonce}">
  parent.postMessage({type:'devanalyst.test',saved:${state === 'saved'},failed:${JSON.stringify(completed?.failed ?? [])},status:${JSON.stringify(message)}},${JSON.stringify(origin)});
  ${approvalScript}
  const form=document.querySelector('form');
  if(form) guardApproval(form,form.querySelector('button'),null,()=>{const b=form.querySelector('button');b.disabled=true;b.textContent='${action === 'run' ? t('Đang chạy Vitest…', 'Running Vitest…', '実行中…') : t('Đang ghi…', 'Saving…', '保存中…')}';});
  </script></body></html>`);
}
