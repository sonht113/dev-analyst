import { it, expect } from 'vitest';
import ts from 'typescript';
import { controlTemplate } from './control-template.js';

function detect(code: string) {
  const first = ts.createSourceFile('Example.tsx', code, ts.ScriptTarget.ES2022, true)
    .statements[0];
  if (!first) throw Error('Missing declaration');
  return controlTemplate(first)?.kind;
}
const pick =
  'export const Pick=({disabled,onChange})=><label>Pick<input type="checkbox" disabled={disabled} onChange={onChange}/></label>';
it('recognizes form and labelled field contracts from JSX only', () => {
  expect(detect(pick)).toBe('checkbox');
  expect(detect(pick.replace('checkbox', 'text'))).toBe('text');
  expect(
    detect(
      'export function Confirm(props){return <form onSubmit={props.onSubmit}><button disabled={props.disabled}>OK</button></form>}',
    ),
  ).toBe('submit');
  expect(
    detect(
      'export const Retry=props=><button disabled={props.disabled} onClick={props.onClick}>Retry</button>',
    ),
  ).toBe('button');
});
it('skips private controls, ambiguous field types and unrelated handlers', () => {
  for (const code of [
    pick.replace('checkbox', 'password'),
    pick.replace('checkbox', 'file'),
    pick.replace('"checkbox"', '{kind}'),
    pick.replace('<label>', '<label data-private>'),
    pick.replace('input type', 'input {...rest} type'),
    pick.replace('{onChange}', '{other}'),
    pick.replace('export const', 'const'),
    pick.replace('input type', 'input data-private type'),
  ])
    expect(detect(code)).toBeUndefined();
});
