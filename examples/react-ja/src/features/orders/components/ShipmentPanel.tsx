import { formatYen } from '../../../utils/format';
import { MAX_ORDERS, MIN_ORDERS, SHIPMENT_LIMIT, type assessShipment } from '../shipment';

interface ShipmentPanelProps {
  readonly shipment: ReturnType<typeof assessShipment>;
  readonly pendingCount: number;
  readonly canSuggest: boolean;
  readonly busy: boolean;
  readonly onSuggest: () => void;
  readonly onClear: () => void;
  readonly onReview: () => void;
}

export function ShipmentPanel({
  shipment,
  pendingCount,
  canSuggest,
  busy,
  onSuggest,
  onClear,
  onReview,
}: ShipmentPanelProps) {
  const { count, total, overCount, overBudget, eligible } = shipment;
  const remaining = SHIPMENT_LIMIT - total;
  return (
    <section className="card shipment" aria-label="一括発送">
      <div className="shipment__header">
        <h2>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M2 17V5h13v12H8m7-9h4l3 5v4h-2m-5 0h1M2 17h2m11-4h7" />
            <circle cx="6" cy="17" r="2" />
            <circle cx="18" cy="17" r="2" />
          </svg>
          一括発送
        </h2>
        <span className="muted">未処理 {pendingCount}件</span>
        <button type="button" onClick={onSuggest} disabled={busy || !canSuggest}>
          少額順に選択
        </button>
        <button type="button" onClick={onClear} disabled={busy || !count}>
          選択解除
        </button>
      </div>
      <div className="shipment__body" aria-live="polite" aria-atomic="true">
        <div className={overCount ? 'shipment__over' : ''}>
          <span>選択した注文</span>
          <div>
            <strong>{count}件</strong> / {MAX_ORDERS}件
          </div>
        </div>
        <div className={overBudget ? 'shipment__over' : ''}>
          <span>発送金額（税込）</span>
          <div>
            <strong>{formatYen(total)}</strong> / {formatYen(SHIPMENT_LIMIT)}
          </div>
          <progress
            aria-label="発送金額の上限利用率"
            value={Math.min(total, SHIPMENT_LIMIT)}
            max={SHIPMENT_LIMIT}
          />
        </div>
        <div className="shipment__feedback" id="shipment-feedback">
          {!canSuggest && count < MIN_ORDERS ? (
            <span>条件に合う組み合わせがありません。個別に発送してください。</span>
          ) : count < MIN_ORDERS ? (
            <span>
              未処理の注文を{MIN_ORDERS}〜{MAX_ORDERS}件選択してください。
            </span>
          ) : (
            <>
              {overCount && (
                <span className="shipment__over">あと{count - MAX_ORDERS}件外してください。</span>
              )}
              {overBudget && (
                <span className="shipment__over">上限を{formatYen(-remaining)}超えています。</span>
              )}
              {eligible && (
                <span className="text-success">発送できます。残り枠 {formatYen(remaining)}</span>
              )}
            </>
          )}
        </div>
      </div>
      <button
        type="button"
        className="button--primary shipment__submit"
        onClick={onReview}
        aria-describedby="shipment-feedback"
        disabled={busy || !eligible}
      >
        一括発送する
      </button>
    </section>
  );
}
