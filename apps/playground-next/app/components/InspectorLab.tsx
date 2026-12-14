import { useState } from 'react';
import Link from 'next/link';

import { probeOrders } from '../services/orders';

export function InspectorLab({
  busy,
  onNotice,
  onError,
}: {
  busy: boolean;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [count, setCount] = useState(0);
  function save() {
    void probeOrders().then(
      () => onNotice('注文保存APIへの接続を確認しました。'),
      () => onError('デモAPIに接続できません。もう一度同期してください。'),
    );
  }
  return (
    <div className="lab">
      <strong>要素検証ラボ · NEXT + REACT</strong>
      <span className="muted">要素にマウスを重ねて確認 · パネル内で操作できます</span>
      <button id="counter" type="button" onClick={() => setCount((value) => value + 1)}>
        カウント: {count}
      </button>
      {count < 5 && (
        <button id="save" disabled={count > 3 || busy} onClick={save}>
          保存
        </button>
      )}
      <Link className="btn" href="/orders/42">
        注文42
      </Link>
    </div>
  );
}
