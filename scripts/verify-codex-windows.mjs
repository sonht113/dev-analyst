import { mkdtemp, rm, mkdir, writeFile, readdir } from 'node:fs/promises';
// Standalone verification process. Only use a trusted local native CLI.
import { mock } from 'node:test';
import process from 'node:process';
import { join, isAbsolute, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { createServer } from 'node:http';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import assert from 'node:assert/strict';
const [, , executable = 'codex', ...extra] = process.argv;
assert.equal(process.platform, 'win32');
assert.equal(process.arch, 'x64');
assert.ok(
  !extra.length && (executable === 'codex' || isAbsolute(executable)),
  'Pass one absolute codex.exe path or use PATH',
);
const root = await mkdtemp(join(tmpdir(), 'devanalyst-offline-sample-'));
const workspace = join(root, 'project'),
  home = join(root, 'session');
let requests = 0;
const spawn = childProcess.spawn;
const server = createServer(serve);
try {
  await mkdir(workspace);
  await mkdir(home);
  process.env['USERPROFILE'] = root;
  process.env['CODEX_HOME'] = home;
  process.env['TEMP'] = root;
  await writeFile(join(home, 'auth.json'), '{"fixture":true}');
  await new Promise((resolve, reject) =>
    server.once('error', reject).listen(0, '127.0.0.1', () => resolve(undefined)),
  );
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const port = address.port;
  /**
   * @param {string} cmd
   * @param {readonly string[]} original
   * @param {import('node:child_process').SpawnOptions} options
   */
  function redirect(cmd, original, options) {
    const args = [...original];
    assert.ok(args[0]);
    // Keep the product sandbox and protocol intact. Only redirect the model transport in this process.
    if (basename(cmd) === 'isolate.exe') {
      assert.equal(options.env?.['DEVANALYST_LOGIN'], join(home, 'auth.json'));
      assert.ok(['--version', 'exec', 'login', '--no-daemon'].includes(args[0]));
    } else assert.equal(basename(cmd), 'csc.exe');
    if (args[0] === '--no-daemon' && args[1] === 'exec') {
      assert.equal(args.at(-1), '-');
      args.splice(
        -1,
        0,
        '-c',
        'model_provider="fixture"',
        '-c',
        'model_providers.fixture={name="fixture",wire_api="responses",base_url="http://127.0.0.1:' +
          port +
          '/v1"}',
      );
    }
    return spawn(cmd, args, options);
  }
  mock.method(childProcess, 'spawn', redirect);
  syncBuiltinESMExports();
  const { createCodexProvider } = await import('@devanalyst/ai');
  const p = createCodexProvider({
    executable,
    workspaceRoot: workspace,
    ai: {
      enabled: true,
      provider: 'codex',
      permittedPaths: ['src/**'],
      translateRuntimeText: true,
    },
    retries: 0,
    model: 'gpt-6.3-astra',
  });
  const ready = await p.checkReadiness();
  assert.equal(ready.nonInteractive, 'unverified', ready.error?.code);
  assert.equal(requests, 0);
  const probe = await p.checkReadiness({ probe: true });
  assert.equal(probe.nonInteractive, 'ready', probe.error?.code);
  assert.equal(probe.diagnostics?.cache.capabilities, 'reused');
  assert.equal(requests, 1);
  const result = await p.translate({
    requestId: 'hello',
    texts: [{ id: 'hello', text: '\u3053\u3093\u306b\u3061\u306f' }],
    runtime: true,
    language: 'vi',
    sourceHashes: {},
  });
  assert.equal(requests, 2);
  assert.deepEqual(result.translations, [{ id: 'hello', text: 'Xin ch\u00e0o' }]);
  assert.deepEqual((await readdir(root)).sort(), ['project', 'session']);
  process.stdout.write(
    'Windows Codex ' +
      ready.version +
      ' passed discovery, synthetic probe, translation and cleanup on loopback.\n',
  );
} finally {
  mock.restoreAll();
  syncBuiltinESMExports();
  server.close();
  server.closeAllConnections();
  await rm(root, { recursive: true, force: true, maxRetries: 3 });
}
/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 */
function serve(req, res) {
  req.resume();
  if (req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"models":[]}');
    return;
  }
  requests++;
  const item = {
    type: 'message',
    id: 'msg_1',
    role: 'assistant',
    phase: 'final_answer',
    content: [
      {
        type: 'output_text',
        text: JSON.stringify({
          language: 'vi',
          translations: [{ id: 't1', text: 'Xin ch\u00e0o' }],
        }),
      },
    ],
  };
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  for (const ev of [
    { type: 'response.created', response: { id: 'r_1' } },
    { type: 'response.output_item.added', output_index: 0, item: { ...item, content: [] } },
    { type: 'response.output_item.done', output_index: 0, item },
    {
      type: 'response.completed',
      response: {
        id: 'r_1',
        output: [item],
        usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
      },
    },
  ])
    res.write('event: ' + ev.type + '\ndata: ' + JSON.stringify(ev) + '\n\n');
  res.end();
}
