import { useState } from 'react';
import { fetchOrders } from '@/entities/order';
import { useNotifications } from '@/features/notifications';

export function InspectorLab() {
  const [count, setCount] = useState(0);
  const { success, failure } = useNotifications();
  function save() {
    void fetchOrders().then(
      () => success('注文APIへの接続を確認しました。'),
      () => failure('デモAPIに接続できません。もう一度お試しください。'),
    );
  }
  return (
    <div className="lab">
      <strong>要素検証ラボ · REACT + VITE</strong>
      <span className="muted">要素にマウスを重ねて確認 · パネル内で操作できます</span>
      <button id="counter" type="button" onClick={() => setCount((value) => value + 1)}>
        カウント: {count}
      </button>
      {count < 5 && (
        <button id="save" type="button" disabled={count > 3} onClick={save}>
          保存
        </button>
      )}
    </div>
  );
}
