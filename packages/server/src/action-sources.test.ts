import { afterEach, expect, it } from 'vitest';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeScreen, screenLimits } from '@devanalyst/analyzer';
import { selectedSourceEvidence } from '@devanalyst/ai';
import { configSchema, type ComponentUsage } from '@devanalyst/core';
import { indexComponents } from './screen-view.js';
import { actionSources } from './action-sources.js';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function temporary(files: Readonly<Record<string, string>>) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'devanalyst-action-')));
  roots.push(root);
  for (const [file, code] of Object.entries(files)) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), code);
  }
  return root;
}

async function project(root: string, entries: string[]) {
  const workspaceRoot = isAbsolute(root)
    ? root
    : fileURLToPath(new URL('../../../' + root + '/', import.meta.url));
  const { source, ai } = configSchema.parse({
    source: { include: ['src/**'] },
    ai: { enabled: true, permittedPaths: ['src/**'] },
  });
  const result = await analyzeScreen(
    { workspaceRoot, source, framework: 'react-vite', limits: screenLimits },
    entries.map((file) => ({ file: 'src/' + file + '.tsx', start: null, end: null })),
  );
  const index = indexComponents(result);
  function select(name: string, parent: string, handler: string) {
    const flow = result.components.find((c) => c.reference.name === name);
    const usage = flow?.usages.find((u) => u.parent.name === parent);
    const control = usage?.controls?.find((c) => c.action?.handler.includes(handler));
    if (!usage || !control) throw Error('Missing selected action');
    const locate = (mount?: ComponentUsage) =>
      actionSources(result, index, control.source, {
        ancestors: mount ? [mount.parent] : [],
        instance: null,
      });
    const sources =
      locate(usage)?.ranges.map((source) => ({
        source,
        revision: result.hashes[source.file] ?? '',
      })) ?? [];
    const read = (permittedPaths = ai.permittedPaths) =>
      selectedSourceEvidence(
        { workspaceRoot, source, ai: { ...ai, permittedPaths } },
        sources,
        new AbortController().signal,
      );
    const code = async () => (await read()).map((f) => f.evidence?.code).join('\n');
    return { sources, locate, read, code, policy: { workspaceRoot, source, ai } };
  }
  return select;
}

it('resolves the selected mount first and keeps both layouts tied to the same reducer branch', async () => {
  const select = await project('examples/react-ja', ['pages/ProductListPage']);
  for (const parent of ['ProductCard', 'ProductResults']) {
    const selected = select('AddToCartButton', parent, 'handleAdd');
    expect(selected.locate()).toBeUndefined();
    const excerpts = await selected.read();
    expect(excerpts[1]?.evidence?.source.file).toContain(parent + '.tsx');
    const code = excerpts.map((f) => f.evidence?.code).join('\n');
    for (const fragment of [
      'onAdd: handleAdd',
      'useProductCatalog()',
      'useCart()',
      'CartContext.Provider',
      "dispatch({ type: 'add'",
      "case 'add'",
      '<ProductCard',
      "view === 'table'",
    ])
      expect(code).toContain(fragment);
    expect(code).not.toMatch(/case 'clear'|case 'remove'/);
  }
});

