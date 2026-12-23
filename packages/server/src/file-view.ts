import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { WorkspaceAccess } from '@devanalyst/analyzer/workspace';
import { isSafeCacheContent } from '@devanalyst/cache';
import type {
  ClientEvent,
  ComponentUpdate,
  DevAnalystConfig,
  ScreenAnalysisResult,
  SourceReference,
} from '@devanalyst/core';
import { snippetFrames } from './flow-context.js';
import type { createSourceMapping } from './mapping.js';
import { sourceValidator } from './validate-sources.js';

type Request = Extract<ClientEvent, { type: 'component.request' }>['payload'];
type Step = NonNullable<Request['step']>;
export interface FileViewPolicy {
  config: DevAnalystConfig;
  mapping: Pick<ReturnType<typeof createSourceMapping>, 'revision' | 'publicModule'>;
  workspaceRoot: string;
  access?: Promise<WorkspaceAccess>;
  maxMessageBytes: number;
  fileSelection?: (
    client: string,
    id: string,
    route: Request['route'],
  ) =>
    | {
        source: SourceReference;
        revision: string;
        signal: AbortSignal;
        component?: SourceReference;
        placement?: Pick<Request, 'ancestors' | 'instance'>;
      }
    | undefined;
}
export interface FileGrant {
  id: string;
  signal: AbortSignal;
  key: string;
  expires: number;
}

export function offered(policy: FileViewPolicy, file: string, result: ScreenAnalysisResult) {
  return (
    !!policy.fileSelection &&
    !!policy.config.source.fullFile?.includes(file) &&
    /\.[jt]sx$/.test(file) &&
    !/(?:^|[./_-])(?:server|api|middleware|route|secrets?|credentials?)(?:[./_-]|$)/i.test(file) &&
    !!result.hashes[file] &&
    policy.mapping.revision(file) === result.hashes[file]
  );
}

// This check runs on the complete, original source including comments and skipped JSX.
function publicContent(text: string) {
  return (
    isSafeCacheContent(text) &&
    !/[\uFFFD\u202A-\u202E\u2066-\u2069]|use server|server-only|node:|next\/(?:headers|server)|getServerSideProps|getStatic(?:Paths|Props)|getInitialProps|process\s*\.\s*env|import\.meta\.env|contentEditable|<\s*(?:input|textarea|select|option|script|template|noscript)\b|password|passwd|secret|authorization|credential|(?:api|private)[_-]?key|token\b/i.test(
      text,
    ) &&
    !text.includes(String.fromCharCode(0))
  );
}

/** One outstanding grant per delivered view. The client never supplies the source or range. */
export async function fileView(
  policy: FileViewPolicy,
  client: string,
  request: Request,
  step: Step,
  result: ScreenAnalysisResult,
  origin: SourceReference,
  target: SourceReference,
  view: { grant?: FileGrant },
  current: () => boolean,
  send: (
    payload: Pick<ComponentUpdate, 'fileGrant' | 'filePart' | 'snippets' | 'state' | 'reset'>,
  ) => void,
) {
  const intent = step.file,
    access = policy.access,
    file = target.file,
    revision = result.hashes[file];
  if (
    !intent ||
    !access ||
    !revision ||
    !origin.start ||
    !target.start ||
    !offered(policy, file, result)
  )
    return false;
  const selection = policy.fileSelection?.(client, intent.inspection, request.route);
  if (
    !selection ||
    selection.source.file !== origin.file ||
    selection.revision !== request.revision ||
    selection.revision !== result.hashes[origin.file] ||
    selection.source.start?.line !== origin.start.line ||
    selection.source.start.column !== origin.start.column
  )
    return false;
  const key = JSON.stringify([
    intent.inspection,
    step.snapshot,
    step.item,
    step.group,
    step.index,
    step.via,
    target,
    revision,
  ]);
  const { signal } = selection;
  if (!intent.grant) {
    if (!current() || signal.aborted) return false;
    const id = randomUUID();
    view.grant = { id, key, signal, expires: Date.now() + 10000 };
    send({ fileGrant: { id, revision }, reset: true, state: 'READY' });
    return true;
  }
  const grant = view.grant;
  delete view.grant;
  if (
    !grant ||
    grant.id !== intent.grant ||
    grant.key !== key ||
    grant.signal !== signal ||
    intent.cancel
  )
    return false;
  const live = () =>
    current() &&
    !signal.aborted &&
    Date.now() < grant.expires &&
    offered(policy, file, result) &&
    policy.fileSelection?.(client, intent.inspection, request.route)?.signal === signal;
  if (
    !live() ||
    !policy.mapping.publicModule(file, revision) ||
    !(await sourceValidator(policy.workspaceRoot, access)(
      result.hashes,
      result.missing,
      result.sourceAliases,
    )) ||
    !live()
  )
    return false;
  const workspace = await access;
  if ((await workspace.canonicalSourcePath(resolve(policy.workspaceRoot, file))) !== file)
    return false;
  const code = await workspace.readSource(file);
  const bytes = Buffer.byteLength(code);
  if (
    !bytes ||
    bytes > 262144 ||
    createHash('sha256').update(code).digest('hex') !== revision ||
    !publicContent(code)
  )
    return false;
  const lines = code.split(/\r\n?|\n|\u2028|\u2029/);
  const source = {
    file,
    start: { line: 1, column: 1 },
    end: { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 },
  };
  const frames = [];
  for (const frame of snippetFrames({ source, code }, policy.maxMessageBytes - 700)) {
    if (frames.length >= 256) return false;
    frames.push(frame);
  }
  for (const [i, frame] of frames.entries()) {
    if (!live()) return false;
    send({
      state: frame.last ? 'READY' : 'ANALYZING',
      reset: frame.reset,
      filePart: { id: grant.id, revision, bytes, part: i + 1, total: frames.length },
      snippets: [frame.snippet],
    });
    if (!frame.last) await new Promise((resolve) => setImmediate(resolve));
  }
  return true;
}
