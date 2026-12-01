export type Role = 'admin' | 'staff';

export interface User {
  readonly id: number;
  readonly name: string;
  readonly email: string;
  readonly role: Role;
}

export interface Session {
  readonly token: string;
  readonly user: User;
}

export type Category = 'audio' | 'peripheral' | 'display' | 'storage';

export interface Product {
  readonly id: number;
  readonly name: string;
  readonly category: Category;
  readonly price: number;
  readonly stock: number;
  readonly description: string;
}

export type ProductSort = 'recommended' | 'price-asc' | 'price-desc' | 'name';

export interface ProductPage {
  readonly items: Product[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

export type OrderStatus = 'pending' | 'shipped' | 'cancelled';

export interface OrderLine {
  readonly productId: number;
  readonly name: string;
  readonly price: number;
  readonly quantity: number;
}

export interface OrderTotals {
  readonly subtotal: number;
  readonly discount: number;
  readonly tax: number;
  readonly shipping: number;
  readonly total: number;
}

export interface Order extends OrderTotals {
  readonly id: number;
  readonly createdAt: string;
  readonly createdBy: string;
  readonly status: OrderStatus;
  readonly couponCode: string | null;
  readonly lines: OrderLine[];
}

export interface DashboardSummary {
  readonly totalSales: number;
  readonly orderCount: number;
  readonly pendingCount: number;
  readonly outOfStock: number;
  readonly recentOrders: Order[];
}

export interface Coupon {
  readonly code: string;
  readonly rate: number;
}

export interface SalesReportRow {
  readonly category: Category;
  readonly quantity: number;
  readonly revenue: number;
}

export interface CreateOrderInput {
  readonly lines: readonly { readonly productId: number; readonly quantity: number }[];
  readonly couponCode: string | null;
}
