export type CustomerRank = 'gold' | 'silver' | 'regular';
export interface Customer {
  id: string;
  name: string;
  region: string;
  rank: CustomerRank;
  since: string;
}
export const rankLabels: Record<CustomerRank, string> = {
  gold: 'ゴールド',
  silver: 'シルバー',
  regular: 'レギュラー',
};
