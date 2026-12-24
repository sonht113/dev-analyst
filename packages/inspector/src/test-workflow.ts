export const maxSteps = 40;
export const maxTransfer = 65536;
export const testIdPattern = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const endpointPattern = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) (\/[\w./-]{1,180})$/;
export type WorkflowStep = {
  action: 'click' | 'visible';
  by: 'id' | 'css';
  value: string;
  response?: { endpoint: string; status: number };
};

function structural(value: string) {
  const parts = value.split(' > ');
  return (
    parts.length >= 2 &&
    parts.length <= 17 &&
    parts.shift() === 'html' &&
    parts.every((part) => {
      const match = /^[a-z][a-z0-9-]{0,47}:nth-of-type\(([1-9]\d{0,2})\)$/.exec(part);
      return !!match && Number(match[1]) <= 256;
    })
  );
}
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function validEndpoint(value: string) {
  const path = endpointPattern.exec(value)?.[2];
  return (
    !!path &&
    !path.startsWith('//') &&
    !path.split('/').some((part) => part === '.' || part === '..')
  );
}
function valid(step: unknown): step is WorkflowStep {
  if (
    !object(step) ||
    Object.keys(step).some((k) => !['by', 'value', 'response', 'action'].includes(k))
  )
    return false;
  const { action, by, value, response } = step;
  if (action !== 'click' && action !== 'visible') return false;
  if (
    typeof value !== 'string' ||
    !(by === 'id' ? testIdPattern.test(value) : by === 'css' && structural(value))
  )
    return false;
  if (response === undefined) return true;
  return (
    action === 'click' &&
    object(response) &&
    Object.keys(response).length === 2 &&
    typeof response['endpoint'] === 'string' &&
    validEndpoint(response['endpoint']) &&
    typeof response['status'] === 'number' &&
    Number.isInteger(response['status']) &&
    response['status'] >= 200 &&
    response['status'] <= 599
  );
}
// A handoff is data only. Never deserialize a Playwright expression or a script.
export function readSteps(raw: string): WorkflowStep[] | undefined {
  if (raw.length > maxTransfer) return;
  try {
    const data: unknown = JSON.parse(raw);
    if (object(data) && Object.keys(data).length === 2 && data['version'] === 1) {
      const steps = data['steps'];
      if (
        Array.isArray(steps) &&
        steps.length > 0 &&
        steps.length <= maxSteps &&
        steps.every(valid)
      )
        return steps;
    }
  } catch {
    return;
  }
  return;
}
export function expressionOf(step: Pick<WorkflowStep, 'by' | 'value'>) {
  return (
    (step.by === 'id' ? 'page.getByTestId(' : 'page.locator(') + JSON.stringify(step.value) + ')'
  );
}
export function renderSteps(steps: readonly WorkflowStep[]) {
  return steps.flatMap((step, index) => {
    const locator = expressionOf(step);
    if (step.action === 'visible') return ['  await expect(' + locator + ').toBeVisible();'];
    const click = '  await ' + locator + '.click();';
    if (!step.response) return [click];
    const [method, path] = step.response.endpoint.split(' ');
    const name = 'response' + (index + 1);
    return [
      '  const [' + name + '] = await Promise.all([',
      '    page.waitForResponse(response => {',
      '      const url = new URL(response.url());',
      '      return url.origin === origin && url.pathname === ' + JSON.stringify(path),
      '        && response.request().method() === ' + JSON.stringify(method) + ';',
      '    }),',
      '    ' + locator + '.click(),',
      '  ]);',
      '  expect(' + name + '.status()).toBe(' + step.response.status + ');',
    ];
  });
}
