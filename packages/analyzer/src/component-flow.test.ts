import { afterEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { componentItemSchema, type ComponentFlow } from '@devanalyst/core';
import { analyzeScreen, screenLimits } from './index.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function project(files: Readonly<Record<string, string>>) {
  const root = await mkdtemp(join(tmpdir(), 'devanalyst-flow-'));
  roots.push(root);
  for (const [file, code] of Object.entries(files)) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), code);
  }
  return root;
}
async function analyze(
  files: Readonly<Record<string, string>>,
  limits: Partial<Record<keyof typeof screenLimits, number>> = {},
  entry = 'src/App.tsx',
) {
  const root = await project(files);
  const result = await analyzeScreen(
    {
      workspaceRoot: root,
      framework: 'react-vite',
      source: { include: ['src/**'], exclude: [] },
      limits: { ...screenLimits, ...limits },
    },
    [{ file: entry, start: null, end: null }],
  );
  const flow = (name: string): ComponentFlow => {
    const found = result.components.find((item) => item.reference.name === name);
    if (!found) throw new Error(`Missing ${name}`);
    return found;
  };
  return { result, flow };
}
const page = {
  'src/api.ts': `export interface Order {id:number;name:string;status:string}
export interface Payload {orders: Order[]}
export async function getOrders(signal?:AbortSignal):Promise<Payload>{
  const response=await fetch('/api/orders',{...(signal?{signal}:{})});return response.json();}
export async function saveOrder(id:number):Promise<Payload>{
  const response=await fetch('/api/orders',{method:'POST',body:JSON.stringify({id})});return response.json();}`,
  'src/Row.tsx': `import type {Order} from './api';
export function Row({order,busy,onSave}:{order:Order;busy:boolean;onSave:(id:number)=>void}){
  return <li><b>{order.name}</b>{order.status === 'vip'&&<em>優先</em>}
    <button disabled={busy} onClick={()=>onSave(order.id)}>保存</button><span>数量: {order.id} 点</span></li>;}`,
  'src/App.tsx': `import {useEffect,useState} from 'react';
import {getOrders,saveOrder,type Order} from './api';import {Row} from './Row';
function Empty(){return <p>注文がありません</p>}
function Dialog({onClose}:{onClose:()=>void}){return <div><button onClick={onClose}>閉じる</button></div>}
export default function App(){
  const [orders,setOrders]=useState<Order[]>([]);const [query,setQuery]=useState('');
  const [busy,setBusy]=useState(false);const [open,setOpen]=useState(false);const [error,setError]=useState('');
  const visible=orders.filter(order=>order.name.includes(query));
  useEffect(()=>{void getOrders().then(result=>setOrders(result.orders))},[]);
  async function save(id:number){
    if(busy)return;setBusy(true);
    try{const result=await saveOrder(id);setOrders(result.orders);setOpen(false)}
    catch{setError('保存できませんでした')}finally{setBusy(false)}}
  return <main><h1>注文一覧</h1><input aria-label="検索" onChange={event=>setQuery(event.target.value)}/>
    <section data-private><p>秘密のメモ</p></section>{error&&<p>{error}</p>}
    <ul>{visible.map(order=><Row key={order.id} order={order} busy={busy} onSave={save}/>)}</ul>
    {!visible.length&&<Empty/>}<button onClick={()=>setOpen(true)}>詳細</button>
    <a href="/settings">設定</a>{open&&<Dialog onClose={()=>setOpen(false)}/>}</main>;}`,
};

