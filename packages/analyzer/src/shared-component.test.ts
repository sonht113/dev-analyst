import { afterEach, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { ComponentFlow, ComponentUsage } from '@devanalyst/core';
import { analyzeScreen, maxUsages, screenLimits } from './index.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function analyze(files: Readonly<Record<string, string>>) {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-shared-'));
  roots.push(root);
  for (const [file, code] of Object.entries(files)) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), code);
  }
  const result = await analyzeScreen(
    {
      workspaceRoot: root,
      framework: 'react-vite',
      source: { include: ['src/**'], exclude: [] },
      limits: { ...screenLimits },
    },
    [{ file: 'src/App.tsx', start: null, end: null }],
  );
  expect(result.completion).toBe('complete');
  return (name: string): ComponentFlow => {
    const found = result.components.find((item) => item.reference.name === name);
    if (!found) throw new Error(`Missing ${name}`);
    return found;
  };
}
/** Event, label, effects and disabled reasons of every control at one place. */
const facts = (usage: ComponentUsage | undefined) =>
  (usage?.controls ?? []).map((control) => ({
    label: control.label,
    event: control.action?.event,
    file: control.action?.source.file,
    effects: control.action?.effects.map((effect) => `${effect.type} ${effect.text}`) ?? [],
    disabled: control.disabled.map((gate) => gate.expression),
  }));
const api = `export const save=()=>fetch('/api/orders',{method:'POST'});
export const remove=()=>fetch('/api/orders/1',{method:'DELETE'});`;

it.each([
  [
    'rest parameter',
    `export function Button({busy,disabled,children,...rest}){return <button {...rest} disabled={disabled||busy}>{children}</button>}`,
  ],
  ['whole props parameter', `export function Button(props){return <button {...props}/>}`],
  [
    'rest taken inside the body',
    `export const Button=(props)=>{const {busy,children,...others}=props;return <button {...others}><span>{children}</span></button>}`,
  ],
  [
    'forwarded reference',
    `import {forwardRef} from 'react';export const Button=forwardRef(({children,...rest},ref)=><button ref={ref} {...rest}>{children}</button>);`,
  ],
])('links a shared button to its caller through a %s', async (_name, button) => {
  const flow = await analyze({
    'src/api.ts': api,
    'src/Button.tsx': button,
    'src/App.tsx': `import {save,remove} from './api';import {Button} from './Button';
export function App({locked}){return <main>
  <Button disabled={locked} onClick={()=>save()}>保存</Button>
  <Button onClick={remove}>削除</Button></main>}`,
  });
  const [first, second] = flow('Button').usages;
  expect(facts(first)).toEqual([
    {
      label: '保存',
      event: 'onClick',
      file: 'src/App.tsx',
      effects: ['api POST /api/orders'],
      disabled: expect.arrayContaining([expect.stringMatching(/locked|disabled/)]),
    },
  ]);
  expect(facts(second)[0]).toMatchObject({ label: '削除', effects: ['api DELETE /api/orders/1'] });
  // Without one known caller nothing is claimed for the component itself.
  expect(flow('Button').actions).toEqual([]);
});

it('follows attribute order, taken props and unknown spreads', async () => {
  const flow = await analyze({
    'src/api.ts': api,
    'src/App.tsx': `import {save,remove} from './api';
function Last({children,...rest}){return <button {...rest} onClick={save}>{children}</button>}
function First({children,...rest}){return <button onClick={save} {...rest}>{children}</button>}
function Taken({onClick,children,...rest}){return <button {...rest}>{children}</button>}
let changed={};function Changed({children,...rest}){rest={};return <button {...rest}>{children}</button>}
export function App({extra}){return <main>
  <Last onClick={remove}>後</Last><First onClick={remove}>前</First><First>既定</First>
  <Taken onClick={remove}>取出</Taken><Changed onClick={remove}>変更</Changed>
  <First onClick={remove} {...extra}>不明</First></main>}`,
  });
  const effects = (name: string) =>
    flow(name).usages.map((usage) => facts(usage).flatMap((item) => item.effects));
  expect(effects('Last')).toEqual([['api POST /api/orders']]);
  expect(effects('First')).toEqual([
    ['api DELETE /api/orders/1'],
    ['api POST /api/orders'],
    // The spread after the handler may replace it, so the caller's handler is not claimed.
    ['api POST /api/orders'],
  ]);
  expect(effects('Taken')).toEqual([[]]);
  expect(effects('Changed')).toEqual([[]]);
});

it('reports what blocks a shared button in the words of its caller', async () => {
  const flow = await analyze({
    'src/App.tsx': `import {useState} from 'react';
function Button({busy=false,ready=true,disabled,children,...rest}){return <button {...rest} disabled={disabled||busy||!ready}>{children}</button>}
export function App({role,extra}){const [loading]=useState(false);const [saving]=useState(false);
  const locked=loading||saving;const canApprove=role==='admin'&&!saving;return <main>
  <Button disabled={!canApprove}>承認</Button><Button disabled={locked} busy={saving}>同期</Button>
  <Button>常時</Button><Button busy>処理中</Button><Button {...extra}>不明</Button></main>}`,
  });
  const reasons = flow('Button').usages.map((usage) => facts(usage)[0]?.disabled);
  expect(reasons[0]).toEqual(["!(role==='admin')", '!(!saving)', '!ready']);
  expect(reasons[1]).toEqual(['loading', 'saving', 'saving', '!ready']);
  // Flags the caller leaves off never block; a shorthand or an unknown spread may.
  expect(reasons[2]).toEqual(['!ready']);
  expect(reasons[3]).toEqual(['busy', '!ready']);
  expect(reasons[4]).toEqual(['disabled', 'busy', '!ready']);
  const approve = flow('Button').usages[0]?.controls?.[0]?.disabled[0];
  expect(approve?.source.start?.line).toBe(4);
});

