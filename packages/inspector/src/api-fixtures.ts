import type { MockEndpoint, TestDraftIntent } from '@devanalyst/core';
import { cleanJson } from './test-review.js';

export type LocalSetup = NonNullable<Extract<TestDraftIntent, { action: 'preview' }>['local']>;
export type FixtureIssue = {
  code: 'path' | 'body' | 'reply' | 'duplicate' | 'delay' | 'limit' | 'transport' | 'callbacks';
  /** One-based endpoint number. Absent when the whole setup is affected. */
  at?: number;
};
export const maxEndpoints = 6;
export const maxReplies = 4;
const maxDelay = 5000;
const maxBytes = 8000;

/** Synthetic JSON only. Returns the compact text, or undefined when it cannot be used. */
export function fixtureJson(text: string, object = false): string | undefined {
  try {
    const value = cleanJson(JSON.parse(text));
    if (object && (!value || typeof value !== 'object' || Array.isArray(value))) return;
    const json = JSON.stringify(value);
    return json.length <= 2048 ? json : undefined;
  } catch {
    return;
  }
}
/** Statuses that never carry a body. */
export const bodyless = (status: number) => [204, 205, 304].includes(status);

function validPath(path: string) {
  if (path.length > 200 || !/^\/(?!\/)[^\s#\\'"`<>]*$/.test(path)) return false;
  const [route = ''] = path.split('?');
  return !route
    .split('/')
    .some((part) => part === '.' || part === '..' || (part.startsWith(':') && part.length < 2));
}

/** Both the editor and the server run this check. The generator trusts only its result. */
export function fixtureIssues(setup: LocalSetup): FixtureIssue[] {
  const { endpoints } = setup;
  if (!endpoints)
    return setup.attempts || setup.callbacks || setup.retry ? [{ code: 'limit' }] : [];
  const issues: FixtureIssue[] = [];
  if (setup.response || (!setup.fetch && !setup.axios)) issues.push({ code: 'transport' });
  if (setup.retry && !setup.query) issues.push({ code: 'transport' });
  if ((setup.callbacks ?? 1) > (setup.attempts ?? 1)) issues.push({ code: 'callbacks' });
  if (!endpoints.length || endpoints.length > maxEndpoints) issues.push({ code: 'limit' });
  const seen = new Set<string>();
  let waiting = 0;
  endpoints.forEach((endpoint: MockEndpoint, index) => {
    const at = index + 1;
    if (!validPath(endpoint.path)) issues.push({ code: 'path', at });
    if (endpoint.body !== undefined && fixtureJson(endpoint.body, true) !== endpoint.body)
      issues.push({ code: 'body', at });
    if (!endpoint.replies.length || endpoint.replies.length > maxReplies)
      issues.push({ code: 'limit', at });
    for (const reply of endpoint.replies) {
      waiting += reply.delay ?? 0;
      if (
        'status' in reply &&
        reply.body !== undefined &&
        (bodyless(reply.status) || fixtureJson(reply.body) !== reply.body)
      )
        issues.push({ code: 'reply', at });
    }
    // The second of two identical matchers could never answer.
    const key = JSON.stringify([endpoint.method, endpoint.path, endpoint.body]);
    if (seen.has(key)) issues.push({ code: 'duplicate', at });
    seen.add(key);
  });
  if (waiting > maxDelay) issues.push({ code: 'delay' });
  if (new TextEncoder().encode(JSON.stringify(endpoints)).length > maxBytes)
    issues.push({ code: 'limit' });
  return issues;
}
