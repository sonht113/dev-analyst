import { expect, it } from 'vitest';
import {
  readSteps,
  renderSteps,
  maxTransfer,
  maxSteps,
  type WorkflowStep,
} from './test-workflow.js';

const step: WorkflowStep = {
  action: 'click',
  by: 'id',
  value: 'save-order',
  response: { endpoint: 'POST /api/save', status: 201 },
};
const encode = (steps: unknown[]) => JSON.stringify({ version: 1, steps });
it('accepts bounded structured handoffs and waits for the matching HTTP response before asserting status', () => {
  const steps = Array.from({ length: maxSteps }, () => step);
  expect(readSteps(encode(steps))).toEqual(steps);
  expect(readSteps(encode([...steps, step]))).toBeUndefined();
  expect(readSteps(' '.repeat(maxTransfer) + encode([step]))).toBeUndefined();
  const script = renderSteps([
    step,
    { action: 'visible', by: 'css', value: 'html > body:nth-of-type(1)' },
  ]).join('\n');
  expect(script.indexOf('waitForResponse')).toBeLessThan(script.indexOf('.click()'));
  expect(script).toContain('url.origin === origin && url.pathname === "/api/save"');
  expect(script).toContain('response.request().method() === "POST"');
  expect(script).toContain('expect(response1.status()).toBe(201)');
  expect(script).toContain('toBeVisible()');
});
it('rejects unsupported selectors, executable fragments, unexpected metadata and private request parameters', () => {
  for (const raw of [
    '{}',
    '[]',
    '{',
    encode([]),
    ...[
      { by: 'text' },
      { value: 'bad")' },
      { by: 'css', value: 'body > input' },
      { by: 'css', value: 'html > i:nth-of-type(257)' },
      { locator: 'page.close()' },
      { action: 'fill' },
      { action: 'visible' },
      { response: { endpoint: 'GET /x', status: 600 } },
      { response: { endpoint: 'GET /x', status: 101 } },
      { response: { endpoint: 'GET //example.test', status: 200 } },
      { response: { endpoint: 'POST /x?user=x', status: 200 } },
      { response: { endpoint: 'POST /x', status: 201, body: 'data' } },
      { response: { endpoint: 'POST /../x', status: 201 } },
    ].map((item) => encode([step, { ...step, ...item }])),
  ])
    expect(readSteps(raw)).toBeUndefined();
});
