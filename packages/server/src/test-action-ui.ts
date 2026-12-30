import { randomUUID, randomInt } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { escapeHtml, highlight } from './review-diff.js';
import { approvalScript } from './review-ui.js';
import { runSeconds, type MutationReport, type Outcome, type ReadyDraft } from './test-runner.js';
import type { VitestMerge } from '@devanalyst/analyzer';
import type { TestRunEvidence } from '@devanalyst/core';

export function renderTestReview(
  response: ServerResponse,
  options: {
    origin: string;
    language: string | null;
    draft: ReadyDraft;
    state:
      'absent' | 'saved' | 'conflict' | 'denied' | 'stale' | 'error' | 'busy' | VitestMerge['kind'];
    change: VitestMerge | undefined;
    /** Contents of a file that already has every approved case. */
    existing: string | undefined;
    result: Outcome | undefined;
    mutation: MutationReport | undefined;
    decisions: { key: string; action: 'write' | 'merge' | 'run' | 'mutate' }[];
    /** Saving the file also runs it, so one approval covers both. */
    execute: boolean;
  },
) {
  const { draft, origin, language, state, result, mutation, decisions } = options;
  const action = decisions[0]?.action;
  const lang = language === 'vi' || language === 'ja' ? language : 'en';
  const runner = draft.runner === 'jest' ? 'Jest' : 'Vitest';
  const t = (vi: string, en: string, ja: string) =>
    (lang === 'vi' ? vi : lang === 'ja' ? ja : en).replaceAll('Vitest', runner);
  const change = options.change;
  const merge =
    change?.kind === 'merge' && (state === 'merge' || state === 'saved') ? change : undefined;
  const covered = change?.kind === 'duplicate' && state === 'duplicate' ? change.tests : undefined;
  const located = merge ? [...merge.lines, ...merge.tests] : covered;
  const lines = draft.lines.map(
    ({ id, line }) => located?.find((item) => item.id === id) ?? { id, line },
  );
  const runs = options.execute && !!action;
  const seconds = runSeconds(draft);
  const list = change?.kind === 'conflicting' ? change.ids.join(', ') : '';
  const labels = {
    merge: t(
      'Chỉ đổi phần dưới đây. Phần còn lại của file giữ nguyên.',
      'Only the part below changes. The rest of the file stays as it is.',
      '以下の部分のみ変更します。ファイルの他の部分は変わりません。',
    ),
    duplicate: t(
      'File đã có đủ các ca này. Không ghi thêm gì.',
      'The file already has these cases. Nothing will be written.',
      'ファイルにはこれらのケースがすでにあります。書き込みは行いません。',
    ),
    conflicting:
      t(
        'File có test tự viết với cùng đầu vào nhưng khác kết quả. Hãy sửa trong file hoặc sửa ca ',
        'A test written by hand has the same input and another result. Change that file, or case ',
        '手書きのテストが同じ入力で別の結果を期待しています。ファイルまたはケースを修正してください ',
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
      ? t('Đã cập nhật file test', 'Test file updated', 'テストファイルを更新しました')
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
            'File đã tồn tại. Bật source.mergeTests để cập nhật file này.',
            'File differs. Enable source.mergeTests to update it.',
            '既存のファイルを更新するには source.mergeTests を有効にしてください。',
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
      'Vitest quá hạn ' + seconds + ' giây.',
      'Vitest exceeded ' + seconds + ' seconds.',
      seconds + '秒でタイムアウトしました。',
    ),
    missing: t(
      'Thiếu Vitest hoặc TypeScript trong dự án.',
      'Check the Vitest and TypeScript installations in this workspace.',
      'Vitest が見つかりません。',
    ),
  };
  const completed = typeof result === 'object' ? result : undefined;
  const unmatched = completed?.unmatched ?? [];
  const run: TestRunEvidence | null = completed?.observedAt
    ? {
        passed: lines
          .map((line) => line.id)
          .filter((id) => !completed.failed.includes(id) && !unmatched.includes(id)),
        failed: completed.failed,
        skipped: unmatched,
        branches: completed.branches ?? 'unavailable',
        observedAt: completed.observedAt,
      }
    : null;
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
  const totals =
    old && old.passed + old.failed + old.skipped
      ? ' · ' +
        t('Test khác trong file', 'Other tests in the file', 'ファイル内の他のテスト') +
        ' ' +
        old.passed +
        ' PASS · ' +
        old.failed +
        ' FAIL · ' +
        old.skipped +
        ' SKIP'
      : '';
  const summary = completed
    ? lines.length -
      completed.failed.length -
      unmatched.length +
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
        .map(({ id, line }) =>
          unmatched.includes(id)
            ? `<b>${id} · L${line} —</b>`
            : `<b class="${completed.failed.includes(id) ? 'bad' : 'ok'}">${id} · L${line} ${completed.failed.includes(id) ? 'FAIL' : 'PASS'}</b>`,
        )
        .join(' ')
    : '';
  const outcomes = {
    caught: t('Bắt được', 'Caught', '検出'),
    missed: t('Lọt', 'Missed', '見逃し'),
    timeout: t('Quá hạn', 'Timed out', '時間切れ'),
    failed: t('Không chạy được', 'Could not run', '実行不可'),
    skipped: t('Chưa chạy', 'Not run', '未実行'),
  };
  const count = (outcome: keyof typeof outcomes) =>
    mutation?.results.filter((item) => item.outcome === outcome).length ?? 0;
  const mutationSummary = !mutation
    ? ''
    : mutation.results.length
      ? t('Lỗi giả lập', 'Injected faults', '模擬的な欠陥') +
        ' ' +
        mutation.results.length +
        ' · ' +
        (['caught', 'missed', 'timeout', 'failed', 'skipped'] as const)
          .filter((key) => key === 'caught' || key === 'missed' || count(key))
          .map((key) => outcomes[key] + ' ' + count(key))
          .join(' · ') +
        (mutation.omitted
          ? ' · ' + t('Vượt giới hạn', 'Over the limit', '上限超過') + ' ' + mutation.omitted
          : '') +
        ' · ' +
        mutation.duration +
        ' ms'
      : t(
          'Không có biểu thức phù hợp để giả lập lỗi.',
          'No supported expression to change.',
          '変更できる式がありません。',
        );
  const mutationList = mutation?.results.length
    ? `<ul>${mutation.results
        .map(
          (item) =>
            `<li><b class="${item.outcome === 'caught' ? 'ok' : 'bad'}">${item.id} · L${item.line} ${outcomes[item.outcome]}${item.by.length ? ' ' + item.by.join(', ') : ''}</b> <code>${escapeHtml(item.before)}</code> → <code>${escapeHtml(item.after)}</code></li>`,
        )
        .join('')}</ul>${
        count('missed')
          ? '<p>' +
            t(
              'Lỗi bị lọt cần thêm ca để phân biệt. Một số thay đổi có thể không làm đổi kết quả của hàm.',
              'Add a case that distinguishes each missed fault. Some changes may not alter the result.',
              '見逃した欠陥を区別するケースを追加してください。結果が変わらない変更もあります。',
            ) +
            '</p>'
          : ''
      }`
    : '';
  const buttons = {
    merge: merge?.updates.length
      ? runs
        ? t('Cập nhật file và chạy', 'Update file and run', 'ファイルを更新して実行')
        : t('Cập nhật file', 'Update file', 'ファイルを更新')
      : runs
        ? t('Thêm vào file và chạy', 'Add to file and run', 'ファイルに追加して実行')
        : t('Thêm vào file', 'Add to file', 'ファイルに追加'),
    write: runs
      ? t('Ghi file và chạy', 'Write file and run', '保存して実行')
      : t('Ghi file', 'Write file', '保存'),
    run: completed
      ? t('Chạy lại', 'Run again', '再実行')
      : t('Chạy Vitest', 'Run Vitest', 'Vitest を実行'),
    mutate: t('Kiểm tra khả năng bắt lỗi', 'Check fault detection', '欠陥検出を確認'),
  };
  const saving = runs
    ? t('Đang ghi và chạy…', 'Saving and running…', '保存して実行中…')
    : t('Đang ghi…', 'Saving…', '保存中…');
  const progress = {
    merge: saving,
    write: saving,
    run: t('Đang chạy Vitest…', 'Running Vitest…', '実行中…'),
    mutate: t('Đang thử các lỗi giả lập…', 'Trying injected faults…', '欠陥を検証中…'),
  };
  const changes = merge
    ? [
        merge.updates.length
          ? t('Cập nhật', 'Updated', '更新') + ' ' + merge.updates.map(({ id }) => id).join(', ')
          : '',
        merge.lines.length
          ? t('Thêm', 'Added', '追加') + ' ' + merge.lines.map(({ id }) => id).join(', ')
          : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  const difference = (merge?.updates ?? [])
    .map(
      ({ before, after }) =>
        `<span class="bad">- ${escapeHtml(before)}</span>\n<span class="ok">+ ${escapeHtml(after)}</span>\n\n`,
    )
    .join('');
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
    (completed?.failed.length ? ' · FAIL ' + completed.failed.join(', ') : '') +
    (mutationSummary ? ' · ' + mutationSummary : '');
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
  button:disabled{opacity:.65;cursor:default}form{display:inline-block}.actions{text-align:right}ul{margin:0;padding-left:18px;max-height:34vh;overflow:auto}code{font:12px ui-monospace,monospace}#guard{margin-right:10px}#guard input{width:5em}b{display:inline-block;border:1px solid;padding:2px 6px;border-radius:5px;margin-top:4px;font:600 12px monospace}
  .ok{color:light-dark(#136135,#77e8ba)}.bad{color:light-dark(#ae241c,#ffa99d)}
  </style><body><h2><strong>${runner}</strong> · ${escapeHtml(draft.file)}</h2>
  <div role="status">${labels[state]}${summary ? '<br><strong>' + summary + '</strong><br>' + report : ''}${mutationSummary ? '<br><strong>' + mutationSummary + '</strong>' : ''}</div>
  ${mutationList}
  ${unmatched.length ? `<p>${t('Chưa tách được kết quả riêng của ', 'No separate result for ', '個別の結果を特定できません: ')}<strong>${unmatched.join(', ')}</strong>. ${t('Tên test trong file bị trùng, được tạo động hoặc test bị bỏ qua.', 'The test title is repeated, computed or skipped in this file.', 'テスト名の重複、動的な名前、またはスキップが原因です。')}</p>` : ''}
  ${merge ? `<p><strong>${changes}</strong>${merge.skipped.length ? ' · ' + t('Đã có sẵn', 'Already there', '既存') + ' ' + merge.skipped.join(', ') : ''}</p>` : ''}
  ${merge?.related?.length ? `<p>${t('Giữ lại vì cùng đầu vào nhưng chưa xác nhận trùng', 'Kept for review because only the inputs match', '入力のみ一致したため確認用に保持')} <strong>${escapeHtml(merge.related.join(', '))}</strong></p>` : ''}
  <pre tabindex="0">${difference}${highlight(merge ? merge.addition.trimStart() : (options.existing ?? draft.code))}</pre>
  ${(merge || covered) && runs ? '<p><strong>' + t('Vitest sẽ chạy toàn bộ test trong file này.', 'Vitest will run every test in this file.', 'このファイルのテストをすべて実行します。') + '</strong></p>' : ''}
  ${runs ? '<p>' + t('Chỉ chạy file trên, tối đa ' + seconds + ' giây. Mã dự án có quyền của bạn trên máy. Chỉ chạy nếu tin cậy dự án.', 'Only this file, up to ' + seconds + ' seconds. Project code runs with your local privileges. Run only in trusted workspaces.', 'このファイルのみ最大' + seconds + '秒実行します。ユーザー権限で動作するため、信頼できるプロジェクトでのみ実行してください。') + '</p>' : ''}
  ${decisions.some((d) => d.action === 'mutate') ? '<p>' + t('Kiểm tra khả năng bắt lỗi sẽ chạy lại test với tối đa 12 thay đổi nhỏ, mỗi lần một thay đổi, trong tối đa 60 giây. File nguồn giữ nguyên.', 'Check fault detection reruns the tests with up to 12 small code changes, one at a time, for up to 60 seconds. Source files stay unchanged.', '欠陥検出では、最大12件の小さな変更を1件ずつ適用し、最大60秒テストを再実行します。ソースファイルは変更しません。') + '</p>' : ''}
  ${
    decisions.length
      ? `<div class="actions"><label hidden id="guard">${t('Nhập mã để xác nhận', 'Enter code to confirm', '確認コードを入力')} <b>${randomInt(1000, 10000)}</b> <input inputmode="numeric" maxlength="4" autocomplete="off"></label>
  ${decisions
    .map(
      ({
        key,
        action,
      }) => `<form method="post" action="/__devanalyst/test-decision" data-progress="${progress[action]}">
  <input type="hidden" name="key" value="${key}"><input type="hidden" name="language" value="${lang}">
  <button disabled>${buttons[action]}</button></form>`,
    )
    .join(' ')}</div>`
      : ''
  }
  <script nonce="${nonce}">
  function notify(status,saved=false,run=null,duplicate=false,others=0,faults='',running=false){
    parent.postMessage({type:'devanalyst.test',saved,run,duplicate,others,faults,status,running},${JSON.stringify(origin)});
  }
  notify(${JSON.stringify(message)},${state === 'saved'},${JSON.stringify(run)},${state === 'duplicate'},${old?.failed ?? 0},${JSON.stringify(mutationSummary)});
  ${approvalScript}
  for(const form of document.querySelectorAll('form')){
    const b=form.querySelector('button');
    guardApproval(form,b,null,()=>{for(const other of document.querySelectorAll('button'))other.disabled=true;b.textContent=form.dataset.progress;notify(form.dataset.progress,false,null,false,0,'',true);});
  }
  </script></body></html>`);
}
