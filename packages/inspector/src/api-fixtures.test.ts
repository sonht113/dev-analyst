import { expect, it } from 'vitest';
import { mockEndpointSchema, type ComponentControl, type MockEndpoint } from '@devanalyst/core';
import { fixtureIssues, fixtureJson, type LocalSetup } from './api-fixtures.js';
import { suggestedEndpoints } from './api-fixtures-panel.js';

const endpoint: MockEndpoint = {
  method: 'POST',
  path: '/api/orders/:id?mode=draft',
  body: '{"name":"Sample"}',
  replies: [{ status: 422, body: '{"message":"Invalid"}' }, { fail: 'timeout' }, { status: 204 }],
  calls: { enabled: 3, disabled: 0 },
};
const codes = (setup: LocalSetup) => fixtureIssues(setup).map(({ code, at }) => code + (at ?? ''));
const withEndpoint = (change: Partial<MockEndpoint>): LocalSetup => ({
  fetch: true,
  endpoints: [{ ...endpoint, ...change }],
});

it('accepts a sequence of replies and rejects unusable or ambiguous endpoints', () => {
  expect(mockEndpointSchema.safeParse(endpoint).success).toBe(true);
  expect(codes(withEndpoint({}))).toEqual([]);
  for (const path of ['api/orders', '//host/api', '/api/../x', '/api/:', '/a b', '/api#x'])
    expect(codes(withEndpoint({ path }))).toEqual(['path1']);
  // Only compact, synthetic JSON may reach the generator.
  for (const body of ['[1]', '{ "name": 1 }', '{"password":"x"}', '{"__proto__":{}}', '{'])
    expect(codes(withEndpoint({ body }))).toEqual(['body1']);
  expect(codes(withEndpoint({ replies: [{ status: 204, body: '{}' }] }))).toEqual(['reply1']);
  expect(codes(withEndpoint({ replies: [{ status: 200, body: '{"mail":"a@b.c"}' }] }))).toEqual([
    'reply1',
  ]);
  const replies = Array.from({ length: 4 }, () => ({ status: 200, delay: 1000 }));
  const two = [
    { ...endpoint, replies },
    { ...endpoint, replies },
  ];
  expect(codes({ fetch: true, endpoints: two })).toEqual(['duplicate2', 'delay']);
  expect(
    codes({ fetch: true, endpoints: [endpoint, { ...endpoint, body: '{"name":"Other"}' }] }),
  ).toEqual([]);
});

it('requires a transport and keeps the shared response and endpoints apart', () => {
  const endpoints = [endpoint];
  expect(codes({ endpoints })).toEqual(['transport']);
  expect(codes({ endpoints, fetch: true, response: 'list' })).toEqual(['transport']);
  expect(codes({ endpoints, fetch: true, retry: 1 })).toEqual(['transport']);
  expect(codes({ endpoints, fetch: true, query: true, retry: 1 })).toEqual([]);
  expect(codes({ endpoints, fetch: true, callbacks: 2 })).toEqual(['callbacks']);
  expect(codes({ endpoints, fetch: true, callbacks: 2, attempts: 2 })).toEqual([]);
  expect(codes({ fetch: true, attempts: 2 })).toEqual(['limit']);
  const large = '{"a":' + JSON.stringify(Array.from({ length: 12 }, () => 'x '.repeat(60))) + '}';
  expect(
    codes({
      fetch: true,
      endpoints: Array.from({ length: 6 }, (_, i) => ({
        ...endpoint,
        path: '/api/' + i,
        replies: [{ status: 200, body: large }],
      })),
    }),
  ).toEqual(['limit']);
});

it('normalizes JSON and prefills only supported requests from source', () => {
  expect(fixtureJson(' { "a" : [1, null] } ')).toBe('{"a":[1,null]}');
  expect(fixtureJson('"x"')).toBe('"x"');
  expect(fixtureJson('"x"', true)).toBeUndefined();
  const effects = ['POST /api/orders/:id', 'HEAD /api/x', 'GET //host/x', 'GET ${path}'].map(
    (text) => ({ type: 'api', text }),
  );
  const control = { action: { effects: [...effects, { type: 'state', text: 'GET /no' }] } };
  expect(suggestedEndpoints([control as unknown as ComponentControl])).toEqual([
    { method: 'POST', path: '/api/orders/:id' },
  ]);
});
