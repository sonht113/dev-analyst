import type { ComponentUpdate, TestDraft } from '@devanalyst/core';
import { jsonParts } from './flow-context.js';

type Ready = Extract<TestDraft, { stage: 'ready' }>;

/** Spread the code of a long draft over several messages. Empty when even one part cannot fit. */
export function draftMessages(
  update: ComponentUpdate,
  draft: Ready,
  maxMessageBytes: number,
): ComponentUpdate[] {
  const { tests } = update;
  if (!tests) return [];
  const message = (code: string, index: number, total: number): ComponentUpdate => ({
    ...update,
    state: index === total ? 'READY' : 'ANALYZING',
    reset: index === 1,
    tests: { ...tests, draft: { ...draft, code, part: { index, total } } },
  });
  const room = maxMessageBytes - 256 - Buffer.byteLength(JSON.stringify(message('', 10, 20)));
  // Many tiny messages would only hide a limit that is too low for this draft.
  if (room < draft.code.length / 32) return [];
  const parts = [...jsonParts(draft.code, room)];
  return parts.length > 64
    ? []
    : parts.map(({ part }, index) => message(part, index + 1, parts.length));
}
