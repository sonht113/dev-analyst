import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { buildVitestDraft, createWorkerAnalyzer } from '@devanalyst/analyzer';

interface Run {
  testResults: {
    name: string;
    assertionResults: { title: string; status: string; failureMessages: string[] }[];
  }[];
}
it('executes a controlled Vitest draft against the original, three mutants and the PM expectation', async () => {
  const root = await mkdtemp(resolve('tests/fixtures/.unit-test-draft-'));
  const worker = createWorkerAnalyzer({ workspaceRoot: root, source: { include: ['src/**'] } });
  try {
    const base = resolve('apps/playground-react/src/entities/order');
    const original = await readFile(join(base, 'selectors.ts'), 'utf8');
    const model = await readFile(join(base, 'model.ts'), 'utf8');
    async function fixture(dir: string, code: string) {
      await mkdir(join(root, dir));
      await writeFile(join(root, dir, 'selectors.ts'), code);
      await writeFile(join(root, dir, 'model.ts'), model);
    }
    await fixture('src', original);
    const reference = { file: 'src/selectors.ts', start: { line: 9, column: 17 }, end: null };
    const { targets, plan } = await worker.testTargets([reference], undefined, true);
    const target = targets.find((t) => t.name === 'activeRevenue');
    if (!target || !plan) throw Error('Missing activeRevenue plan');
    const cases = plan.cases.slice(0, 4);
    expect(cases.map((c) => c.expected)).toEqual([0, 0, 250, 280]);
    const rows = cases.map((c, i) => ({
      id: 'R' + (i + 1),
      input: c.input,
      expected: JSON.stringify(c.expected),
    }));
    const names = {
      suite: 'Revenue',
      cases: rows.map(({ id }) => ({ id, title: 'Reviewed revenue' })),
    };
    const subject = { ...target, id: randomUUID(), via: [reference] };
    const baseline = buildVitestDraft(subject, rows, names);
    const conflict = buildVitestDraft(
      subject,
      rows.map((row) => (row.id === 'R3' ? { ...row, expected: '50' } : row)),
      names,
    );
    const filter = "order.status !== 'cancelled'";
    const variants = {
      original,
      cancelled: original.replace(filter, 'true'),
      quantity: original.replace('order.quantity * order.unitPrice', 'order.unitPrice'),
      pending: original.replace(filter, filter + " && order.status !== 'pending'"),
      conflict: original,
    };
    for (const [dir, code] of Object.entries(variants)) {
      await fixture(dir, code);
      await writeFile(
        join(root, dir, 'selectors.test.ts'),
        dir === 'conflict' ? conflict.code : baseline.code,
      );
    }
    const config = join(root, 'vitest.config.mjs');
    const output = join(root, 'report.json');
    await writeFile(config, "export default {test:{include:['*/selectors.test.ts']}};");
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST')),
    );
    // Deliberate failures run only in this isolated fixture. Check each individual result below.
    const exit = await new Promise((resolveExit) =>
      execFile(
        process.execPath,
        [
          resolve('node_modules/vitest/vitest.mjs'),
          'run',
          '--root',
          root,
          '--config',
          config,
          '--reporter=json',
          '--outputFile',
          output,
          '--maxWorkers=1',
        ],
        { cwd: root, env, windowsHide: true, timeout: 30000 },
        (error) => resolveExit(error?.code),
      ),
    );
    expect(exit).toBe(1);
    const results: Run = JSON.parse(await readFile(output, 'utf8'));
    expect(results.testResults).toHaveLength(5);
    for (const dir of Object.keys(variants)) {
      const tests =
        results.testResults.find((r) =>
          r.name.replaceAll('\\', '/').endsWith('/' + dir + '/selectors.test.ts'),
        )?.assertionResults ?? [];
      expect(tests).toHaveLength(4);
      const failures = tests.filter((t) => t.status === 'failed');
      if (dir === 'original') expect(tests.every((t) => t.status === 'passed')).toBe(true);
      else if (dir === 'conflict') {
        expect(failures.map((t) => t.title)).toEqual(['R3 · Reviewed revenue']);
        expect(failures[0]?.failureMessages.join(' ')).toMatch(/expected 250 to be 50/);
      } else {
        const ids = failures.map((t) => t.title.split(' ')[0]);
        expect(ids).toEqual(dir === 'cancelled' ? ['R2', 'R3'] : ['R3', 'R4']);
        expect(failures.every((t) => t.failureMessages.join(' ').includes('AssertionError'))).toBe(
          true,
        );
      }
    }
  } finally {
    await worker.close();
    await rm(root, { recursive: true, force: true });
  }
}, 45000);
