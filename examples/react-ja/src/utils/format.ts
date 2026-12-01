import type { Category, OrderStatus, Role } from '../types';

export const CATEGORY_LABELS: Record<Category, string> = {
  audio: 'オーディオ',
  peripheral: '周辺機器',
  display: 'ディスプレイ',
  storage: 'ストレージ',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: '未処理',
  shipped: '発送済み',
  cancelled: 'キャンセル',
};

export const ROLE_LABELS: Record<Role, string> = {
  admin: '管理者',
  staff: 'スタッフ',
};

const yen = new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' });

export function formatYen(value: number): string {
  return yen.format(value);
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' });
}