describe('component flow analysis', () => {
  it('extracts static input constraints, option origins and state without copying defaults', async () => {
    const { flow } = await analyze({
      'src/App.tsx': `import {useState} from 'react';
    export default function App({kind,options,props}){
      const [query]=useState('PRIVATE_INITIAL');
      return <main>
        <input value={query} required maxLength={80}/>
        <textarea defaultValue="PRIVATE_DEFAULT" minLength={3} />
        <select><option>PRIVATE_OPTION</option>{options.map(o=><option key={o}>{o}</option>)}</select>
        <input type="password" value={query}/>
        <input type={kind} value={query}/>
        <input {...props} value={query}/>
        <input type="file" required/>
        <input type="hidden" value={query}/>
      </main>
    }`,
    });
    const controls = flow('App').controls ?? [];
    // Password fields are excluded by the source walker before binding analysis.
    expect(controls).toHaveLength(7);
    expect(controls.some((c) => c.source.start?.line === 8)).toBe(false);
    const bindings = controls.map((c) => c.bindings?.map((b) => [b.name, b.expression]));
    expect(bindings.slice(0, 3)).toEqual([
      [
        ['value', 'query'],
        ['state', 'query'],
        ['required', 'true'],
        ['maxLength', '80'],
      ],
      [['minLength', '3']],
      [
        ['options', 'options'],
        ['staticOptions', '1'],
      ],
    ]);
    expect(bindings.slice(3).every((b) => b === undefined)).toBe(true);
    for (const c of controls) expect(componentItemSchema.safeParse(c).success).toBe(true);
  });
  it('keeps setter evidence and guarded children separate across shared handler paths', async () => {
    const { flow, result } = await analyze({
      'src/App.tsx': `import {useState} from 'react';
        function Drawer(){return <div/>}
        function Banner(){return <div/>}
        export function App(){
          const [open,setOpen]=useState(false),[failed,setFailed]=useState(false);
          return <main>
            <button onClick={()=>{setOpen(true);setFailed(false)}}>Show</button>
            <button onClick={()=>setOpen(false)}>Close</button>
            {open && <Drawer/>}{failed && <Banner/>}
          </main>
        }`,
    });
    const effects = flow('App').actions.flatMap((action) => action.effects);
    for (const [name, child] of [
      ['setOpen(true)', 'Drawer'],
      ['setOpen(false)', 'Drawer'],
      ['setFailed(false)', 'Banner'],
    ] as const) {
      const effect = effects.find((item) => item.text === name);
      expect(effect?.affects).toEqual([child]);
      expect(result.excerpts?.[JSON.stringify(effect?.source)]).toHaveLength(3);
    }
  });
  it('ties numeric visibility and independent blockers to the same state declaration as a setter', async () => {
    const { flow } = await analyze({
      'src/App.tsx': `import {useState} from 'react';
    export default function App(){
      const [count,setCount]=useState(0),[busy]=useState(false);
      return <main><button onClick={()=>setCount(n=>n+1)}>Count</button>
        {count<5&&<button disabled={count>3||busy} onClick={()=>fetch('/save')}>Save</button>}</main>
    }`,
    });
    const [counter, save] = flow('App').controls ?? [];
    const key = counter?.action?.effects[0]?.stateKey;
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(save?.visible[0]?.stateKey).toBe(key);
    expect(save?.disabled[0]?.stateKey).toBe(key);
    expect(save?.disabled[1]?.stateKey).not.toBe(key);
  });
  it('keeps nested mounting conditions, disabled guards and template API source references', async () => {
    const { flow } = await analyze({
      'src/App.tsx': `import axios from 'axios';
   const client=axios.create({baseURL:'/api'});
   function Actions({id,role,busy}){
     function send(){return client.patch(\`/orders/\${id}\`,{status:'sent'})}
     return <div>{role==='admin'&&<button disabled={busy} onClick={send}>発送</button>}
     <div data-private><button onClick={send}>Private</button></div></div>
   }
   function Row({pending}){return pending&&<Actions/>}
   export default function App({active}){return <main>{active&&<Row/>}</main>}`,
    });
    const controls = flow('Actions').usages[0]?.controls;
    expect(controls).toHaveLength(1);
    const c = controls?.[0];
    expect(componentItemSchema.safeParse(c).success).toBe(true);
    expect(c?.visible.map((g) => g.expression)).toEqual(['active', 'pending', "role==='admin'"]);
    expect(c?.disabled.map((g) => g.expression)).toEqual(['busy']);
    expect(c?.action?.effects[0]).toMatchObject({
      type: 'api',
      text: 'PATCH /api/orders/${id}',
      via: [{ name: 'send' }],
    });
  });
  it('lists source texts with placeholders and leaves out private content and data', async () => {
    const { flow } = await analyze(page);
    const texts = (name: string) => flow(name).texts.map((item) => item.text);
    expect(texts('App')).toEqual(
      expect.arrayContaining(['注文一覧', '検索', '詳細', '設定', '保存できませんでした']),
    );
    expect(texts('App')).not.toContain('秘密のメモ');
    expect(texts('Row')).toEqual(expect.arrayContaining(['優先', '保存']));
    expect(texts('Row').some((text) => /^数量: \{.+\} 点$/.test(text))).toBe(true);
    expect(flow('Row').texts.every((item) => /^[a-f0-9]{64}$/.test(item.id))).toBe(true);
  });
  it('describes children with repetition and conditions', async () => {
    const { flow } = await analyze(page);
    expect(
      flow('App').children.map(({ name, relation }) => [name, relation.type, relation.expression]),
    ).toEqual([
      ['Row', 'each', 'visible'],
      ['Empty', 'when', '!visible.length'],
      ['Dialog', 'when', 'open'],
    ]);
    expect(flow('Row').children).toEqual([]);
  });
  it('traces a prop through its parent and state to the API and its response type', async () => {
    const { flow } = await analyze(page);
    const order = flow('Row').usages[0]?.data.find((item) => item.name === 'order');
    expect(order?.steps.map((step) => step.type)).toEqual(
      expect.arrayContaining(['prop', 'item', 'derived', 'state']),
    );
    expect(order?.apis.map(({ method, endpoint }) => [method, endpoint])).toEqual(
      expect.arrayContaining([
        ['GET', '/api/orders'],
        ['POST', '/api/orders'],
      ]),
    );
    expect(order?.apis[0]?.response).toContain('orders: Order[]');
    const busy = flow('Row').usages[0]?.data.find((item) => item.name === 'busy');
    expect(busy?.apis).toEqual([]);
  });
  it('reports visibility, disabled and filter conditions, and none without conditional logic', async () => {
    const { flow } = await analyze(page);
    const row = flow('Row').usages[0]?.conditions ?? [];
    expect(row).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ effect: 'disabled', expression: 'busy' }),
        expect.objectContaining({ effect: 'part', expression: "order.status === 'vip'" }),
      ]),
    );
    expect(flow('App').conditions.some((item) => item.effect === 'filter')).toBe(true);
    expect(flow('Dialog').usages[0]?.conditions).toEqual([
      expect.objectContaining({ effect: 'component', branch: 'when', expression: 'open' }),
    ]);
    const plain = await analyze({
      'src/App.tsx': 'export default function App(){return <p>こんにちは</p>}',
    });
    expect(plain.flow('App')).toMatchObject({ conditions: [], data: [], actions: [] });
  });
  it('follows an action through props to its API call, state changes and error branch', async () => {
    const { flow } = await analyze(page);
    const save = flow('Row').usages[0]?.actions.find((item) => item.event === 'onClick');
    expect(save).toMatchObject({ label: '保存', target: 'button' });
    const effects = save?.effects ?? [];
    expect(effects.map((item) => item.text)).toEqual(
      expect.arrayContaining(['setBusy(true)', 'POST /api/orders', 'setOpen(false)']),
    );
    expect(effects.find((item) => item.type === 'api')?.code).toContain("fetch('/api/orders'");
    expect(effects.find((item) => item.type === 'api')?.response).toContain('orders: Order[]');
    expect(effects.find((item) => item.text === 'setOpen(false)')?.affects).toEqual(['Dialog']);
    expect(effects.map(({ text, moment }) => [text, moment])).toEqual([
      ['setBusy(true)', 'start'],
      ['POST /api/orders', 'start'],
      ['setOrders(result.orders)', 'after'],
      ['setOpen(false)', 'after'],
      ["setError('保存できませんでした')", 'error'],
      ['setBusy(false)', 'always'],
    ]);
    expect(`${save?.when}`).toContain('!busy');
    const app = flow('App').actions;
    expect(app.flatMap((item) => item.effects)).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'navigation', text: '/settings' })]),
    );
    expect(app.some((item) => item.event === 'useEffect' && item.target === '[]')).toBe(true);
  });
  it('follows a shorthand hook callback through renamed props and keeps alternative requests distinct', async () => {
    const { flow } = await analyze({
      'src/service.ts': `export const ship=()=>fetch('/orders',{method:'PATCH',body:'shipped'});
        export const cancel=()=>fetch('/orders',{method:'PATCH',body:'cancelled'})`,
      'src/useOrders.ts': `import {ship,cancel} from './service';
        export function useOrders(){
          async function confirm(){if (isCancel) {await cancel()} else {await ship()}}
          return {confirm}
        }`,
      'src/App.tsx': `import {useOrders} from './useOrders';
        function Dialog({onConfirm:submit,caption,busy}){
          return <button disabled={busy} onClick={submit}>{busy?'処理中':caption}</button>
        }
        export default function App(){const {confirm:save}=useOrders();
          return <Dialog onConfirm={save} caption={isCancel?'取消':'発送'}/>}
      `,
    });
    const usage = flow('Dialog').usages[0];
    const action = usage?.actions[0];
    expect(action).toMatchObject({
      label: null,
      dynamicLabel: { choices: ['処理中', '取消', '発送'] },
      effects: [
        {
          type: 'api',
          text: 'PATCH /orders',
          moment: 'start',
          when: 'isCancel',
          payload: "'cancelled'",
        },
        {
          type: 'api',
          text: 'PATCH /orders',
          moment: 'start',
          when: '!isCancel',
          payload: "'shipped'",
        },
      ],
    });
    expect(usage?.conditions.find((item) => item.effect === 'disabled')?.dynamicLabel).toEqual(
      action?.dynamicLabel,
    );
    expect(componentItemSchema.safeParse(action).success).toBe(true);
  });
  it('does not resolve an overridden or ambiguous hook callback as a definite request', async () => {
    const { flow } = await analyze({
      'src/App.tsx': `const save=()=>fetch('/unproven');
        function useMaybe(){if (flag) return {save:other}; return {save}}
        function useOverride(){return {save,...overrides}}
        function Button({onClick}){return <button onClick={onClick}>保存</button>}
        export default function App(){const {save:a}=useMaybe(),{save:b}=useOverride();
          return <main><Button onClick={a}/><Button onClick={b}/></main>}`,
    });
    expect(flow('Button').usages.map((u) => u.actions[0]?.effects[0]?.type)).toEqual([
      'unknown',
      'unknown',
    ]);
  });
  it('places each effect by what the handler waits for', async () => {
    const { flow } = await analyze({
      'src/App.tsx': `import {useState} from 'react';
        const load=async()=>{await fetch('/api/a')};
        export default function App(){const [step,setStep]=useState(0);
        async function quiet(){try{await load()}catch{setStep(1)}setStep(2)}
        async function strict(){try{await load()}catch{setStep(3);return}setStep(4)}
        async function outer(){await quiet();setStep(5)}
        return <p><button onClick={quiet}>静か</button><button onClick={strict}>厳格</button>
        <button onClick={outer}>外側</button>
        <button onClick={()=>{void load();setStep(6)}}>待たない</button>
        <button onClick={()=>{void load().then(()=>setStep(7)).catch(()=>setStep(8)).finally(()=>setStep(9));setStep(10)}}>連鎖</button>
        <button onClick={()=>{setTimeout(()=>setStep(11),300);setStep(12)}}>遅延</button>{step}</p>}`,
    });
    const moments = (label: string) =>
      Object.fromEntries(
        (flow('App').actions.find((item) => item.label === label)?.effects ?? [])
          .filter((item) => item.type === 'state')
          .map(({ text, moment }) => [text.replace(/\D/g, ''), moment]),
      );
    expect(moments('静か')).toEqual({ 1: 'error', 2: 'always' });
    expect(moments('厳格')).toEqual({ 3: 'error', 4: 'after' });
    // A handled error inside an awaited function still lets the caller continue.
    expect(moments('外側')).toEqual({ 1: 'error', 2: 'always', 5: 'always' });
    expect(moments('待たない')).toEqual({ 6: 'start' });
    expect(moments('連鎖')).toEqual({ 7: 'after', 8: 'error', 9: 'always', 10: 'start' });
    expect(moments('遅延')).toEqual({ 11: 'after', 12: 'start' });
  });
  it('shows what a request sends and where a successful save leads', async () => {
    const { flow } = await analyze({
      'src/App.tsx': `import {useNavigate,Route,Routes} from 'react-router-dom';
        function OrderDetail(){return <p>注文</p>}
        function Orders(){return <p>一覧</p>}
        export default function App(){const navigate=useNavigate();
        async function save(id:number){await fetch('/api/orders',{method:'POST',body:JSON.stringify({id,note})});
          navigate(\`/orders/\${id}\`)}
        async function load(){await fetch('/api/orders')}
        return <main><Routes><Route path="orders"><Route index element={<Orders/>}/><Route path=":id" element={<OrderDetail/>}/></Route></Routes>
        <button onClick={()=>save(1)}>保存</button><button onClick={load}>読込</button></main>}`,
    });
    const effects = (label: string) =>
      flow('App').actions.find((item) => item.label === label)?.effects ?? [];
    expect(effects('保存')).toEqual([
      expect.objectContaining({
        type: 'api',
        text: 'POST /api/orders',
        payload: '{id,note}',
        moment: 'start',
        goesTo: null,
      }),
      expect.objectContaining({
        type: 'navigation',
        text: expect.stringContaining('/orders/'),
        moment: 'after',
        goesTo: 'OrderDetail',
      }),
    ]);
    expect(effects('読込')[0]).toMatchObject({ type: 'api', payload: null });
  });
  it('follows react-query mutation callbacks and form.handleSubmit into the handler', async () => {
    const { flow } = await analyze({
      'src/App.tsx': `import {useState} from 'react';
        import {useMutation} from '@tanstack/react-query';
        import {useNavigate} from 'react-router-dom';
        import {useForm} from 'react-hook-form';
        const create=(body:{name:string})=>fetch('/api/items',{method:'POST',body:JSON.stringify(body)});
        export default function App(){const navigate=useNavigate();const form=useForm();
        const [message,setMessage]=useState('');
        const mutation=useMutation({mutationFn:create,
          onSuccess:()=>{setMessage('ok');navigate('/items')},onError:()=>setMessage('ng')});
        const remove=useMutation({mutationFn:(id:number)=>fetch('/api/items/'+id,{method:'DELETE'})});
        function onSubmit(values:{name:string}){mutation.mutate(values)}
        return <form onSubmit={form.handleSubmit(onSubmit)}>
          <button type="submit">作成</button>
          <button type="button" onClick={()=>remove.mutate(3,{onSettled:()=>setMessage('done')})}>削除</button>{message}</form>}`,
    });
    const effects = (label: string) =>
      flow('App').actions.flatMap((action) => (action.label === label ? action.effects : []));
    const submit = flow('App').actions.find((item) => item.event === 'onSubmit')?.effects ?? [];
    expect(submit.map(({ type, moment }) => [type, moment])).toEqual([
      ['api', 'start'],
      ['state', 'after'],
      ['navigation', 'after'],
      ['state', 'error'],
    ]);
    expect(submit[0]).toMatchObject({ text: 'POST /api/items', payload: 'values' });
    expect(effects('削除').map(({ type, moment }) => [type, moment])).toEqual([
      ['api', 'start'],
      ['state', 'always'],
    ]);
    expect(effects('削除')[0]).toMatchObject({
      text: expect.stringContaining('DELETE'),
      payload: '3',
    });
  });
  it('lists what a combined condition needs, through negation, props and constants', async () => {
    const { flow } = await analyze({
      'src/App.tsx': `import {useState} from 'react';
        function Save({ready,locked}:{ready:boolean;locked:boolean}){
          return <p><button disabled={!ready}>保存</button><button disabled={locked}>削除</button>
          {locked && ready && <b>警告</b>}</p>}
        export default function App(){
          const [role]=useState('viewer');const [count]=useState(0);const [busy]=useState(false);
          const canSave=role==='editor'&&count>0&&!busy;let mutable=busy||count>9;mutable=false;
          return <main><Save ready={canSave} locked={busy||count>9}/>
          <button disabled={mutable}>可変</button><button disabled={busy}>単独</button></main>}`,
    });
    const parts = (name: string, target: string) =>
      [...flow(name).conditions, ...flow(name).usages.flatMap((usage) => usage.conditions)]
        .filter((item) => item.target.includes(target))
        .at(-1)?.parts;
    expect(parts('Save', '保存')).toEqual({
      operator: 'all',
      negated: true,
      items: ["role==='editor'", 'count>0', '!busy'],
    });
    expect(parts('Save', '削除')).toEqual({
      operator: 'any',
      negated: false,
      items: ['busy', 'count>9'],
    });
    expect(parts('Save', '警告')).toEqual({
      operator: 'all',
      negated: false,
      items: ['locked', 'ready'],
    });
    // A reassigned variable or a single name has no fixed list behind it.
    expect(parts('App', '可変')).toBeNull();
    expect(parts('App', '単独')).toBeNull();
  });
  it('marks untraceable handlers and methods as undetermined instead of guessing', async () => {
    const { flow } = await analyze({
      'src/App.tsx': `declare const options: RequestInit; declare const external: () => void;
        export default function App({onPick}:{onPick:()=>void}){
        return <p><button onClick={onPick}>選択</button><button onClick={()=>fetch('/api/x',options)}>送信</button>
        <button onClick={external}>外部</button></p>}`,
    });
    const effects = flow('App').actions.flatMap((item) => item.effects);
    const request = effects.find((item) => item.type === 'api');
    expect(request?.text).toContain('/api/x');
    expect(request?.text).not.toMatch(/GET|POST/);
    expect(effects.filter((item) => item.type === 'unknown').length).toBeGreaterThanOrEqual(1);
  });
  it('emits only items that satisfy the shared contract', async () => {
    const { result } = await analyze(page);
    for (const flow of result.components)
      for (const item of [
        ...flow.texts,
        ...flow.children.map((child) => ({ kind: 'node', depth: 1, ...child })),
        ...[flow, ...flow.usages].flatMap((facts) => [
          ...facts.data,
          ...facts.conditions,
          ...facts.actions,
        ]),
      ])
        expect(componentItemSchema.safeParse(item).error).toBeUndefined();
  });
  it('keeps the requested component when imports exceed the file limit', async () => {
    const { result, flow } = await analyze(page, { maxFiles: 1 });
    expect(result.completion).toBe('partial');
    expect(flow('App').texts.length).toBeGreaterThan(0);
  });
});

