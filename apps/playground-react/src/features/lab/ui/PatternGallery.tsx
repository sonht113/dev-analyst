import { ClassCounter } from '../patterns/ClassCounter';
import ForwardRefSample from '../patterns/ForwardRefSample';
import { MemoArrow } from '../patterns/MemoArrow';
import { PrivateNote } from '../patterns/PrivateNote';
import { RenderPropSample } from '../patterns/RenderProp';
import { SwitchView } from '../patterns/SwitchView';
import { ApprovedLabel } from '../patterns/withTone';
import { PatternCard } from './PatternCard';

export function PatternGallery() {
  return (
    <div className="pattern-grid">
      <PatternCard name="memo" description="アロー関数を memo で包んだコンポーネント">
        <MemoArrow label="メモ化ボタン" />
      </PatternCard>
      <PatternCard name="forwardRef" description="親から ref を受け取るコンポーネント">
        <ForwardRefSample />
      </PatternCard>
      <PatternCard name="class" description="状態を持つクラスコンポーネント">
        <ClassCounter step={2} />
      </PatternCard>
      <PatternCard name="render prop" description="関数を子要素として受け取るコンポーネント">
        <RenderPropSample />
      </PatternCard>
      <PatternCard name="HOC" description="別のコンポーネントを包む高階コンポーネント">
        <ApprovedLabel text="承認済みラベル" />
      </PatternCard>
      <PatternCard name="switch" description="状態ごとに異なる要素を返すコンポーネント">
        <SwitchView />
      </PatternCard>
      <PatternCard name="data-private" description="検査対象外の領域を含むコンポーネント">
        <PrivateNote />
      </PatternCard>
    </div>
  );
}
