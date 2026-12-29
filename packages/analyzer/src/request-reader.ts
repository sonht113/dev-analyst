import ts from 'typescript';
import type { AnalysisConfidence, RequestNote } from '@devanalyst/core';
import { forwardedAxios } from './forwarding.js';
import {
  addressOf,
  entryOf,
  note,
  objectOf,
  withBase,
  type Address,
  type Bindings,
} from './request-address.js';
import { axiosClientOf, ClientChanges, type AxiosClient } from './request-client.js';
import type { SemanticModel } from './semantic.js';
import { clip, textOf, unwrap } from './syntax.js';

export interface RequestDetails {
  readonly method: string | null;
  readonly endpoint: string;
  readonly status: AnalysisConfidence;
  readonly notes: readonly RequestNote[];
}
/** What each note leaves open. An override written in the call is as definite as the path. */
const doubts: Record<RequestNote['kind'], AnalysisConfidence> = {
  override: 'VERIFIED',
  argument: 'INFERRED',
  environment: 'INFERRED',
  defaults: 'INFERRED',
  interceptor: 'INFERRED',
  client: 'INFERRED',
  options: 'INFERRED',
  rewrite: 'UNKNOWN',
  dynamic: 'UNKNOWN',
};
const order = Object.keys(doubts).reverse();
const replacesFetch = /\b(?:window|globalThis|self)\.fetch\s*=(?!=)/;
const verbs = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);

