# 0092 · Mock responses per endpoint in component drafts

Accepted · 2026-12-25. Extends the shared response profile in [ADR 0087](0087-control-tests-and-workflow-handoff.md).

## Context

A component draft gave every mocked request the same response. It could not express a list that loads, a first save that returns 422 and a second that returns 201. It also did not check which requests were sent or how often. The Axios mock replaced the library, so instances with interceptors failed on import.

## Decisions

Keep the shared profile and add a **Per endpoint** option. A draft can define up to six endpoints. Each one has a method, a path, an optional JSON body, up to four ordered replies and the expected number of calls for the enabled and disabled cases. Prefill the method and path from requests that source analysis already found for the selected control. The reviewer supplies the replies and counts.

Match requests as follows:

- The first matching endpoint in the list answers, and its last reply repeats.
- `:name` matches one path segment. Query values in the path must be present. The origin is ignored.
- For Axios, the path can be the one written in source or the complete path with its base URL.
- Body objects may contain extra fields. Arrays and values must be equal.

Replies are an HTTP status with JSON, a network error or a timeout. A timeout rejects at once with the error that fetch or Axios would report. It does not wait. A reply can be delayed by up to one second, and all delays by five seconds in total.

Keep the real Axios module and replace only its adapter. Base URLs, interceptors, parameter serialization, status validation and error types then behave as in the application. The repository adds Axios as a root development dependency to test this.

Refuse and report every request outside the table. In this mode, fetch and XMLHttpRequest calls from a transport that was not selected are refused too.

The generated test waits for the expected calls and then for a 100 ms quiet period. It checks unexpected requests, call counts and the callback count. A draft can repeat the interaction up to three times and state how many of those runs reach the callback. With TanStack Query selected, queries can retry up to three times without a delay. Mutations do not retry.

Validate the table with one shared check in the editor and on the server. Accept synthetic JSON only, under the same rules as test cases. The table stays in the local draft and never reaches an AI provider.

## Verification

An integration test runs generated files with real Axios, React, jsdom and Vitest. Correct tables pass. A wrong count, body, query, path, callback count or transport fails the expected cases. In the admin application trial, a temporary component used the application's own Axios client and React Query. It passed a timeout, a 503 and a 200 through retries, followed by 422 and 201, with no socket opened.

## Limits

- Only components that match the existing templates can use this option. None of the 1,055 TSX files in the trial application contains one.
- An extra request that starts after the quiet period is missed.
- WebSocket, `sendBeacon`, Node HTTP clients and an Axios instance with its own adapter are not covered by the table.
- The Inspector reports which case failed. Run the saved file in a terminal to see the differing requests.
