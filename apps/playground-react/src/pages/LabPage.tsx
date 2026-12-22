import { InspectorLab, PatternGallery } from '@/features/lab';
import { PageHeader } from '@/shared/ui';

export default function LabPage() {
  return (
    <>
      <PageHeader
        title="検証ラボ"
        description="コンポーネントの書き方ごとに、検査結果を比較できます。"
      />
      <InspectorLab />
      <PatternGallery />
    </>
  );
}