/** Describes the request of one call: method, address and every assumption behind them. */
export class RequestReader {
  private changes: ClientChanges | undefined;
  constructor(
    private readonly model: SemanticModel,
    private readonly callsOf: (fn: ts.FunctionLikeDeclaration) => readonly ts.CallExpression[],
  ) {}
  read(call: ts.CallExpression, bindings?: Bindings): RequestDetails | null {
    const callee = unwrap(call.expression);
    if (/^(?:(?:window|globalThis)\.)?fetch$/.test(textOf(callee)) && this.model.global(callee))
      return this.fetch(call, bindings);
    const member = ts.isPropertyAccessExpression(callee) ? callee.name.text : null;
    const receiver = unwrap(ts.isPropertyAccessExpression(callee) ? callee.expression : callee);
    // `send(api)` hands the client to the function that is being followed.
    const symbol = ts.isIdentifier(receiver) ? this.model.symbol(receiver) : undefined;
    const handed = symbol && bindings?.values.get(symbol);
    const client = axiosClientOf(this.model, handed ?? receiver);
    if (client) {
      const more = handed ? [note('argument', handed)] : [];
      if (member === null || member === 'request')
        return this.request(call, client, bindings, more);
      const verb = member.replace(/^(post|put|patch)Form$/, '$1');
      if (!verbs.has(verb)) return null;
      const options = call.arguments[/^p/.test(verb) ? 2 : 1];
      return this.axios(call, client, verb, call.arguments[0], options, bindings, more);
    }
    const forwarded = forwardedAxios(this.model, call);
    if (!forwarded) return null;
    const found = this.axios(
      call,
      forwarded,
      forwarded.method,
      forwarded.path,
      undefined,
      bindings,
    );
    // The class only passes the address on, so an unreadable one names no endpoint.
    if (found.notes.some((item) => item.kind === 'dynamic')) return null;
    return found.status === 'VERIFIED' ? { ...found, status: 'INFERRED' } : found;
  }
  private known(): ClientChanges {
    return (this.changes ??= new ClientChanges(this.model, this.callsOf));
  }
  /** Method written in the options, the default when there is none, or null when it is hidden. */
  private methodIn(options: ts.Node | undefined, bindings?: Bindings) {
    const entry = entryOf(this.model, options, 'method', bindings);
    if (entry.state === 'absent') return { method: 'GET', notes: [] };
    if (entry.state !== 'value' || !options)
      return { method: null, notes: options ? [note('options', options)] : [] };
    const value = addressOf(this.model, entry.node, bindings);
    return value.anchored && !value.open
      ? {
          method: value.text.toUpperCase().slice(0, 16),
          notes: [...entry.notes, ...value.notes],
        }
      : { method: null, notes: [] };
  }
  private fetch(call: ts.CallExpression, bindings?: Bindings): RequestDetails {
    const path = call.arguments[0];
    const address = path ? addressOf(this.model, path, bindings) : null;
    const { method, notes } = this.methodIn(call.arguments[1], bindings);
    // Without options an unreadable argument can be a `Request` with any method.
    return this.result(call, address?.anchored || method !== 'GET' ? method : null, address, [
      ...notes,
      ...this.replacedFetch(),
    ]);
  }
  private replacements: readonly RequestNote[] | undefined;
  /** Source that replaces the global `fetch`, which can then send anything. */
  private replacedFetch(): readonly RequestNote[] {
    if (this.replacements) return this.replacements;
    const found: RequestNote[] = [];
    const visit = (node: ts.Node): void => {
      this.model.budget.check();
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        replacesFetch.test(textOf(node.left) + '=')
      )
        found.push(note('interceptor', node));
      ts.forEachChild(node, visit);
    };
    for (const file of this.model.project.files.values())
      if (replacesFetch.test(file.text)) visit(file);
    return (this.replacements = found);
  }
  private request(
    call: ts.CallExpression,
    client: AxiosClient,
    bindings: Bindings | undefined,
    more: readonly RequestNote[],
  ) {
    const [first, second] = call.arguments;
    const config = first && objectOf(this.model, first, bindings);
    const options = config ? first : second;
    const read = this.methodIn(options, bindings);
    const { method } = read,
      notes = [...more, ...read.notes];
    let path: ts.Node | undefined = first;
    if (config) {
      const url = entryOf(this.model, first, 'url', bindings);
      path = url.state === 'value' ? url.node : undefined;
      if (url.state === 'value') notes.push(...url.notes);
    }
    const found = this.axios(call, client, method, path, options, bindings, notes);
    // `api(options)` with unread options can hold any method.
    return !config && !second && found.status === 'UNKNOWN' ? { ...found, method: null } : found;
  }
  private axios(
    call: ts.CallExpression,
    client: AxiosClient,
    method: string | null,
    path: ts.Node | undefined,
    options: ts.Node | undefined,
    bindings?: Bindings,
    more: readonly RequestNote[] = [],
  ): RequestDetails {
    const notes = [...more];
    const changes = this.known().of(client);
    const address = path ? addressOf(this.model, path, bindings) : null;
    const defaults = changes.filter((change) => change.note.kind === 'defaults');
    const own = entryOf(this.model, options, 'baseURL', bindings);
    let base: Address | null = null,
      unsettled = false;
    if (own.state === 'value') {
      base = addressOf(this.model, own.node, bindings);
      notes.push(note('override', own.node), ...own.notes);
    } else {
      if (own.state === 'unread' && options) notes.push(note('options', options));
      if (defaults.length) {
        const [only] = defaults;
        notes.push(...defaults.map((change) => change.note));
        if (defaults.length === 1 && only?.base) base = addressOf(this.model, only.base);
        else unsettled = true;
      } else {
        const created = entryOf(this.model, client.options, 'baseURL', client.bindings);
        if (created.state === 'value') {
          base = addressOf(this.model, created.node, client.bindings);
          notes.push(...created.notes);
        } else if (created.state === 'unread' && client.options) {
          // The path alone would read as a complete address.
          notes.push(note('options', client.options));
          unsettled = true;
        } else if (!client.keys.includes('default')) {
          // An instance copies the global defaults of the moment when it is created.
          const shared = this.known()
            .of({ keys: ['default'], options: undefined })
            .filter((change) => change.note.kind === 'defaults');
          notes.push(...shared.map((change) => change.note));
          unsettled = shared.length > 0;
        }
      }
    }
    notes.push(
      ...changes.filter((change) => change.note.kind !== 'defaults').map((change) => change.note),
    );
    const joined = address && withBase(base, address);
    const result = this.result(call, method?.toUpperCase() ?? null, joined, notes);
    return unsettled ? { ...result, status: 'UNKNOWN' } : result;
  }
  private result(
    call: ts.CallExpression,
    method: string | null,
    address: Address | null,
    more: readonly RequestNote[],
  ): RequestDetails {
    const first = call.arguments[0];
    const all = [...more, ...(address?.notes ?? [])];
    if (!address?.anchored) all.push(note('dynamic', first ?? call));
    const unique = new Map(all.map((item) => [JSON.stringify(item), item]));
    const notes = [...unique.values()].sort(
      (a, b) => order.indexOf(a.kind) - order.indexOf(b.kind),
    );
    const levels = notes.map((item) => doubts[item.kind]);
    return {
      method,
      endpoint: clip(address?.text ?? (first ? textOf(first).replace(/\s+/g, ' ') : '?'), 320),
      status:
        method === null || levels.includes('UNKNOWN')
          ? 'UNKNOWN'
          : address?.open || address?.inferred || levels.includes('INFERRED')
            ? 'INFERRED'
            : 'VERIFIED',
      notes: notes.slice(0, 4),
    };
  }
}
