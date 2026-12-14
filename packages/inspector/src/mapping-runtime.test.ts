import { describe, expect, it } from 'vitest';
import { createMappingRegistry } from './mapping-runtime.js';
import type { SourceModuleManifest } from '@sonht113/core';
const fixture = (revision = 'b'.repeat(64)): SourceModuleManifest => ({
  version: 1,
  moduleId: 'a'.repeat(64),
  revision,
  sites: [
    {
      id: 'c'.repeat(64),
      tag: 'button',
      source: { file: 'src/App.tsx', start: { line: 2, column: 10 }, end: { line: 2, column: 19 } },
      component: {
        id: 'd'.repeat(64),
        name: 'App',
        source: { file: 'src/App.tsx', start: { line: 1, column: 1 }, end: { line: 3, column: 2 } },
      },
    },
  ],
});
const element = (localName = 'button') => ({ nodeType: 1, localName, isConnected: true });
describe('committed DOM provenance registry', () => {
  it('verifies the actual ref-bound node, never attributes, selectors, ancestors or clones', () => {
    const registry = createMappingRegistry(),
      node = element();
    registry.register(fixture()).ref(0)(node);
    expect(registry.resolve(node)).toMatchObject({
      status: 'VERIFIED',
      source: { file: 'src/App.tsx' },
      component: { name: 'App' },
      strategy: 'compile-time-ref-v1',
    });
    expect(registry.resolve(element())).toMatchObject({
      status: 'UNKNOWN',
      reason: 'NOT_INSTRUMENTED',
      source: null,
    });
  });
  it('separates repeated instances without collecting keys or props and preserves identity through ref replacement', () => {
    const registry = createMappingRegistry(),
      module = registry.register(fixture()),
      a = element(),
      b = element();
    const ref = module.ref(0);
    ref(a);
    module.ref(0)(b);
    const first = registry.resolve(a),
      second = registry.resolve(b);
    if (first.status !== 'VERIFIED' || second.status !== 'VERIFIED')
      throw new Error('Missing mapping');
    expect(first.elementId).toBe(second.elementId);
    expect(first.runtimeId).not.toBe(second.runtimeId);
    ref(null);
    expect(registry.resolve(a).status).toBe('UNKNOWN');
    module.ref(0)(a);
    expect(registry.resolve(a).runtimeId).toBe(first.runtimeId);
  });
  it('cleans ref detach, tolerates StrictMode setup/cleanup and does not return a React cleanup function', () => {
    const registry = createMappingRegistry(),
      node = element(),
      ref = registry.register(fixture()).ref(0);
    expect(ref(node)).toBeUndefined();
    ref(null);
    ref(node);
    expect(registry.resolve(node).status).toBe('VERIFIED');
    ref(null);
    expect(registry.resolve(node).status).toBe('UNKNOWN');
  });
  it('invalidates old revisions and prevents an old disposal from invalidating a new module', () => {
    const registry = createMappingRegistry(),
      node = element(),
      old = registry.register(fixture());
    old.ref(0)(node);
    old.invalidate();
    expect(registry.resolve(node)).toMatchObject({ status: 'UNKNOWN', reason: 'STALE_SOURCE' });
    const next = registry.register(fixture('e'.repeat(64)));
    next.ref(0)(node);
    old.invalidate();
    expect(registry.resolve(node).status).toBe('VERIFIED');
  });
  it('never certifies multiple active owners or one ref reused across simultaneous nodes', () => {
    const registry = createMappingRegistry(),
      module = registry.register(fixture()),
      node = element();
    module.ref(0)(node);
    module.ref(0)(node);
    expect(registry.resolve(node)).toMatchObject({
      status: 'UNKNOWN',
      reason: 'AMBIGUOUS_BINDING',
    });
    const a = element(),
      b = element(),
      shared = module.ref(0);
    shared(a);
    shared(b);
    expect(registry.resolve(a).status).toBe('UNKNOWN');
    expect(registry.resolve(b).status).toBe('UNKNOWN');
  });
  it('rejects detached nodes and tag mismatches', () => {
    const registry = createMappingRegistry(),
      module = registry.register(fixture()),
      node = element('a');
    module.ref(0)(node);
    expect(registry.resolve(node)).toMatchObject({ status: 'UNKNOWN', reason: 'TAG_MISMATCH' });
    node.isConnected = false;
    expect(registry.resolve(node)).toMatchObject({ status: 'UNKNOWN', reason: 'DETACHED_ELEMENT' });
  });
  it.each([
    {},
    null,
    { ...fixture(), version: 2 },
    {
      ...fixture(),
      sites: [
        {
          ...fixture().sites[0],
          source: {
            file: '/private/source.tsx',
            start: { line: 1, column: 1 },
            end: { line: 1, column: 2 },
          },
        },
      ],
    },
    {
      ...fixture(),
      sites: [
        {
          ...fixture().sites[0],
          source: {
            file: 'src/App.tsx',
            start: { line: 0, column: 1 },
            end: { line: 1, column: 2 },
          },
        },
      ],
    },
  ])('rejects malformed manifests without affecting the host', (value) => {
    const registry = createMappingRegistry(),
      node = element();
    expect(() => registry.register(value).ref(0)(node)).not.toThrow();
    expect(registry.resolve(node).status).toBe('UNKNOWN');
  });
  it('does not expose mutable source records through caller inputs or result snapshots', () => {
    const registry = createMappingRegistry(),
      manifest = fixture(),
      node = element();
    registry.register(manifest).ref(0)(node);
    Reflect.set(manifest.sites[0]?.source ?? {}, 'file', 'src/wrong.tsx');
    const snapshot = registry.resolve(node);
    if (snapshot.status !== 'VERIFIED') throw new Error('Missing mapping');
    Reflect.set(snapshot.source, 'file', 'src/wrong.tsx');
    expect(registry.resolve(node)).toMatchObject({ source: { file: 'src/App.tsx' } });
  });
});

