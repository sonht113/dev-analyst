import { parentPort } from 'node:worker_threads';
import { createStaticAnalyzer } from './engine.js';
import { reviewedCasesSchema } from '@devanalyst/core';
import { analyzerOptionsSchema, analysisSourcesSchema } from './analysis-options.js';
import { checkDraftSource, draftSchema } from './draft-check.js';
import { editRanges, lookupSchema } from './edit-ranges.js';
import { analyzeScreen } from './component-flow.js';
import { analyzeTestTargets } from './test-targets.js';

// The parent stops this worker only after its modules are loaded.
parentPort?.postMessage({ loaded: true });
// Only the parent supplies configuration. Validate it again at the worker boundary.
// The worker is reused: it handles one request at a time and answers with the request's id.
parentPort?.on('message', async (input: unknown) => {
  const id =
    typeof input === 'object' && input !== null && 'id' in input && typeof input.id === 'number'
      ? input.id
      : null;
  try {
    if (
      id === null ||
      typeof input !== 'object' ||
      input === null ||
      !('options' in input) ||
      !('sources' in input)
    )
      throw new Error('Invalid worker request');
    const options = analyzerOptionsSchema.parse(input.options),
      sources = analysisSourcesSchema.parse(input.sources);
    const result =
      'draft' in input && sources[0]
        ? await checkDraftSource(options, sources[0], draftSchema.parse(input.draft))
        : 'tests' in input && input.tests === true
          ? await analyzeTestTargets(
              options,
              sources,
              'scenarios' in input && input.scenarios === true,
              'cases' in input && input.cases !== undefined
                ? reviewedCasesSchema.parse(input.cases)
                : undefined,
            )
          : 'edits' in input
            ? await editRanges(options, sources, lookupSchema.parse(input.edits))
            : 'screen' in input && input.screen === true
              ? await analyzeScreen(options, sources)
              : await createStaticAnalyzer(options).analyzeDetailed({
                  requestId: 'page-worker',
                  sources,
                });
    const limit = 'components' in result ? 8 : 2;
    if (Buffer.byteLength(JSON.stringify(result)) > limit * 1024 * 1024)
      throw new Error('Result limit');
    parentPort?.postMessage({ id, result });
  } catch {
    parentPort?.postMessage({ id, error: 'ANALYSIS_FAILED' });
  }
});
