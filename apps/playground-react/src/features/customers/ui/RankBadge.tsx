import { rankLabels, type CustomerRank } from '@/entities/customer';

export function RankBadge({ rank }: { rank: CustomerRank }) {
  return <span className={`rank ${rank}`}>{rankLabels[rank]}</span>;
}
