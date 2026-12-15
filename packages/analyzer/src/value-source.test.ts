import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { createStaticAnalyzer } from './engine.js';

it('extracts lexical display sources from JSX without evaluating state or attributing sibling values', async () => {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-values-'));
  try {
    await writeFile(
      join(root, 'App.tsx'),
      `import {useState} from 'react';
export function App({order}:{order:{total:number}}){const [count,setCount]=useState(0);
return <><button onClick={()=>setCount(count+1)}>{count}</button><span>{order.total}</span><a href='/orders'>注文</a><a href={order.total}>動的</a></>}`,
    );
    const result = await createStaticAnalyzer({
      workspaceRoot: root,
      source: { include: ['**/*.tsx'] },
    }).analyzeDetailed({
      requestId: 'values',
      sources: [{ file: 'App.tsx', start: null, end: null }],
    });
    const values = result.findings.filter((finding) => finding.detail.kind === 'value');
    expect(values.map((finding) => finding.detail)).toEqual(
      expect.arrayContaining([
        {
          kind: 'value',
          expression: 'count',
          bindings: ['[count,setCount]=useState(0)'],
          declarations: [
            expect.objectContaining({ code: '[count,setCount]=useState(0)' }) as unknown,
          ],
        },
        { kind: 'value', expression: 'order.total', bindings: ['{order}:{order:{total:number}}'] },
      ]),
    );
    expect(new Set(values.map((finding) => finding.subjectId)).size).toBe(2);
    expect(values.every((finding) => finding.evidence && finding.confidence === 'VERIFIED')).toBe(
      true,
    );
    const destinations = result.findings.filter((finding) => finding.detail.kind === 'navigation');
    expect(destinations.map((finding) => finding.detail)).toEqual(
      expect.arrayContaining([
        { kind: 'navigation', mechanism: 'href', destination: '/orders', expression: "'/orders'" },
        { kind: 'navigation', mechanism: 'href', destination: null, expression: 'order.total' },
      ]),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('records where computed variables are declared for displayed values, guards and disabled state', async () => {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-declarations-'));
  try {
    await writeFile(join(root, 'limits.ts'), 'export const limit = 3;');
    await writeFile(
      join(root, 'App.tsx'),
      `import {limit} from './limits';
export function App({stock,label}:{stock:number;label:string}){
  const soldOut = stock === 0;
  const full = limit > 1;
  return <div>{soldOut && <button disabled={soldOut || full}>保存</button>}<span>{label}</span></div>;
}`,
    );
    const result = await createStaticAnalyzer({
      workspaceRoot: root,
      source: { include: ['**/*.ts', '**/*.tsx'] },
    }).analyzeDetailed({
      requestId: 'declarations',
      sources: [{ file: 'App.tsx', start: null, end: null }],
    });
    const declared = (kind: string) =>
      result.findings.flatMap((finding) =>
        finding.detail.kind === kind && 'declarations' in finding.detail
          ? [(finding.detail.declarations ?? []).map((item) => item.code).sort()]
          : [],
      );
    expect(declared('disabled')).toEqual([['full = limit > 1', 'soldOut = stock === 0']]);
    expect(declared('condition')).toContainEqual(['soldOut = stock === 0']);
    // A parameter says nothing about how its value is produced; another file's constant is not sent.
    expect(JSON.stringify(result.findings.map((finding) => finding.detail))).not.toContain(
      '"code":"limit = 3"',
    );
    const disabled = result.findings.find((finding) => finding.detail.kind === 'disabled');
    expect(
      disabled?.detail.kind === 'disabled' && disabled.detail.declarations?.[0]?.source,
    ).toMatchObject({ file: 'App.tsx', start: { line: expect.any(Number) as unknown } });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
