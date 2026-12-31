import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { TraceMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { instrumentReactSource } from './instrumentation.js';
const instrument = (code: string, file = 'src/App.tsx') =>
  instrumentReactSource(code, file, '/__devanalyst/mapping-runtime.js');
describe('React compile-time source instrumentation', () => {
  it('locates the complete JSX range and lexical owner using one-based coordinates', () => {
    const code = 'export function App(){\n  return <button title="ok">Save</button>;\n}';
    const result = instrument(code);
    expect(result.manifest.sites).toHaveLength(1);
    expect(result.manifest.sites[0]).toMatchObject({
      tag: 'button',
      source: { file: 'src/App.tsx', start: { line: 2, column: 10 }, end: { line: 2, column: 42 } },
      component: { name: 'App' },
    });
    expect(result.code).toContain('ref={__devanalystBinding.ref(0)}');
    expect(result.code).not.toContain('data-devanalyst');
  });
  it.each([
    ['fragment', 'export const App=()=> <><span/><button/></>', ['span', 'button']],
    ['conditional', 'export const App=()=>ok ? <a/> : <button/>', ['a', 'button']],
    [
      'list',
      'export const App=()=> <ul>{xs.map(x=><li key={x.id}>{x.name}</li>)}</ul>',
      ['ul', 'li'],
    ],
    [
      'nested',
      'function App(){function Inner(){return <b/>}return <main><Inner/></main>}',
      ['b', 'main'],
    ],
    ['memo', 'export const App=memo(()=> <button/>);', ['button']],
    ['class', 'class App extends Component {render(){return <div/>}}', ['div']],
    [
      'SVG',
      'const App=()=> <svg><linearGradient/><path/></svg>',
      ['svg', 'linearGradient', 'path'],
    ],
    ['anonymous default', 'export default ()=> <button/>', ['button']],
  ])(
    'instruments %s without wrappers, component props, key or children rewrites',
    (_name, code, tags) => {
      const result = instrument(code);
      expect(result.manifest.sites.map((site) => site.tag)).toEqual(tags);
      expect(
        result.code.replace(/ ref=\{__devanalystBinding.ref\(\d+\)\}/g, '').endsWith(code),
      ).toBe(true);
    },
  );
  it('keeps identifiers stable over whitespace and text edits but changes content revision', () => {
    const first = instrument('const App=()=> <button>A</button>');
    const next = instrument('\n\nconst App = () => <button>B</button>');
    expect(first.manifest.moduleId).toBe(next.manifest.moduleId);
    expect(first.manifest.sites[0]?.id).toBe(next.manifest.sites[0]?.id);
    expect(first.manifest.sites[0]?.component?.id).toBe(next.manifest.sites[0]?.component?.id);
    expect(first.manifest.revision).not.toBe(next.manifest.revision);
    expect(
      instrument('const App=()=> <button>A</button>', 'ui/App.tsx').manifest.moduleId,
    ).not.toBe(first.manifest.moduleId);
  });
  it('distinguishes same-tag sites and nested component identities', () => {
    const result = instrument(
      'function App(){function Inner(){return <button/>}return <><button/><button/><Inner/></>}',
    );
    expect(new Set(result.manifest.sites.map((site) => site.id)).size).toBe(3);
    expect(result.manifest.sites.map((site) => site.component?.name)).toEqual([
      'App.Inner',
      'App',
      'App',
    ]);
  });
  it.each([
    ['<button ref="legacy"/>', 'EXISTING_REF'],
    ['<button ref={first} ref={second}/>', 'EXISTING_REF'],
    ['<custom-button/>', 'CUSTOM_ELEMENT'],
    ['cloneElement(<button/>)', 'DYNAMIC_ELEMENT_REWRITE'],
    ['createElement("button")', 'DYNAMIC_ELEMENT_REWRITE'],
  ])('leaves unsafe JSX %s unchanged and reports a diagnostic', (jsx, diagnostic) => {
    const code = `export const App=()=>${jsx}`;
    const result = instrument(code);
    expect(result.code).toBe(code);
    expect(result.map).toBeNull();
    expect(result.diagnostics.map((item) => item.code)).toContain(diagnostic);
  });
  it('composes the mapping ref with an existing ref instead of replacing it', () => {
    const result = instrument('export const App=()=> <button id="a" ref={nativeRef}>Save</button>');
    expect(result.manifest.sites).toHaveLength(1);
    expect(result.code).toContain('ref={__devanalystBinding.ref(0, (nativeRef))}');
    expect(result.code).not.toContain('ref={__devanalystBinding.ref(0)}');
    expect(result.diagnostics).toEqual([]);
  });
  it('keeps a comma expression as one argument when composing', () => {
    const result = instrument('export const App=()=> <button ref={(a, b)}/>');
    expect(result.code).toContain('ref={__devanalystBinding.ref(0, ((a, b)))}');
  });
  it('maps an element with spread props and lets a ref inside the spread keep working', () => {
    const result = instrument(
      'export const App=(props)=> <button {...props} {...more} title="x"/>',
    );
    expect(result.manifest.sites).toHaveLength(1);
    expect(result.code).toContain('{...__devanalystBinding.keep(props, true)}');
    expect(result.code).toContain('{...__devanalystBinding.keep(more)}');
    // After every attribute, so it is the ref that React uses, composed with the spread's own.
    expect(result.code).toContain(
      'title="x" ref={__devanalystBinding.ref(0, __devanalystBinding.take())}/>',
    );
    expect(result.diagnostics).toEqual([]);
  });
  it.each(['<button {...p} ref={mine}/>', '<button ref={mine} {...p}/>'])(
    'composes the explicit ref of %s and leaves the spread alone',
    (jsx) => {
      const result = instrument(`export const App=(p)=> ${jsx}`);
      expect(result.code).toContain('{...p}');
      expect(result.code).toContain('ref={__devanalystBinding.ref(0, (mine))}');
      expect(result.code).not.toContain('keep(');
    },
  );
  it('does not map component boundaries, dynamic tag names, imperative DOM or invalid JSX', () => {
    for (const code of [
      'export const App=()=> <UI.Button/>',
      'const node=document.createElement("button")',
      'const App=()=> <div>',
    ])
      expect(instrument(code).manifest.sites).toHaveLength(0);
    expect(instrument('const App=()=> <div>').diagnostics[0]?.code).toBe('PARSE_ERROR');
  });
  it.each([
    ['src/App.tsx', 'const App=()=> <div>'],
    ['src/App.tsx', 'const App=()=> <div></span>'],
    ['src/App.tsx', 'const App=()=> <div>{</div>'],
    ['src/App.tsx', 'const App=()=> <a b=></a>'],
    ['src/App.tsx', 'export function App( { return <p/> }'],
    ['src/App.tsx', 'const x: number = 1; export const App=()=> <p>{x}</p>'],
    ['src/App.jsx', 'const x: number = 1; export const App=()=> <p>{x}</p>'],
    ['src/App.jsx', 'export const App=()=> <p>ok</p>'],
    ['src/App.tsx', 'enum E { A } export const App=()=> <p>{E.A}</p>'],
  ])('reports the same syntax errors as ts.transpileModule for %s: %s', (file, code) => {
    const reference = ts
      .transpileModule(code, {
        fileName: file,
        reportDiagnostics: true,
        compilerOptions: { jsx: ts.JsxEmit.Preserve, target: ts.ScriptTarget.ES2022 },
      })
      .diagnostics?.some((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
    expect(instrument(code, file).diagnostics.some((item) => item.code === 'PARSE_ERROR')).toBe(
      Boolean(reference),
    );
  });
  it('preserves directives, avoids identifier capture and retains expression evaluation order', () => {
    const result = instrument(
      '"use strict";\nconst __devanalystBinding=1;const __devanalystRegister=2;export const App=()=> <button a={first()} b={second()}/>',
    );
    expect(result.code.startsWith('"use strict";')).toBe(true);
    expect(result.code).toContain('const __devanalystBinding_=');
    expect(result.code).toContain('registerSourceModule as __devanalystRegister_');
    expect(result.code).toContain('a={first()} b={second()}');
  });
  it('maps unchanged expression positions back through the high-resolution source map', () => {
    const code = 'export function App(){\n return <button onClick={()=>explode()}>保存</button>\n}';
    const result = instrument(code);
    if (!result.map) throw new Error('Missing map');
    const position = result.code.indexOf('explode()');
    const prefix = result.code.slice(0, position).split('\n');
    const original = originalPositionFor(new TraceMap(result.map), {
      line: prefix.length,
      column: prefix.at(-1)?.length ?? 0,
    });
    const before = code.slice(0, code.indexOf('explode()')).split('\n');
    expect(original).toMatchObject({
      source: 'src/App.tsx',
      line: before.length,
      column: before.at(-1)?.length,
    });
    expect(result.map.sourcesContent).toEqual([code]);
  });
  it('bounds work and rejects non-workspace paths and arbitrary runtime imports', () => {
    expect(instrument(' '.repeat(256 * 1024 + 1)).diagnostics[0]?.code).toBe('LIMIT_EXCEEDED');
    expect(() => instrument('<div/>', '../outside.tsx')).toThrow();
    expect(() => instrumentReactSource('<div/>', 'src/a.tsx', 'https://outside/evil.js')).toThrow();
  });
});

it('does not invent a component for JSX constants and bounds skip diagnostics', () => {
  expect(instrument('const Template = <button/>').manifest.sites[0]?.component).toBeNull();
  const result = instrument('const App=()=> <>' + '<button ref="legacy"/>'.repeat(101) + '</>');
  expect(result.diagnostics).toEqual([{ code: 'LIMIT_EXCEEDED', source: null }]);
  expect(result.manifest.sites).toEqual([]);
});

describe('Ant Design button provenance', () => {
  it('maps a named alias with forwarded props and composes a supplied ref', () => {
    const code = `import { Button as Save } from 'antd';
      export function Controls(props){return <><Save {...props}/><Save ref={props.inner}/></>}`;
    const result = instrument(code);
    expect(result.manifest.sites.map((s) => [s.tag, s.component?.name])).toEqual([
      ['button', 'Controls'],
      ['button', 'Controls'],
    ]);
    expect(result.code).toContain('.keep(props, true)');
    expect(result.code).toContain('.ref(1, (props.inner))');
    expect(result.manifest.sites[0]?.source.start?.column).toBe(
      (code.split('\n')[1] ?? '').indexOf('<Save') + 1,
    );
  });
  it('maps a select to its root element and keeps forwarded and explicit refs', () => {
    const code = `import { Select as Pick } from 'antd';import Plain from 'antd/es/select';
      export function Controls(props){return <div><Pick {...props} options={[]}/><Plain ref={props.inner}/></div>}`;
    const result = instrument(code);
    expect(result.manifest.sites.map((s) => s.tag)).toEqual(['div', 'div', 'div']);
    expect(result.code).toContain('.keep(props, true)');
    expect(result.code).toContain('.ref(2, (props.inner))');
  });
  it.each([
    ['<Select<string> value="a"/>', '<Select<string> ref={__devanalystBinding.ref(0)} value="a"/>'],
    ['<Select<string>/>', '<Select<string> ref={__devanalystBinding.ref(0)}/>'],
    [
      '<Select<Map<string, A | null>>\n  value={a}></Select>',
      '<Select<Map<string, A | null>> ref={__devanalystBinding.ref(0)}\n  value={a}></Select>',
    ],
    ['<Select<string> {...props}/>', '<Select<string> {...__devanalystBinding.keep(props, true)}'],
    ['<Select<string> ref={own}/>', '<Select<string> ref={__devanalystBinding.ref(0, (own))}/>'],
  ])('keeps type arguments next to the tag: %s', (jsx, expected) => {
    const result = instrument(`import { Select } from 'antd';export const App=(props)=> ${jsx};`);
    expect(result.manifest.sites.map((site) => site.tag)).toEqual(['div']);
    expect(result.code).toContain(expected);
    // The next compiler in the pipeline must still be able to read the module.
    expect(
      ts.transpileModule(result.code, {
        fileName: 'App.tsx',
        reportDiagnostics: true,
        compilerOptions: { jsx: ts.JsxEmit.Preserve },
      }).diagnostics,
    ).toEqual([]);
  });
  it.each([
    "import { Button } from 'other';const App=()=> <Button/>",
    "import type { Button } from 'antd';const App=()=> <Button/>",
    "import { Button } from 'antd';function Row({Button}){return <Button/>}",
    "import { Button } from 'antd';const App=()=> <Button href='/go'/>",
    "import { Button } from 'antd';const App=()=> <Button.Group/>",
    "import { Select } from 'other';const App=()=> <Select/>",
    "import { Select } from 'antd';const App=()=> <Select.Option/>",
    "import { Select } from 'antd';function Row({Select}){return <Select/>}",
  ])('skips unsafe or non-button uses: %s', (code) =>
    expect(instrument(code).manifest.sites).toEqual([]),
  );
});