it('follows coupon state and separates confirmation from the opening and cancelling actions', async () => {
  const select = await project('examples/react-ja', ['pages/CartPage']);
  const coupon = await select('CouponForm', 'CartPage', 'handleApplyCoupon').code();
  for (const fragment of ['findCoupon', '404', 'setCoupon(found)', 'calculateTotals', 'catch'])
    expect(coupon).toContain(fragment);
  expect(coupon).not.toContain('createOrder(');
  const open = await select('CheckoutSummary', 'CartPage', 'onCheckout').code();
  const cancel = await select('ConfirmDialog', 'CartPage', 'onCancel').code();
  expect(open).toContain('setConfirming(true)');
  expect(open).toContain('<ConfirmDialog');
  expect(cancel).toContain('setConfirming(false)');
  expect(open + cancel).not.toMatch(/createOrder\(|http\.post/);
  const confirm = await select('ConfirmDialog', 'CartPage', 'onConfirm').code();
  for (const fragment of ['createOrder(', 'http.post', 'navigate(', 'clear()'])
    expect(confirm).toContain(fragment);
});

it('matches the guarded menu and route without borrowing a different action', async () => {
  const select = await project('examples/react-ja', [
    'pages/OrderListPage',
    'layouts/Sidebar',
    'App',
  ]);
  const ship = await select('OrderActions', 'OrderTable', "'ship'").code();
  for (const fragment of [
    "role === 'admin'",
    'to="/reports"',
    'path="reports"',
    'user.role !== role',
    'Navigate to="/"',
  ])
    expect(ship).toContain(fragment);
  expect(ship).not.toContain('http.patch');
  const cancel = await select('OrderActions', 'OrderTable', "'cancel'").code();
  expect(cancel).not.toContain('path="reports"');
});

it('enforces file grants, revision checks and cancellation independently of source editing', async () => {
  const select = await project('tests/fixtures/react-orders', ['App']);
  const { read, code, policy, sources } = select('BulkActions', 'Home', 'onApprove');
  expect(policy.ai.editSource).toBe(false);
  const approval = await code();
  for (const fragment of [
    "role === 'reviewer'",
    'selected.length > 0',
    'selected.every',
    '!busy',
    'execute(',
    'saveOrder(',
    '/api/react-orders',
  ])
    expect(approval).toContain(fragment);
  const detail = await select('OrderRow', 'OrderTable', 'onOpen').code();
  expect(detail).toContain('onOpen={setEditing}');
  expect(detail).toContain('<OrderDrawer');
  expect(detail).not.toContain('saveOrder(');
  expect(
    (await read(['src/components/**'])).every((f) =>
      f.evidence?.source.file.startsWith('src/components/'),
    ),
  ).toBe(true);
  expect(await read(['src/App.tsx'])).toEqual([]);
  await expect(
    selectedSourceEvidence(
      policy,
      sources.map((item) => ({ ...item, revision: '0'.repeat(64) })),
      new AbortController().signal,
    ),
  ).rejects.toMatchObject({ code: 'SOURCE_CHANGED' });
  await expect(selectedSourceEvidence(policy, sources, AbortSignal.abort())).rejects.toMatchObject({
    code: 'CANCELLED',
  });
});

it('follows a handler that a shared button receives through a spread to its own caller', async () => {
  const root = await temporary({
    'src/BaseButton.tsx': `import {Button} from 'antd';
export function BaseButton({children,buttonType,...props}){
  return <Button className={buttonType} {...props}>{children}</Button>;
}`,
    'src/AddressSearch.tsx': `import {BaseButton} from './BaseButton';
export function AddressSearch({code}){
  const search = async () => { await fetch('/api/postal/' + code); };
  return <section><BaseButton buttonType="outline" onClick={() => search()}>住所検索</BaseButton></section>;
}`,
    'src/DraftActions.tsx': `import {BaseButton} from './BaseButton';
export function DraftActions({id}){
  const discard = async () => { await fetch('/api/drafts/' + id, {method:'DELETE'}); };
  return <section><BaseButton onClick={() => discard()}>下書き削除</BaseButton></section>;
}`,
    'src/App.tsx': `import {AddressSearch} from './AddressSearch';import {DraftActions} from './DraftActions';
export function App(){return <main><AddressSearch code="1"/><DraftActions id="2"/></main>}`,
  });
  const select = await project(root, ['App']);
  const search = select('BaseButton', 'AddressSearch', 'search()');
  const excerpts = await search.read();
  expect(excerpts[0]?.evidence?.source.file).toBe('src/BaseButton.tsx');
  expect(excerpts[1]?.evidence?.source.file).toBe('src/AddressSearch.tsx');
  expect(excerpts[1]?.evidence?.code).toContain('buttonType="outline"');
  const code = await search.code();
  expect(code).toContain("fetch('/api/postal/' + code)");
  expect(code).not.toContain('/api/drafts/');
  expect(await select('BaseButton', 'DraftActions', 'discard()').code()).toContain('/api/drafts/');
  // Two callers and no position on the page: neither handler can be claimed.
  expect(search.locate()).toBeUndefined();
});
