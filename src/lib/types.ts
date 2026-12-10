export type UserRole = 'admin' | 'staff' | 'viewer';

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  role_id: string | null;
  role_name: UserRole;
  department: string | null;
  phone: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  item_count?: number;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  tin: string | null;
  notes: string | null;
  is_archived: boolean;
  created_at: string;
}

export interface InventoryItem {
  id: string;
  item_code: string;
  name: string;
  category_id: string;
  description: string | null;
  unit: string;
  min_stock_level: number;
  preferred_supplier_id: string | null;
  quantity_on_hand: number;
  quantity_reserved: number;
  quantity_issued_total: number;
  unit_cost: number;
  location: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  category?: Category;
  preferred_supplier?: Supplier;
}

export type PurchaseOrderStatus =
  | 'Draft'
  | 'Pending Approval'
  | 'Approved'
  | 'Partially Received'
  | 'Fully Received'
  | 'Cancelled';

export interface PurchaseOrderItem {
  id: string;
  purchase_order_id: string;
  item_id: string;
  description: string | null;
  quantity_ordered: number;
  quantity_received: number;
  unit_cost: number;
  subtotal: number;
  item?: InventoryItem;
}

export interface PurchaseOrder {
  id: string;
  po_number: string;
  supplier_id: string;
  order_date: string;
  expected_delivery_date: string | null;
  status: PurchaseOrderStatus;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  notes: string | null;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  supplier?: Supplier;
  items?: PurchaseOrderItem[];
}

export interface PartsInRecord {
  id: string;
  reference_no: string;
  po_id: string | null;
  supplier_id: string | null;
  supplier_name: string | null;
  received_date: string;
  source_type: 'Purchase Order' | 'Direct Purchase' | 'Return' | 'Adjustment';
  delivery_receipt_no: string | null;
  remarks: string | null;
  status: 'Confirmed' | 'Reversed';
  processed_by: string | null;
  created_at: string;
  purchase_order?: { po_number: string } | null;
  processor?: { full_name: string } | null;
  items?: Array<{
    id: string;
    item_id: string;
    quantity: number;
    unit_cost: number;
    remarks: string | null;
    item?: { item_code: string; name: string; unit: string; category?: { name: string } };
  }>;
}

export type AssignmentType = 'Company Truck' | 'Heavy Equipment' | 'Maintenance' | 'Repair' | 'Other';

export interface PartsOutRecord {
  id: string;
  reference_no: string;
  issued_date: string;
  assignment_type: AssignmentType;
  vehicle_id: string | null;
  equipment_id: string | null;
  maintenance_id: string | null;
  purpose: string;
  requested_by: string;
  approved_by: string | null;
  processed_by: string | null;
  remarks: string | null;
  status: 'Confirmed' | 'Reversed';
  created_at: string;
  vehicle?: { asset_code: string; name: string; plate_number: string | null } | null;
  equipment?: { asset_code: string; name: string } | null;
  processor?: { full_name: string } | null;
  items?: Array<{
    id: string;
    item_id: string;
    quantity: number;
    remarks: string | null;
    item?: { item_code: string; name: string; unit: string };
  }>;
}

export type AssetStatus = 'Available' | 'Rented' | 'Under Maintenance' | 'Unavailable' | 'Retired';

export interface Vehicle {
  id: string;
  asset_code: string;
  name: string;
  vehicle_type: string;
  brand: string | null;
  model: string | null;
  plate_number: string | null;
  serial_number: string | null;
  description: string | null;
  acquisition_date: string | null;
  status: Exclude<AssetStatus, 'Rented'>;
  is_archived: boolean;
  created_at: string;
}

export interface Equipment {
  id: string;
  asset_code: string;
  name: string;
  equipment_type: string;
  brand: string | null;
  model: string | null;
  serial_number: string | null;
  plate_number: string | null;
  description: string | null;
  acquisition_date: string | null;
  daily_rate: number;
  status: AssetStatus;
  is_archived: boolean;
  created_at: string;
}

export interface EquipmentRental {
  id: string;
  rental_no: string;
  equipment_id: string;
  customer_name: string;
  customer_contact: string | null;
  customer_address: string | null;
  project_site: string | null;
  rental_date: string;
  expected_return_date: string;
  actual_return_date: string | null;
  daily_rate: number;
  total_amount: number;
  status: 'Active' | 'Returned' | 'Overdue' | 'Cancelled';
  notes: string | null;
  created_at: string;
  equipment?: { asset_code: string; name: string; equipment_type: string };
}

export interface MaintenanceRecord {
  id: string;
  record_no: string;
  asset_category: 'Vehicle' | 'Equipment';
  vehicle_id: string | null;
  equipment_id: string | null;
  maintenance_type: 'Preventive' | 'Repair' | 'Inspection' | 'Overhaul';
  description: string;
  start_date: string;
  completion_date: string | null;
  cost: number;
  performed_by: string | null;
  status: 'Scheduled' | 'In Progress' | 'Completed' | 'Cancelled';
  notes: string | null;
  created_at: string;
  vehicle?: { asset_code: string; name: string } | null;
  equipment?: { asset_code: string; name: string } | null;
}

export interface InventoryTransaction {
  id: string;
  transaction_no: string;
  transaction_type: 'PARTS_IN' | 'PARTS_OUT' | 'REVERSAL_IN' | 'REVERSAL_OUT' | 'ADJUSTMENT';
  reference_id: string | null;
  reference_no: string;
  item_id: string;
  quantity_change: number;
  previous_quantity: number;
  new_quantity: number;
  unit_cost: number;
  remarks: string | null;
  transaction_date: string;
  created_at: string;
  item?: { item_code: string; name: string; unit: string };
  processor?: { full_name: string } | null;
}

export interface MonthlySnapshot {
  id: string;
  year: number;
  month: number;
  item_id: string;
  beginning_qty: number;
  parts_in_qty: number;
  parts_out_qty: number;
  ending_qty: number;
  generated_at: string;
  item?: {
    item_code: string;
    name: string;
    unit: string;
    category?: { name: string };
  };
}

export interface ActivityLog {
  id: string;
  user_id: string | null;
  user_email: string | null;
  user_name: string | null;
  action: string;
  module: string;
  entity_type: string | null;
  entity_id: string | null;
  reference_no: string | null;
  previous_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  remarks: string | null;
  created_at: string;
}