it('ignores invalidation for other generations and exposes stale evidence immediately for the matching generation', () => {
  const registry = createMappingRegistry(),
    node = element();
  const initial = fixture(),
    module = registry.register(initial);
  module.ref(0)(node);
  module.invalidateSource({ moduleId: initial.moduleId, revision: 'f'.repeat(64) });
  expect(registry.resolve(node).status).toBe('VERIFIED');
  module.invalidateSource({ moduleId: initial.moduleId, revision: initial.revision });
  expect(registry.resolve(node)).toMatchObject({
    status: 'UNKNOWN',
    reason: 'STALE_SOURCE',
    source: null,
  });
});

describe('component boundaries', () => {
  type Node = ReturnType<typeof element> & {
    parentElement: Node | null;
    getRootNode: () => object;
  };
  const id = (character: string) => character.repeat(64);
  const identity = (key: string, name: string) => ({
    id: id(key),
    name,
    source: { file: 'src/App.tsx', start: { line: 1, column: 1 }, end: { line: 99, column: 1 } },
  });
  const home = identity('1', 'Home'),
    card = identity('2', 'Card'),
    tree = identity('3', 'Tree');
  const site = (
    key: string,
    tag: string,
    component: typeof home | null,
    start: number,
    end: number,
  ) => ({
    id: id(key),
    tag,
    component,
    source: {
      file: 'src/App.tsx',
      start: { line: start, column: 1 },
      end: { line: end, column: 1 },
    },
  });
  // Home: <main><Card><p/></Card></main>, Card: <div>{children}</div>, Tree: <li><ul><Tree/></ul></li>
  const manifest: SourceModuleManifest = {
    version: 1,
    moduleId: id('a'),
    revision: id('b'),
    sites: [
      site('4', 'main', home, 1, 10),
      site('5', 'p', home, 3, 4),
      site('6', 'div', card, 20, 22),
      site('7', 'li', tree, 30, 40),
      site('8', 'ul', tree, 32, 35),
      site('9', 'h1', null, 50, 51),
    ],
  };
  function setup() {
    const registry = createMappingRegistry(),
      module = registry.register(manifest);
    const node = (tag: string, parent: Node | null, index?: number): Node => {
      const value: Node = { ...element(tag), parentElement: parent, getRootNode: () => ({}) };
      if (index !== undefined) module.ref(index)(value);
      return value;
    };
    const boundary = (value: Node) => registry.component(value as unknown as Element);
    return { module, node, boundary };
  }
  it('finds the component root through another component that only wraps its children', () => {
    const { node, boundary } = setup();
    const main = node('main', null, 0),
      wrapper = node('div', main, 2),
      text = node('p', wrapper, 1);
    expect(boundary(text)).toEqual({ element: main, component: home });
    expect(boundary(wrapper)).toEqual({ element: wrapper, component: card });
  });
  it('attributes unmapped library output to the nearest mapped owner', () => {
    const { node, boundary } = setup();
    const main = node('main', null, 0),
      library = node('button', node('span', main));
    expect(boundary(library)).toEqual({ element: main, component: home });
    expect(boundary(node('button', null))).toBeNull();
  });
  it('keeps nested instances of a recursive component separate', () => {
    const { node, boundary } = setup();
    const outer = node('li', null, 3),
      list = node('ul', outer, 4),
      inner = node('li', list, 3);
    expect(boundary(inner)?.element).toBe(inner);
    expect(boundary(list)?.element).toBe(outer);
  });
  it('uses the topmost owned element when a portal detaches JSX from its component root', () => {
    const { node, boundary } = setup();
    const portal = node('p', node('body', null), 1);
    expect(boundary(portal)).toEqual({ element: portal, component: home });
  });
  it('claims no component for module-level JSX or invalidated sources', () => {
    const { module, node, boundary } = setup();
    const main = node('main', null, 0);
    expect(boundary(node('h1', main, 5))).toBeNull();
    module.invalidate();
    expect(boundary(main)).toBeNull();
  });
});