it('lists wrapped components from their whole declaration', async () => {
  const code = `import {forwardRef,memo} from 'react';
export const Label = memo(({text}:{text:string}) => <b>{text}</b>);
const Input = forwardRef<HTMLButtonElement>((_props, ref) => <button ref={ref}>開く</button>);
const First = memo(() => <i>一</i>), Second = memo(() => <i>二</i>);
export default function App(){return <main><Label text="名前"/><Input/><First/><Second/></main>;}
`;
  const { result } = await analyze({ 'src/App.tsx': code });
  const lines = code.split('\n');
  const listed = (result.componentScopes?.['src/App.tsx'] ?? []).map(({ component, complete }) => {
    const { start, end } = component;
    if (!start || !end) throw new Error('Missing range');
    expect(start.line).toBe(end.line);
    expect(complete).toBe(true);
    return (lines[start.line - 1] ?? '').slice(start.column - 1, end.column - 1);
  });
  expect(listed).toContain(lines[1]);
  expect(listed).toContain(lines[2]);
  // A shared statement would include the neighbouring component.
  expect(listed).toContain('First = memo(() => <i>一</i>)');
  expect(listed).toContain('Second = memo(() => <i>二</i>)');
});

describe('context callback evidence', () => {
  const callbacks = (invoke = 'await run()', extra = '') => ({
    'src/App.tsx': `import {createContext,useContext,useMemo,useCallback} from 'react';
      import {approve,cancel} from './api';
      const Store=createContext(null);
      function useStore(){const store=useContext(Store);if(!store)throw Error();return store}
      function Controls(){
        const {accept:submit}=useStore();
        async function handle(){await submit([1])}
        return <button onClick={handle}>Run</button>
      }
      export function App(){
        const save=useCallback(async(run)=>{ ${invoke} },[]);
        const store=useMemo(()=>({accept:(ids)=>save(()=>approve(ids)),reject:()=>save(cancel)}),[]);
        return <Store value={store}>${extra}<Controls/></Store>
      }`,
    'src/api.ts': `const http={post(path,body){return fetch(path,{method:'POST',body})}};
      export function approve(ids){return http.post('/approve',ids)}
      export function cancel(){return http.post('/cancel',[])}`,
  });
  it('follows the invoked callback through a context value and a request wrapper', async () => {
    const { flow } = await analyze(callbacks());
    const effects = flow('Controls').actions[0]?.effects ?? [];
    const apis = effects.filter((e) => e.type === 'api');
    expect(apis.map((e) => e.text)).toEqual(['POST /approve']);
    expect(apis[0]).toMatchObject({ inferred: true, source: { file: 'src/api.ts' } });
    expect(apis[0]?.via?.map((step) => step.name)).toEqual(
      expect.arrayContaining(['useStore', 'accept', 'save', 'approve', 'post']),
    );
  });
  it('does not invent requests for unused, reassigned or ambiguous context callbacks', async () => {
    for (const files of [
      callbacks('return false'),
      callbacks('run=()=>false; await run()'),
      callbacks('await run()', '<Store value={store}/>'),
    ]) {
      const { flow } = await analyze(files);
      expect(flow('Controls').actions[0]?.effects.filter((e) => e.type === 'api')).toEqual([]);
    }
  });
  const fixture = (extra = '', kind = "'plus'") => ({
    'src/App.tsx': `import {createContext,useContext,useReducer,useMemo} from 'react';
    const Box=createContext(null);
    function reduceCount(count, event){switch(event.type){case 'plus':return count+1;case 'minus':return count-1}}
    function useBox(){const current=useContext(Box); return current}
    function Button({onRun:trigger}){return <button onClick={()=>trigger()}>Run</button>}
    function Controls(){const {increment:run}=useBox(); return <div><Button onRun={run}/></div>}
    export function App(){
      const [count,send]=useReducer(reduceCount,0);
      const value=useMemo(()=>({increment:()=>send({type:${kind}})}),[]);
      return <Box.Provider value={value}>${extra || '<Controls/>'}</Box.Provider>
    }`,
  });
  it('links the hook and literal dispatch to only its matching reducer case', async () => {
    const { flow } = await analyze(fixture());
    const effect = flow('Button').actions[0]?.effects[0];
    expect(effect).toMatchObject({
      inferred: true,
      type: 'call',
      source: { file: 'src/App.tsx', start: { line: 3 } },
    });
    expect(effect?.text).toContain("case 'plus'");
    expect(effect?.via?.map((step) => step.name)).toEqual(
      expect.arrayContaining(['useBox', 'Box.Provider', "send({type:'plus'})", 'reduceCount']),
    );
    expect(JSON.stringify(effect)).not.toContain('minus');
  });
  it('stops at nested providers, unknown actions and recursive callbacks', async () => {
    for (const files of [
      fixture('<Box.Provider value={value}><Controls/></Box.Provider>'),
      fixture('', 'dynamic'),
    ]) {
      const { flow } = await analyze(files);
      expect(flow('Button').actions[0]?.effects[0]?.type).toBe('unknown');
    }
    const { flow } = await analyze({
      'src/App.tsx':
        'export function App(){function again(){again()} return <button onClick={again}/> }',
    });
    expect(flow('App').actions[0]?.effects[0]?.type).toBe('unknown');
  });
});

