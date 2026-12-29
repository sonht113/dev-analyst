# ADR 0097: State what a request address depends on

- Status: Accepted
- Date: 2026-12-29

## Context

A trace from a button to its request showed a method and a path without saying how certain they were. In 53 small fixtures that press a real button with real Axios, ten showed a wrong address as certain and four dropped the base address. Two requests were missed, and two concurrent requests were merged into one. An interceptor that rewrites the address, a `baseURL` from an environment variable and a value passed by the caller were the usual causes.

Part A2.3 of the [release plan](../p0-release-plan.md) asks for evidence with a position, a time and a cache state, and for no invented endpoint.

## Decision

1. Give every traced request a status. `VERIFIED` means that the method and address follow from the source that was read, without an assumption. `INFERRED` means that they rest on a named assumption. `UNKNOWN` means that they are missing or that something changes them before sending.
2. Record up to four notes per request. Each one names a cause and its source position:

   | Note          | Cause                                                               | Status at best |
   | ------------- | ------------------------------------------------------------------- | -------------- |
   | `override`    | The call sets its own `baseURL`                                     | `VERIFIED`     |
   | `argument`    | The caller passes a value                                           | `INFERRED`     |
   | `environment` | A part comes from an environment variable                           | `INFERRED`     |
   | `defaults`    | The Axios defaults are assigned elsewhere                           | `INFERRED`     |
   | `options`     | The options come from an object that may change                     | `INFERRED`     |
   | `interceptor` | An interceptor could not be read completely, or `fetch` is replaced | `INFERRED`     |
   | `client`      | A library receives the client                                       | `INFERRED`     |
   | `rewrite`     | An interceptor changes the address or method                        | `UNKNOWN`      |
   | `dynamic`     | The address is computed in a way that source does not determine     | `UNKNOWN`      |

3. Join the base address the way Axios does. A base that cannot be read makes the request `UNKNOWN`, with a link to the options that hold it. An environment variable appears by name, and its value is never read.
4. Do not apply the effect of a rewriting interceptor. The panel keeps the address written in the call, marks it `UNKNOWN` and links to the interceptor.
5. An uncertain call path lowers `VERIFIED` to `INFERRED`. It never raises a status.
6. Record which requests of one handler start without waiting for each other. Identical separate calls keep a count.
7. Report `navigator.sendBeacon` and `XMLHttpRequest` as unknown effects instead of leaving them out.
8. In the Business tab, show the status beside the file name. Above the code, show the cache state, the reading time, the call path and the notes. Each position opens in the editor. The Source tab lists the same positions and previews them through the existing guarded path. The bridge accepts only the ordinal of a note.

## Consequences

Projects that take the base address from an environment variable now see `INFERRED` on most requests. This is intended: earlier versions showed the path alone.

The status describes source only. It does not show that a request was sent, which response arrived or that a server stored anything. The panel never derives such a result from a status code.

New optional fields reach the browser through the existing component contract, and messages without them stay valid. The version of persisted static results changes, so they are computed again after an upgrade.

## Limits

An interceptor in a file outside the analyzed screen is not seen. A request inside a loop or `map` is reported once. Clients other than `fetch` and Axios, addresses built with `new URL` and `Request` objects stay unknown. Conditions inside an interceptor are not evaluated, so a rewrite that applies to some addresses marks every request of that client.
