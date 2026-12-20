import type { AiStatus, DevAnalystConfig, LogLevel } from '@devanalyst/core';
type Language = DevAnalystConfig['inspector']['language'];
type Message =
  | 'off'
  | 'ready'
  | 'verified'
  | 'CLI_NOT_INSTALLED'
  | 'AI_AUTH_UNAVAILABLE'
  | 'AI_CLI_INCOMPATIBLE'
  | 'AI_QUOTA_EXHAUSTED'
  | 'other';
const messages: Readonly<Record<Language, Readonly<Record<Message, string>>>> = {
  en: {
    off: 'AI: off. Set ai.enabled and ai.permittedPaths to use Claude.',
    ready: 'AI: Claude login detected · inference unverified',
    verified: 'AI: Claude inference verified',
    CLI_NOT_INSTALLED: 'AI: Claude CLI is not installed',
    AI_AUTH_UNAVAILABLE: 'AI: not signed in. Run `claude` to sign in, then restart.',
    AI_CLI_INCOMPATIBLE: 'AI: this Claude CLI version is not supported. Update Claude Code.',
    AI_QUOTA_EXHAUSTED: 'AI: the Claude account has no remaining quota',
    other: 'AI: unavailable ({code})',
  },
  vi: {
    off: 'AI: đang tắt. Đặt ai.enabled và ai.permittedPaths để dùng Claude.',
    ready: 'AI: đã nhận đăng nhập Claude · chưa xác minh phản hồi',
    verified: 'AI: Claude đã trả lời thành công',
    CLI_NOT_INSTALLED: 'AI: chưa cài Claude CLI',
    AI_AUTH_UNAVAILABLE: 'AI: chưa đăng nhập. Chạy `claude` để đăng nhập rồi khởi động lại.',
    AI_CLI_INCOMPATIBLE: 'AI: phiên bản Claude CLI không được hỗ trợ. Hãy cập nhật Claude Code.',
    AI_QUOTA_EXHAUSTED: 'AI: tài khoản Claude đã hết quota',
    other: 'AI: chưa dùng được ({code})',
  },
  ja: {
    off: 'AI: オフ。Claude を使うには ai.enabled と ai.permittedPaths を設定してください。',
    ready: 'AI: Claude のログインを検出 · 応答未確認',
    verified: 'AI: Claude の応答を確認済み',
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
      ? table[
          status.state === 'ready' && status.verification === 'inference-verified'
            ? 'verified'
            : status.state
        ]
      : code in table
        ? table[code as Message]
        : table.other.replace('{code}', code);
  const message =
    status.routing?.active === 'codex'
      ? text
          .replaceAll('Claude Code', 'Codex')
          .replaceAll('Claude', 'Codex')
          .replaceAll('`claude`', '`codex login`')
      : text;
  const reason = status.routing?.reason;
  return { severity, message: `[DevAnalyst] ${message}${reason ? ' · ' + reason : ''}` };
}