it('resolves shadowed functions and imported aliases at exact UTF-16 token spans, excluding text and comments', async () => {
  const file = 'src/App.tsx';
  const lines = [
    "import {post as send} from './service';",
    'function save(){return 1}',
    'export function App(){',
    "\tfunction save(){ /* send() */ return send('send 🧾') }",
    '\treturn <button title="🧾 保存 save" onClick={save}>save</button>',
    '}',
  ];
  const { result } = await analyze({
    [file]: lines.join('\r\n'),
    'src/service.ts': 'export function post(){return 1}',
  });
  const edges = result.definitions?.[file] ?? [];
  expect(edges).toHaveLength(2);
  const local = edges.find((e) => e.kind === 'function');
  expect(local?.token.start).toEqual({
    line: 5,
    column: (lines[4]?.lastIndexOf('save}') ?? -1) + 1,
  });
  expect(local?.target.start?.line).toBe(4);
  const imported = edges.find((e) => e.kind === 'import');
  expect(imported?.token.start).toEqual({
    line: 4,
    column: (lines[3]?.indexOf("send('") ?? -1) + 1,
  });
  expect(imported?.target.file).toBe('src/service.ts');
  expect(imported?.target.start?.column).toBe(17);
});
it('keeps cycles finite and omits overridden props and private opening tokens', async () => {
  const { result } = await analyze({
    'src/App.tsx': `function Button({go}){return <button onClick={go}/>}
    function a(){b()} function b(){a()}
    export function App({other}){return <main><Button go={a} {...other}/>
      <button onClick={b}/><div data-private><button onClick={a}/></div></main>}`,
  });
  const edges = result.definitions?.['src/App.tsx'] ?? [];
  expect(edges.filter((e) => e.kind === 'prop')).toHaveLength(0);
  expect(edges.filter((e) => e.token.start?.line === 2)).toHaveLength(2);
  expect(edges.filter((e) => e.token.start?.line === 4)).toHaveLength(1);
});

