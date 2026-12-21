import { expect, it } from 'vitest';
import {
  cacheText,
  confidenceText,
  editorMessage,
  label,
  mappingReason,
  findingTitle,
  sourceDescription,
} from './inspection-strings.js';

it('localizes evidence and cache states independently of protocol codes', () => {
  for (const [code, vi, ja] of [
    ['VERIFIED', 'Đã xác minh', '確認済み'],
    ['INFERRED', 'Suy luận', '推定'],
    ['UNKNOWN', 'Chưa xác định', '不明'],
  ] as const) {
    expect(confidenceText('en', code)).toBe(code);
    expect(confidenceText('vi', code)).toBe(vi);
    expect(confidenceText('ja', code)).toBe(ja);
  }
  expect(confidenceText('vi', 'other')).toBe('Chưa xác định');
  expect(cacheText('vi', 'fresh')).toContain('Đã lưu đệm');
  expect(cacheText('vi', 'miss')).toBe('Vừa phân tích');
  expect(cacheText('vi', 'stale')).toContain('Đã cũ');
  expect(mappingReason('vi', 'AMBIGUOUS_BINDING')).toContain('nhiều vị trí');
});

it('distinguishes editor completion, disabled access and stale source', () => {
  expect(editorMessage('vi', 'Source opened in editor.')).toBe(label('vi', 'editorOpened'));
  expect(
    editorMessage(
      'ja',
      'Editor navigation is disabled. Enable editor.enabled in a development session.',
    ),
  ).toContain('editor.enabled');
  expect(editorMessage('vi', 'Source changed during navigation. Refresh and retry.')).toBe(
    label('vi', 'sourceChanged'),
  );
  expect(editorMessage('vi', 'Wait before opening another source file.')).toBe(
    label('vi', 'editorWait'),
  );
  expect(editorMessage('vi', 'Unexpected')).toBe(label('vi', 'editorFailed'));
});

it('only localizes known source notes, retaining paths, names and expressions', () => {
  const description =
    'Source path: onSave → save\nSource references fetch with this request expression; endpoint evaluation, interception and network execution are not proven.\nDeclarations: const url = "/api/UNKNOWN"';
  const item = { group: 'api', description } as const;
  expect(sourceDescription('vi', item)).toContain('Đường gọi · onSave → save\nMã dùng fetch');
  expect(sourceDescription('ja', item)).toContain('宣言 · const url = "/api/UNKNOWN"');
  expect(sourceDescription('en', item)).toBe(description);
  expect(sourceDescription('vi', { group: 'value', description })).toBe(description);
  expect(sourceDescription('vi', { group: 'api', description: 'unknown server text' })).toBe(
    'unknown server text',
  );
  expect(findingTitle('vi', { group: 'handler', title: 'onClick: UNKNOWN' })).toBe(
    'onClick: UNKNOWN',
  );
  expect(findingTitle('vi', { group: 'api', title: 'UNKNOWN method /api/orders' })).toContain(
    '/api/orders',
  );
  expect(
    sourceDescription('vi', {
      group: 'visibility',
      description:
        'JSX occurs in the truthy branch of (ready && visible); the condition value is not evaluated.',
    }),
  ).toContain('ready && visible');
});
