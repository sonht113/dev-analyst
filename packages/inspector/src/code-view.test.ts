import { describe, expect, it } from 'vitest';
import { dedent, tokenize } from './code-view.js';

const kinds = (code: string) =>
  tokenize(code)
    .filter(({ kind }) => kind !== 'plain')
    .map(({ kind, text }) => [kind, text]);

describe('source excerpt colors', () => {
  it('names the parts of an expression', () => {
    expect(kinds('const next = items.filter((item) => item.id !== 42 && role)')).toEqual([
      ['keyword', 'const'],
      ['variable', 'next'],
      ['operator', '='],
      ['variable', 'items'],
      ['function', 'filter'],
      ['variable', 'item'],
      ['operator', '=>'],
      ['variable', 'item'],
      ['property', 'id'],
      ['operator', '!=='],
      ['number', '42'],
      ['operator', '&&'],
      ['variable', 'role'],
    ]);
    expect(kinds('<OrderRow order={item} /> // 行')).toEqual([
      ['tag', '<OrderRow'],
      ['property', 'order'],
      ['operator', '='],
      ['variable', 'item'],
      ['tag', '/>'],
      ['comment', '// 行'],
    ]);
    expect(kinds("map.delete(id); value = null ?? 'x'")).toEqual([
      ['variable', 'map'],
      ['function', 'delete'],
      ['variable', 'id'],
      ['variable', 'value'],
      ['operator', '='],
      ['constant', 'null'],
      ['operator', '??'],
      ['string', "'x'"],
    ]);
  });
  it('tells spread values from members, and type arguments from elements', () => {
    expect(kinds('[...ids, order?.id]')).toEqual([
      ['operator', '...'],
      ['variable', 'ids'],
      ['variable', 'order'],
      ['operator', '?.'],
      ['property', 'id'],
    ]);
    expect(kinds('useState<Order[]>([])')).toEqual([
      ['function', 'useState'],
      ['operator', '<'],
      ['type', 'Order'],
      ['operator', '>'],
    ]);
  });
  it('colors adjacent JSX tags, quoted attributes and TypeScript annotations', () => {
    expect(kinds(`<label><input type='text' /></label>`)).toEqual([
      ['tag', '<label'],
      ['operator', '>'],
      ['tag', '<input'],
      ['property', 'type'],
      ['operator', '='],
      ['string', "'text'"],
      ['tag', '/></label'],
      ['operator', '>'],
    ]);
    expect(kinds('type Props = { readonly title: string }')).toContainEqual(['type', 'string']);
  });
  it('reads values inside templates', () => {
    expect(kinds('`注文 ${order.id} 件`')).toEqual([
      ['string', '`注文 '],
      ['variable', 'order'],
      ['property', 'id'],
      ['string', ' 件`'],
    ]);
  });
  it('never changes the text, also for clipped or malformed code', () => {
    for (const code of [
      '',
      "label = 'unclosed",
      '`${a.map((b) => `${b}`)} tail',
      '/* open comment\n a < b && c > d',
      '{shown && <b title="x">don\'t</b>}',
      '<img src=x onerror=alert(1)>',
      '\\`\\${',
    ])
      expect(
        tokenize(code)
          .map(({ text }) => text)
          .join(''),
      ).toBe(code);
  });
  it('stays linear on long hostile input', () => {
    const started = performance.now();
    for (const part of ['`${', '<a ', "'\\", '/*', '${`'])
      expect(tokenize(part.repeat(4000)).length).toBeGreaterThan(0);
    expect(performance.now() - started).toBeLessThan(1500);
  });
  it('removes the indentation that later lines share', () => {
    expect(dedent('onClick={() => {\n      save();\n\n        done();\n    }}')).toBe(
      'onClick={() => {\n  save();\n\n    done();\n}}',
    );
    expect(dedent('one line')).toBe('one line');
  });
});
