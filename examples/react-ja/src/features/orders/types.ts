import type { Order } from '../../types';
export type OrderAction = { readonly kind: 'cancel' | 'ship'; readonly order: Order };
