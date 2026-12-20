import { afterEach, expect, it } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStaticAnalyzer, instrumentReactSource } from '@devanalyst/analyzer';
import { inspectorItemSchema } from '@devanalyst/core';
import { selectComponentSummary, selectInspection } from './inspection-view.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

it('keeps handler guards with action outcomes rather than rendering conditions', async () => {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-inspection-guards-'));
  roots.push(root);
  const code = `export function App({visible,allowed,count}){
function save(){if(allowed){fetch('/allowed');window.location.assign('/done')}}
return visible && <button onClick={save}>{count}</button>}`;
  await writeFile(join(root, 'App.tsx'), code);
  const result = await createStaticAnalyzer({
    workspaceRoot: root,
    source: { include: ['**/*.tsx'] },
  }).analyzeDetailed({
    requestId: 'guards',
    sources: [{ file: 'App.tsx', start: null, end: null }],
  });
  const site = instrumentReactSource(code, 'App.tsx', '/__devanalyst/mapping-runtime.js').manifest
    .sites[0];
  if (!site) throw new Error('Missing origin');
  const selected = selectInspection(result, site);
  const visibility = selected.items.filter((item) => item.group === 'visibility');
  expect(visibility).toHaveLength(1);
  expect(visibility[0]?.title).toBe('truthy: visible');
  expect(JSON.stringify(visibility)).not.toContain('allowed');
  expect(selected.items.find((item) => item.group === 'api')?.description).toContain(
    'Guards: truthy: allowed',
  );
  expect(selected.items.find((item) => item.group === 'navigation')?.description).toContain(
    'Guards: truthy: allowed',
  );
  expect(selected.items.find((item) => item.group === 'value')?.title).toBe('count');
  for (const item of selected.items) expect(inspectorItemSchema.safeParse(item).success).toBe(true);
});
it('projects the selected handler and reachable imported calls, excluding sibling behavior', async () => {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-inspection-view-'));
  roots.push(root);
  const code =
    'import {save} from "./service";export function App(){return <><button onClick={save}>保存</button><button onClick={()=>fetch("/unrelated")}>削除</button></>}';
  await writeFile(join(root, 'App.tsx'), code);
  await writeFile(
    join(root, 'service.ts'),
    'export function save(){return request()} function request(){return fetch("/orders",{method:"POST"})}',
  );
  const result = await createStaticAnalyzer({
    workspaceRoot: root,
    source: { include: ['**/*.ts', '**/*.tsx'] },
  }).analyzeDetailed({
    requestId: 'projection',
    sources: [{ file: 'App.tsx', start: null, end: null }],
  });
  const site = instrumentReactSource(code, 'App.tsx', '/__devanalyst/mapping-runtime.js').manifest
    .sites[0];
  if (!site) throw new Error('Missing selected origin');
  const selected = selectInspection(result, site);
  expect(selected.items.some((item) => item.group === 'handler')).toBe(true);
  expect(
    selected.items.some((item) => item.group === 'api' && item.title.includes('/orders')),
  ).toBe(true);
  expect(JSON.stringify(selected)).not.toContain('/unrelated');
  expect(
    selected.items.some((item) => item.trace.some((source) => source.file === 'service.ts')),
  ).toBe(true);
  for (const item of selected.items) expect(inspectorItemSchema.safeParse(item).success).toBe(true);
  expect(result.findings.every((finding) => finding.execution === 'not-evaluated')).toBe(true);
  expect(
    selectInspection(result, {
      ...site,
      source: { ...site.source, start: { line: 1000, column: 1 } },
    }),
  ).toMatchObject({
    limited: true,
    findings: [],
    items: [{ confidence: 'UNKNOWN', evidence: null }],
  });
});
it('summarizes the owning component once per fact and leaves child components to their own sites', async () => {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-component-summary-'));
  roots.push(root);
  const code = `import {useEffect} from 'react';import {save} from './service';
function Child(){return <a href="/child-only">子</a>}
export function Orders({onClose}){
useEffect(()=>{fetch('/api/list')},[]);
const remove=()=>fetch('/api/orders',{method:'DELETE'});
return <section><h1>注文</h1><button onClick={()=>save(1)}>A</button><button onClick={remove}>B</button><button onClick={remove}>C</button><button onClick={onClose}>D</button><Child/></section>}`;
  await writeFile(join(root, 'App.tsx'), code);
  await writeFile(
    join(root, 'service.ts'),
    'export function save(id){return fetch("/api/orders",{method:"POST"})}',
  );
  const result = await createStaticAnalyzer({
    workspaceRoot: root,
    source: { include: ['**/*.ts', '**/*.tsx'] },
  }).analyzeDetailed({
    requestId: 'component',
    sources: [{ file: 'App.tsx', start: null, end: null }],
  });
  const sites = instrumentReactSource(code, 'App.tsx', '/__devanalyst/mapping-runtime.js').manifest
    .sites;
  const heading = sites.find((site) => site.tag === 'h1'),
    link = sites.find((site) => site.tag === 'a');
  if (!heading || !link) throw new Error('Missing component sites');
  // A passive element still describes its component, not its own (empty) behavior.
  const summary = selectComponentSummary(result, heading);
  const titles = (group: string) =>
    summary.items.filter((item) => item.group === group).map((item) => item.title);
  expect(titles('api').sort()).toEqual(['DELETE /api/orders', 'GET /api/list', 'POST /api/orders']);
  expect(titles('handler')).toEqual([
    'onClick: remove',
    'onClick: ()=>save(1)',
    'onClick: onClose',
  ]);
  expect(summary.items.every((item) => ['api', 'navigation', 'handler'].includes(item.group))).toBe(
    true,
  );
  expect(summary.items.find((item) => item.title === 'onClick: onClose')?.confidence).toBe(
    'UNKNOWN',
  );
  expect(JSON.stringify(summary)).not.toContain('/child-only');
  expect(selectComponentSummary(result, link).items.map((item) => item.title)).toEqual([
    'href: /child-only',
  ]);
  for (const item of summary.items) expect(inspectorItemSchema.safeParse(item).success).toBe(true);
});