describe('static request forwarding', () => {
  const client = `import axios from 'axios';
    class Transport {
      client;
      constructor(){const local=axios.create({baseURL:'/api'});this.client=local}
      post(url,data){return this.client.post(url,data)}
    }
    const transport=new Transport();
    export default transport;`;
  const hook = `import {useMutation} from '@tanstack/react-query';
    export function useSave(options) {
      const {onSuccess,...rest}=options;
      return useMutation({...rest,onSuccess:()=>{}})
    }`;
  const app = `import transport from './client';
    import {useSave} from './hook';
    const routes={save:'/orders'};
    function save(values){return transport.post(routes.save,values)}
    export default function App(){
      const mutation=useSave({mutationFn:save,onSuccess:()=>fetch('/not-forwarded')});
      const submit=(data)=>mutation.mutateAsync(data);
      return <form onSubmit={submit}><button>Save</button></form>
    }`;
  async function submit(source = client, wrapper = hook, entry = app) {
    const { flow } = await analyze({
      'src/App.tsx': entry,
      'src/client.ts': source,
      'src/hook.ts': wrapper,
    });
    return flow('App')
      .actions.find((a) => a.event === 'onSubmit')
      ?.effects.filter((e) => e.type === 'api');
  }
  it('infers a forwarded React Query mutation and Axios method from a local class', async () => {
    expect(await submit()).toEqual([
      expect.objectContaining({ text: 'POST /api/orders', inferred: true, payload: 'data' }),
    ]);
  });
  it('traces a hook-owned mutation via a second hook and excludes ambiguous alternatives', async () => {
    const wrapped = `import {useMutation} from '@tanstack/react-query';
      const useInner=()=>useMutation({mutationFn:()=>fetch('/saved',{method:'POST'}),onSuccess:()=>fetch('/refresh')});
      export function useSave(){return useInner()}`;
    const apis = await submit(client, wrapped, app.replace(/useSave\(\{.*\}\)/, 'useSave()'));
    expect(apis?.map((api) => api.text)).toEqual(['POST /saved', 'GET /refresh']);
    expect(
      await submit(
        client,
        wrapped.replace('return useInner()', 'if(flag)return useInner();return other()'),
      ),
    ).toEqual([]);
    expect(await submit(client, wrapped.replace('mutationFn:', '...unknown,mutationFn:'))).toEqual(
      [],
    );
  });
  it('rejects intercepted operations, overwritten options and computed paths', async () => {
    expect(await submit(client.replace('this.client.post(url', 'this.client.post(other'))).toEqual(
      [],
    );
    expect(await submit(client.replace('client;', 'client; reset(){this.client=another}'))).toEqual(
      [],
    );
    expect(await submit(client.replace("'axios'", "'other'"))).toEqual([]);
    expect(
      await submit(client, hook.replace('...rest,onSuccess', '...rest,mutationFn:other,onSuccess')),
    ).toEqual([]);
    expect(
      await submit(client, hook.replace('{onSuccess,...rest}', '{mutationFn,...rest}')),
    ).toEqual([]);
    expect(await submit(client, hook, app.replace('routes.save', 'values.url'))).toEqual([]);
    expect(
      await submit(client, hook, app.replace('function save', 'routes.save=other;function save')),
    ).toEqual([]);
  });
  it('excludes Axios error helpers from requests', async () => {
    const { flow } = await analyze({
      'src/App.tsx': `import http,{isAxiosError} from 'axios';
    export default function App(){return <button onClick={()=>{isAxiosError(error);http.isAxiosError(error);http.post('/save')}}>Save</button>}`,
    });
    expect(
      flow('App').actions.flatMap((a) =>
        a.effects.filter((e) => e.type === 'api').map((e) => e.text),
      ),
    ).toEqual(['POST /save']);
  });
});

