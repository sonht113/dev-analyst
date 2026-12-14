export function DemoOptions({
  role,
  failure,
  busy,
  onRoleChange,
  onFailureChange,
  onReset,
}: {
  role: string;
  failure: boolean;
  busy: boolean;
  onRoleChange: (role: string) => void;
  onFailureChange: (failure: boolean) => void;
  onReset: () => void;
}) {
  return (
    <div className="demo-options">
      <label>
        デモの権限
        <select
          aria-label="デモの権限"
          value={role}
          onChange={(event) => onRoleChange(event.target.value)}
        >
          <option value="reviewer">承認担当者 · 承認可能</option>
          <option value="viewer">閲覧者 · 閲覧のみ</option>
        </select>
      </label>
      <label>
        <input
          aria-label="APIエラーを再現"
          type="checkbox"
          checked={failure}
          onChange={(event) => onFailureChange(event.target.checked)}
        />
        APIエラー（503）を再現
      </label>
      <button
        className="small quiet"
        type="button"
        disabled={busy || role !== 'reviewer'}
        onClick={onReset}
      >
        デモをリセット
      </button>
      {busy && (
        <span className="loading" role="status">
          処理中…
        </span>
      )}
    </div>
  );
}
