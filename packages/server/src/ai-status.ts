import type { AiStatus, DevAnalystConfig, LogLevel } from '@sonht113/core';
import type { ClaudeReadiness } from '@sonht113/ai';

/** Installed and signed in. It does not prove that the next request will succeed. */
export function statusOfReadiness(readiness: ClaudeReadiness): AiStatus {
  return readiness.error === null && readiness.authenticated
    ? { state: 'ready', error: null }
    : { state: 'unavailable', error: readiness.error?.code ?? 'AI_AUTH_UNAVAILABLE' };
}

type Language = DevAnalystConfig['inspector']['language'];
type Message =
  | 'off'
  | 'ready'
  | 'CLI_NOT_INSTALLED'
  | 'AI_AUTH_UNAVAILABLE'
  | 'AI_CLI_INCOMPATIBLE'
  | 'AI_QUOTA_EXHAUSTED'
  | 'other';
const messages: Readonly<Record<Language, Readonly<Record<Message, string>>>> = {
  en: {
    off: 'AI: off. Set ai.enabled and ai.permittedPaths to use Claude.',
    ready: 'AI: ready (Claude CLI is signed in)',
    CLI_NOT_INSTALLED: 'AI: Claude CLI is not installed',
    AI_AUTH_UNAVAILABLE: 'AI: not signed in. Run `claude` to sign in, then restart.',
    AI_CLI_INCOMPATIBLE: 'AI: this Claude CLI version is not supported. Update Claude Code.',
    AI_QUOTA_EXHAUSTED: 'AI: the Claude account has no remaining quota',
    other: 'AI: unavailable ({code})',
  },
  vi: {
    off: 'AI: đang tắt. Đặt ai.enabled và ai.permittedPaths để dùng Claude.',
    ready: 'AI: sẵn sàng (đã đăng nhập Claude CLI)',
    CLI_NOT_INSTALLED: 'AI: chưa cài Claude CLI',
    AI_AUTH_UNAVAILABLE: 'AI: chưa đăng nhập. Chạy `claude` để đăng nhập rồi khởi động lại.',
    AI_CLI_INCOMPATIBLE: 'AI: phiên bản Claude CLI không được hỗ trợ. Hãy cập nhật Claude Code.',
    AI_QUOTA_EXHAUSTED: 'AI: tài khoản Claude đã hết quota',
    other: 'AI: chưa dùng được ({code})',
  },
  ja: {
    off: 'AI: オフ。Claude を使うには ai.enabled と ai.permittedPaths を設定してください。',
    ready: 'AI: 利用可能（Claude CLI にログイン済み）',
    CLI_NOT_INSTALLED: 'AI: Claude CLI がインストールされていません',
    AI_AUTH_UNAVAILABLE: 'AI: 未ログインです。`claude` でログインして再起動してください。',
    AI_CLI_INCOMPATIBLE: 'AI: この Claude CLI は未対応です。Claude Code を更新してください。',
    AI_QUOTA_EXHAUSTED: 'AI: Claude アカウントの利用枠がありません',
    other: 'AI: 利用できません（{code}）',
  },
};

/** The terminal line for a status, or null when the configured log level hides it. */
export function aiStatusLine(
  status: AiStatus,
  language: Language,
  level: LogLevel,
): { readonly severity: 'info' | 'warn'; readonly message: string } | null {
  if (status.state === 'checking' || level === 'silent') return null;
  const severity = status.state === 'unavailable' ? 'warn' : 'info';
  if (severity === 'info' && (level === 'warn' || level === 'error')) return null;
  const table = messages[language];
  const code = status.error ?? 'UNKNOWN';
  const text =
    status.state !== 'unavailable'
      ? table[status.state]
      : code in table
        ? table[code as Message]
        : table.other.replace('{code}', code);
  return { severity, message: `[DevAnalyst] ${text}` };
}