it('never follows a private or password caller', async () => {
  const flow = await analyze({
    'src/api.ts': api,
    'src/App.tsx': `import {save} from './api';
function Field({label,...rest}){return <input aria-label={label} {...rest}/>}
function Button({children,...rest}){return <button {...rest}>{children}</button>}
export function App({token,setToken}){return <main>
  <Field type="password" title="秘密" onChange={()=>setToken(token)}/>
  <section data-private><Button onClick={save}>秘密の操作</Button></section></main>}`,
  });
  for (const name of ['Field', 'Button']) {
    expect(JSON.stringify(facts(flow(name).usages[0]))).not.toMatch(/setToken|秘密|api/);
    expect(flow(name).usages[0]?.private).toBe(true);
  }
});

it('connects a shared submit button to the form of its caller', async () => {
  const flow = await analyze({
    'src/api.ts': api,
    'src/App.tsx': `import {save} from './api';
function Button({type='button',children,...rest}){return <button {...rest} type={type}>{children}</button>}
function Panel({children}){return <form onSubmit={()=>location.reload()}>{children}</form>}
export function App(){return <main><form onSubmit={()=>save()}>
  <div><Button type="submit">送信</Button><Button>なし</Button></div>
  <Panel><Button type="submit">別</Button></Panel></form></main>}`,
  });
  const [submit, plain, inside] = flow('Button').usages.map((usage) => facts(usage)[0]);
  expect(submit).toMatchObject({
    label: '送信',
    event: 'onSubmit',
    effects: ['api POST /api/orders'],
  });
  expect(plain?.event).toBeUndefined();
  // The component in between has a form of its own, so the outer one is not claimed.
  expect(inside?.event).toBeUndefined();
});

it('names the component whose element surrounds each place', async () => {
  const flow = await analyze({
    'src/App.tsx': `import {createPortal} from 'react-dom';
function Button({children,...rest}){return <button {...rest}>{children}</button>}
function Header({title,actions,children}){return <header><h1>{title}</h1>{children}{actions}</header>}
function Card({children}){return <Box>{children}</Box>}
function Box({children}){return <div>{children}</div>}
function Context({children}){return <>{children}</>}
function Toolbar(){return <><Button>道具</Button></>}
function Page(){return <><Header title="題" actions={<Button>属性</Button>}><Button>子</Button></Header>
  <Card><Button>箱</Button></Card><Context><Button>透過</Button></Context><Toolbar/>
  <ul>{[1,2].map(item=><li key={item}><Button>行</Button></li>)}</ul></>}
function Modal(){return createPortal(<Button>窓</Button>,document.body)}
export function App(){return <main><Page/><Modal/></main>}`,
  });
  const places = Object.fromEntries(
    flow('Button').usages.map((usage) => [
      usage.controls?.[0]?.label.replace('<button> ', ''),
      [
        usage.hosts?.components.map((item) => item.name).join(),
        usage.hosts?.open,
        usage.hosts?.reordered,
      ],
    ]),
  );
  expect(places).toEqual({
    道具: ['App', false, false],
    属性: ['Header', false, true],
    子: ['Header', false, false],
    箱: ['Box', false, false],
    透過: ['App', false, false],
    行: ['Page', false, false],
    窓: ['', true, false],
  });
  expect(flow('Header').anchored).toBe(true);
  expect(flow('Card').anchored).toBeUndefined();
});

it('keeps every place of a widely used component up to the shared limit', async () => {
  const uses = (count: number) =>
    analyze({
      'src/App.tsx': `function Button({children,...rest}){return <button {...rest}>{children}</button>}
export function App({run}){return <main>${Array.from({ length: count }, (_, index) => `<Button onClick={()=>run(${index})}>番${index}</Button>`).join('')}</main>}`,
    });
  const many = (await uses(40))('Button').usages;
  expect(many).toHaveLength(40);
  expect(many[39]?.controls?.[0]?.label).toBe('番39');
  expect((await uses(maxUsages + 6))('Button').usages).toHaveLength(maxUsages);
});

it('groups conditional siblings without grouping repeated rows or separate conditions', async () => {
  const flow = await analyze({
    'src/App.tsx': `function Button(props){return <button {...props}/>}
export function App({visible,rows}){return <main>{visible&&<><Button/><Button/></>}{visible&&<Button/>}{rows.map(row=><><Button/><Button/></>)}</main>}`,
  });
  const sites = flow('Button').usages;
  expect(sites[0]?.siblingGroup).toBeTypeOf('number');
  expect(sites[1]?.siblingGroup).toBe(sites[0]?.siblingGroup);
  expect(sites.slice(2).map((site) => site.siblingGroup)).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
});