describe('bounded named export traversal', () => {
  const modules = {
    'src/App.tsx': `import {save as commit} from './index';
      import {later} from './other';
      export function App(){return <><button onClick={commit}>Save</button><button onClick={later}>Later</button></>}`,
    'src/index.ts': `import unused from './unused';import {send} from './service';
       export {send as save,unused}; export {next as extra} from './more'`,
    'src/unused.ts': `export default function unrelated(){fetch('/unrelated')}`,
    'src/service.ts': `export function send(){fetch('/submit')}`,
    'src/other.ts': `import {extra} from './index';export function later(){extra()}`,
    'src/more.ts': `export function next(){fetch('/next')}`,
  };
  it('loads only demanded barrel edges and expands a late named import', async () => {
    const { result, flow } = await analyze(modules, { maxFiles: 5 });
    expect(result.completion).toBe('complete');
    expect(result.hashes).not.toHaveProperty('src/unused.ts');
    expect(flow('App').actions.flatMap((a) => a.effects.map((e) => e.text))).toEqual([
      'GET /submit',
      'GET /next',
    ]);
  });
  it.each(["import './unused';", "export * from './unused';", 'const init=1;'])(
    'retains broad traversal for %s',
    async (prefix) => {
      const { result } = await analyze({
        ...modules,
        'src/index.ts': prefix + modules['src/index.ts'],
      });
      expect(Object.keys(result.hashes)).toContain('src/unused.ts');
    },
  );
  it('includes every named re-export on a namespace import', async () => {
    const { result } = await analyze({
      ...modules,
      'src/App.tsx': `import * as api from './index';export function App(){return <button onClick={api.save}/>}`,
    });
    expect(Object.keys(result.hashes)).toContain('src/unused.ts');
  });
});

