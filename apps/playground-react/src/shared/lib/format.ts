const yen = new Intl.NumberFormat('ja-JP', {
  style: 'currency',
  currency: 'JPY',
  maximumFractionDigits: 0,
});
export const formatMoney = (value: number) => yen.format(value);
export const formatDate = (value: string) => value.replaceAll('-', '/');
export const formatPercent = (value: number) => `${Math.round(value * 100)}%`;
