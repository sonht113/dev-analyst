export function BulkActions({
  selectedCount,
  canApprove,
  readOnly,
  onApprove,
}: {
  selectedCount: number;
  canApprove: boolean;
  readOnly: boolean;
  onApprove: () => void;
}) {
  return (
    <div className="bulk">
      <span>
        {selectedCount
          ? `選択中: ${selectedCount} 件`
          : '承認待ちの注文を選択して一括承認を試せます。'}
      </span>
      {readOnly && <small>現在の権限では閲覧のみ可能です。</small>}
      <button className="primary small" type="button" disabled={!canApprove} onClick={onApprove}>
        選択した注文を承認
      </button>
    </div>
  );
}