it('follows a named type through an alias without bringing in unrelated UI exports', async () => {
  const { result } = await analyze(
    {
      'src/App.tsx': `import {Props} from './index';export function App(p:Props){return <button/>}`,
      'src/index.ts': `import type { User } from './types';import Widget from './widget';export {Widget};type Data=User;export interface Props {data:Data}`,
      'src/widget.tsx': 'export default function Widget(){return <i/>}',
      'src/types.ts':
        "import type {Id} from './id';import type {Address} from './address';export type User={id:Id};export type Extra=Address",
      'src/id.ts': 'export type Id=number',
      'src/address.ts': 'export type Address=string',
    },
    { maxFiles: 4 },
  );
  expect(Object.keys(result.hashes).sort()).toEqual([
    'src/App.tsx',
    'src/id.ts',
    'src/index.ts',
    'src/types.ts',
  ]);
  expect(result.completion).toBe('complete');
});

it('propagates additional demand through grouped nested re-exports', async () => {
  const { result } = await analyze({
    'src/App.tsx':
      "import {first} from './all';import {run} from './later';export function App(){return <button onClick={run}>{first}</button>}",
    'src/later.ts': "import {next} from './all';export function run(){next()}",
    'src/all.ts': "export {a as first,b as next,c} from './inner'",
    'src/inner.ts': "export {a} from './a';export {b} from './b';export {c} from './c'",
    'src/a.ts': 'export const a=1',
    'src/b.ts': 'export function b(){}',
    'src/c.ts': 'export const c=3',
  });
  expect(Object.keys(result.hashes)).toContain('src/b.ts');
  expect(Object.keys(result.hashes)).not.toContain('src/c.ts');
});

