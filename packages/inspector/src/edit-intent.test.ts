import type { EditOption } from '@devanalyst/core';
import { expect, it } from 'vitest';
import { suggestEdit } from './edit-intent.js';
function target(kind: EditOption['kind'], name: string): EditOption {
  return {
    kind,
    name,
    id: 'scope-1',
    source: { file: 'src/App.tsx', start: null, end: null },
    inferred: false,
  };
}
it('suggests only an explicit unambiguous target and separates read context', () => {
  const click = target('handler', 'onClick');
  const label = target('prop', 'title');
  expect(suggestEdit('Đổi chữ 保存 thành 登録', [label, click])).toEqual({
    id: 'scope-1',
    context: 'selection',
  });
  expect(suggestEdit('クリックを修正', [click])).toEqual({ id: 'scope-1', context: 'related' });
  expect(suggestEdit('Disable until selected', [click])).toEqual({
    id: 'element',
    context: 'related',
  });
  expect(suggestEdit('Add tooltip', [])).toEqual({ id: 'element', context: 'selection' });
  expect(suggestEdit('rename', [label, target('prop', 'caption')])).toBeNull();
  expect(suggestEdit('rename this row', [{ ...label, repeated: true }], 3)).toBeNull();
  expect(suggestEdit('rename and change click', [label, click])).toBeNull();
  expect(suggestEdit('rename', [])).toBeNull();
  expect(suggestEdit('click', [target('handler', 'onBlur')])).toBeNull();
});
