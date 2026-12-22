import { useState } from 'react';

type Phase = 'idle' | 'running' | 'done';
const next: Record<Phase, Phase> = { idle: 'running', running: 'done', done: 'idle' };

export function SwitchView() {
  const [phase, setPhase] = useState<Phase>('idle');
  const advance = () => setPhase(next[phase]);
  switch (phase) {
    case 'idle':
      return (
        <button type="button" className="small" data-sample="switch" onClick={advance}>
          処理を開始
        </button>
      );
    case 'running':
      return (
        <button type="button" className="small" data-sample="switch" onClick={advance}>
          処理を完了
        </button>
      );
    default:
      return (
        <button type="button" className="small" data-sample="switch" onClick={advance}>
          最初に戻る
        </button>
      );
  }
}
