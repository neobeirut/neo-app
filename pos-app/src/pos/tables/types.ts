export type TableShape = 'square' | 'rectangle' | 'round';

export type TableStatus = 'available' | 'occupied' | 'bill_requested' | 'reserved' | 'open';

export type TableSessionStatus = 
  | 'opening'
  | 'occupied'
  | 'bill_requested'
  | 'closing'
  | 'closed'
  | 'failed';

export interface FloorArea {
  id: string;
  branch_id: string;
  restaurant_id: string;
  name: string;
  sort_order: number;
  active: boolean;
}

export type ReservationStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Seated'
  | 'Completed'
  | 'Waiting List'
  | 'Cancelled'
  | 'No-Show'
  | 'Deleted';

export type ReservationSource = 'pos' | 'app' | 'admin' | 'whatsapp';

export interface ReservationClient {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  notes?: string | null;
  restaurant_id?: string | null;
}

export interface PosReservation {
  id: string;
  restaurant_id?: string | null;
  client_id?: string | null;
  clients?: ReservationClient | null;
  branch: string;
  branch_id?: string | null;
  reservation_date: string; // YYYY-MM-DD
  reservation_time: string; // HH:mm or HH:mm:ss
  area: string;
  guest_count: number;
  table_count: number;
  is_smoking: boolean;
  baby_chairs: number;
  is_birthday: boolean;
  comments?: string | null;
  status: ReservationStatus;
  cancel_reason?: string | null;
  confirmation_call: boolean;
  is_deleted?: boolean | null;
  // Optional POS-linking columns (added in 16_add_pos_reservation_columns.sql)
  assigned_table_id?: string | null;
  assigned_table_code?: string | null;
  session_id?: string | null;
  source?: ReservationSource | string | null;
  created_by_staff_name?: string | null;
  seated_at?: string | null;
  seated_by?: string | null;
  created_at?: string | null;
}

export interface BranchCapacity {
  id?: string;
  name: string;
  total_tables: number;
  total_chairs: number;
}

export interface PosTable {
  id: string;
  branch_id: string;
  floor_area_id: string;
  table_code: string;
  display_name: string;
  capacity: number;
  position_x: number; // 0-100 normalized
  position_y: number; // 0-100 normalized
  width: number;
  height: number;
  shape: TableShape;
  active: boolean;
  sort_order: number;

  // Runtime operational state
  status?: TableStatus;
  current_session_id?: string | null;
  commerce_order_id?: number | null;
  assigned_waiter?: string | null;
  guest_count?: number | null;
  current_bill?: number | null;
  amount_paid?: number | null;
  amount_remaining?: number | null;
  elapsed_minutes?: number | null;
  is_primary?: boolean;
  merged_table_codes?: string[];
  kitchen_readiness?: string | null;
  // Upcoming assigned reservation within the 90-minute lead window
  upcoming_reservation?: PosReservation | null;
}

export interface TableSessionTableLink {
  id: string;
  session_id: string;
  table_id: string;
  is_primary: boolean;
  joined_at: string;
  table?: PosTable;
}

export interface TableSession {
  id: string;
  branch_id: string;
  restaurant_id: string;
  commerce_order_id: number | null;
  opened_by_user_id: string | null;
  opened_by_name_snapshot: string;
  assigned_waiter_user_id: string | null;
  assigned_waiter_name_snapshot: string;
  guest_count: number;
  status: TableSessionStatus;
  opened_at: string;
  bill_requested_at?: string | null;
  closed_at?: string | null;
  version: number;
  opening_operation_id?: string | null;
  commerce_client_order_token?: string | null;
  sync_status?: 'synced' | 'requires_retry' | 'failed';
  last_sync_error?: string | null;
  tables?: TableSessionTableLink[];
}

export interface CheckAllocationItem {
  id: number;
  check_id: number;
  order_item_id: number;
  quantity: number;
  allocated_amount: number;
  product_name?: string;
  unit_price?: number;
  customizations?: string;
}

export interface OrderCheck {
  id: number;
  order_id: number;
  check_number: number;
  label: string;
  status: 'open' | 'partially_paid' | 'paid' | 'cancelled';
  subtotal: number;
  discount: number;
  total: number;
  amount_paid: number;
  split_operation_id: string | null;
  items?: CheckAllocationItem[];
}

export interface OpenTableParams {
  tableId: string;
  tableCode: string;
  branchId: string;
  restaurantId: string;
  externalBranchId?: string;
  guestCount: number;
  waiterUserId?: string | null;
  waiterName: string;
  operatorUserId?: string | null;
  operatorName: string;
  isNewTable?: boolean;
}

export interface TransferTableParams {
  sessionId: string;
  commerceOrderId?: number | null;
  fromTableId: string;
  toTableId: string;
  toTableCode: string;
  operatorName: string;
  expectedVersion?: number;
}

export interface MergeTableParams {
  sessionId: string;
  commerceOrderId?: number | null;
  primaryTableCode: string;
  secondaryTableId: string;
  secondaryTableCode: string;
  operatorName: string;
  expectedVersion?: number;
}

export function formatElapsedDuration(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return '0m';
  const totalMins = Math.round(minutes);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  return `${mins}m`;
}