describe('saved submit callbacks and nested mutation wrappers', () => {
  const source = {
    'src/App.tsx': `import {useForm} from 'react-hook-form';import {useTask} from './hooks';import {create,update} from './api';
      export function App({id}){ const form=useForm();
      const {mutate:save}=useTask({mutationFn:data=>{const unused=()=>fetch('/unused');return id?update(id,data):create(data)}});
      const submit=form.handleSubmit(values=>save(values),()=>fetch('/invalid'));
      return <form onSubmit={submit}/>}`,
    'src/hooks.ts': `import {useMutation} from '@tanstack/react-query';
      const useBase=options=>useMutation(options);export function useTask(options){const {onSuccess,...rest}=options;return useBase({...rest,onSuccess:()=>{}})}`,
    'src/api.ts':
      "import axios from 'axios';const paths={item:(key)=>`/items/${key}`,all:'/items'}; export function update(id,data){return axios.patch(paths.item(id),data)} export function create(data){return axios.post(paths.all,data)}",
  };
  it('keeps branch conditions, request sources and parameter placeholders', async () => {
    const { flow } = await analyze(source);
    const effects = flow('App').actions[0]?.effects;
    expect(effects?.map((e) => [e.text, e.when, e.source.file, e.inferred])).toEqual([
      ['PATCH /items/${key}', 'id', 'src/api.ts', true],
      ['POST /items', '!id', 'src/api.ts', true],
    ]);
    expect(effects?.[0]?.via?.map((v) => v.name)).toEqual(['save', 'update']);
  });
  it('ignores unrelated form helpers and cycles and refuses unsafe template expressions', async () => {
    for (const change of [
      { 'src/App.tsx': source['src/App.tsx'].replace('react-hook-form', 'other') },
      {
        'src/hooks.ts': source['src/hooks.ts'].replace(
          '=>useMutation(options)',
          '=>useTask(options)',
        ),
      },
    ]) {
      const { flow } = await analyze({ ...source, ...change });
      expect(flow('App').actions[0]?.effects.filter((e) => e.type === 'api')).toEqual([]);
    }
    const { flow } = await analyze({
      ...source,
      'src/api.ts': source['src/api.ts'].replace('${key}', '${readKey()}'),
    });
    expect(flow('App').actions[0]?.effects.map((e) => e.text)).not.toContain(
      'PATCH /items/${readKey()}',
    );
  });
});

it('infers GET for proven URL strings and keeps a dynamic options method unknown', async () => {
  const { flow } = await analyze({
    'src/App.tsx': `const routes={items:'/items'};
    function load(path){return fetch(path,{...(signal?{signal}:{})})}
    export function App(){return <button onClick={()=>{load('/orders');fetch(routes.items);fetch(routes.items,options)}}/>}`,
  });
  expect(flow('App').actions[0]?.effects.map((e) => e.text)).toEqual([
    'GET /orders',
    'GET /items',
    '? /items',
  ]);
});
