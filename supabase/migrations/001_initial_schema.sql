-- ============================================================================
-- BossTradingSystem: Business Inventory & Heavy Equipment Management System
-- Migration 001: Core Relational Schema, Indexes, Sequences, and RLS Policies
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ROLES, PERMISSIONS & USER PROFILES
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE CHECK (name IN ('admin', 'staff', 'viewer')),
  label TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  module TEXT NOT NULL,
  description TEXT
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role_id UUID REFERENCES public.roles(id),
  role_name TEXT NOT NULL DEFAULT 'viewer' CHECK (role_name IN ('admin', 'staff', 'viewer')),
  department TEXT,
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.roles (name, label, description) VALUES
  ('admin', 'Administrator', 'Full system access including user management, PO approvals, and settings.'),
  ('staff', 'Inventory Staff', 'Manage inventory viewing, Parts In, Parts Out, and equipment operations.'),
  ('viewer', 'Management / Viewer', 'Read-only access to dashboard, reports, purchase orders, and fleet.')
ON CONFLICT (name) DO NOTHING;

-- Helper functions for RLS (SECURITY DEFINER avoids recursive RLS checks)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT role_name FROM public.user_profiles WHERE id = auth.uid() AND is_active = true),
    'none'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() = 'admin';
$$;

CREATE OR REPLACE FUNCTION public.is_staff_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() IN ('admin', 'staff');
$$;

CREATE OR REPLACE FUNCTION public.is_authenticated_active()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() IN ('admin', 'staff', 'viewer');
$$;

-- Trigger to auto-create profile when a new auth.users row is created
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_role_id UUID;
BEGIN
  v_role := COALESCE(NEW.raw_user_meta_data->>'role_name', 'viewer');
  IF v_role NOT IN ('admin', 'staff', 'viewer') THEN
    v_role := 'viewer';
  END IF;
  SELECT id INTO v_role_id FROM public.roles WHERE name = v_role;

  INSERT INTO public.user_profiles (id, full_name, email, role_id, role_name, is_active)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    v_role_id,
    v_role,
    true
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- 2. CATEGORIES & SUPPLIERS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  tin TEXT,
  notes TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 3. PARTS LISTS & INVENTORY ITEMS
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  description TEXT,
  unit TEXT NOT NULL DEFAULT 'pcs',
  min_stock_level NUMERIC(12,2) NOT NULL DEFAULT 5 CHECK (min_stock_level >= 0),
  preferred_supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  quantity_on_hand NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  quantity_reserved NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0),
  quantity_issued_total NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (quantity_issued_total >= 0),
  unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  location TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_items_category ON public.inventory_items(category_id);
CREATE INDEX IF NOT EXISTS idx_inventory_items_code ON public.inventory_items(item_code);
CREATE INDEX IF NOT EXISTS idx_inventory_items_name ON public.inventory_items(name);

-- ----------------------------------------------------------------------------
-- 4. PURCHASE ORDERS
-- ----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.po_number_seq START 1;

CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number TEXT NOT NULL UNIQUE,
  supplier_id UUID NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expected_delivery_date DATE,
  status TEXT NOT NULL DEFAULT 'Draft' CHECK (
    status IN ('Draft', 'Pending Approval', 'Approved', 'Partially Received', 'Fully Received', 'Cancelled')
  ),
  subtotal NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_by UUID REFERENCES public.user_profiles(id),
  approved_by UUID REFERENCES public.user_profiles(id),
  approved_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES public.user_profiles(id),
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id UUID NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  description TEXT,
  quantity_ordered NUMERIC(12,2) NOT NULL CHECK (quantity_ordered > 0),
  quantity_received NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
  unit_cost NUMERIC(14,2) NOT NULL CHECK (unit_cost >= 0),
  subtotal NUMERIC(14,2) GENERATED ALWAYS AS (quantity_ordered * unit_cost) STORED,
  CHECK (quantity_received <= quantity_ordered)
);

CREATE INDEX IF NOT EXISTS idx_po_status ON public.purchase_orders(status);
CREATE INDEX IF NOT EXISTS idx_po_supplier ON public.purchase_orders(supplier_id);
CREATE INDEX IF NOT EXISTS idx_poi_po ON public.purchase_order_items(purchase_order_id);

-- ----------------------------------------------------------------------------
-- 5. VEHICLES & HEAVY EQUIPMENT
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  brand TEXT,
  model TEXT,
  plate_number TEXT,
  serial_number TEXT,
  description TEXT,
  acquisition_date DATE,
  status TEXT NOT NULL DEFAULT 'Available' CHECK (
    status IN ('Available', 'Under Maintenance', 'Unavailable', 'Retired')
  ),
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.equipment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  equipment_type TEXT NOT NULL,
  brand TEXT,
  model TEXT,
  serial_number TEXT,
  plate_number TEXT,
  description TEXT,
  acquisition_date DATE,
  daily_rate NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (daily_rate >= 0),
  status TEXT NOT NULL DEFAULT 'Available' CHECK (
    status IN ('Available', 'Rented', 'Under Maintenance', 'Unavailable', 'Retired')
  ),
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS public.rental_no_seq START 1;

CREATE TABLE IF NOT EXISTS public.equipment_rentals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rental_no TEXT NOT NULL UNIQUE,
  equipment_id UUID NOT NULL REFERENCES public.equipment(id) ON DELETE RESTRICT,
  customer_name TEXT NOT NULL,
  customer_contact TEXT,
  customer_address TEXT,
  project_site TEXT,
  rental_date DATE NOT NULL,
  expected_return_date DATE NOT NULL,
  actual_return_date DATE,
  daily_rate NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (
    status IN ('Active', 'Returned', 'Overdue', 'Cancelled')
  ),
  notes TEXT,
  released_by UUID REFERENCES public.user_profiles(id),
  returned_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (expected_return_date >= rental_date)
);

CREATE INDEX IF NOT EXISTS idx_rentals_equipment ON public.equipment_rentals(equipment_id);
CREATE INDEX IF NOT EXISTS idx_rentals_status ON public.equipment_rentals(status);

CREATE SEQUENCE IF NOT EXISTS public.maintenance_no_seq START 1;

CREATE TABLE IF NOT EXISTS public.maintenance_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  record_no TEXT NOT NULL UNIQUE,
  asset_category TEXT NOT NULL CHECK (asset_category IN ('Vehicle', 'Equipment')),
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE RESTRICT,
  equipment_id UUID REFERENCES public.equipment(id) ON DELETE RESTRICT,
  maintenance_type TEXT NOT NULL CHECK (maintenance_type IN ('Preventive', 'Repair', 'Inspection', 'Overhaul')),
  description TEXT NOT NULL,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  completion_date DATE,
  cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  performed_by TEXT,
  status TEXT NOT NULL DEFAULT 'In Progress' CHECK (
    status IN ('Scheduled', 'In Progress', 'Completed', 'Cancelled')
  ),
  notes TEXT,
  created_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (asset_category = 'Vehicle' AND vehicle_id IS NOT NULL AND equipment_id IS NULL) OR
    (asset_category = 'Equipment' AND equipment_id IS NOT NULL AND vehicle_id IS NULL)
  )
);

-- ----------------------------------------------------------------------------
-- 6. PARTS IN & PARTS OUT
-- ----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.parts_in_seq START 1;
CREATE SEQUENCE IF NOT EXISTS public.parts_out_seq START 1;

CREATE TABLE IF NOT EXISTS public.parts_in (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_no TEXT NOT NULL UNIQUE,
  po_id UUID REFERENCES public.purchase_orders(id) ON DELETE SET NULL,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  supplier_name TEXT,
  received_date DATE NOT NULL DEFAULT CURRENT_DATE,
  source_type TEXT NOT NULL DEFAULT 'Purchase Order' CHECK (
    source_type IN ('Purchase Order', 'Direct Purchase', 'Return', 'Adjustment')
  ),
  delivery_receipt_no TEXT,
  remarks TEXT,
  status TEXT NOT NULL DEFAULT 'Confirmed' CHECK (status IN ('Confirmed', 'Reversed')),
  processed_by UUID REFERENCES public.user_profiles(id),
  reversed_by UUID REFERENCES public.user_profiles(id),
  reversed_at TIMESTAMPTZ,
  reversal_reason TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.parts_in_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parts_in_id UUID NOT NULL REFERENCES public.parts_in(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  po_item_id UUID REFERENCES public.purchase_order_items(id) ON DELETE SET NULL,
  quantity NUMERIC(12,2) NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  remarks TEXT
);

CREATE TABLE IF NOT EXISTS public.parts_out (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_no TEXT NOT NULL UNIQUE,
  issued_date DATE NOT NULL DEFAULT CURRENT_DATE,
  assignment_type TEXT NOT NULL CHECK (
    assignment_type IN ('Company Truck', 'Heavy Equipment', 'Maintenance', 'Repair', 'Other')
  ),
  vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  equipment_id UUID REFERENCES public.equipment(id) ON DELETE SET NULL,
  maintenance_id UUID REFERENCES public.maintenance_records(id) ON DELETE SET NULL,
  purpose TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  approved_by TEXT,
  processed_by UUID REFERENCES public.user_profiles(id),
  remarks TEXT,
  status TEXT NOT NULL DEFAULT 'Confirmed' CHECK (status IN ('Confirmed', 'Reversed')),
  reversed_by UUID REFERENCES public.user_profiles(id),
  reversed_at TIMESTAMPTZ,
  reversal_reason TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.parts_out_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parts_out_id UUID NOT NULL REFERENCES public.parts_out(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  quantity NUMERIC(12,2) NOT NULL CHECK (quantity > 0),
  remarks TEXT
);

-- ----------------------------------------------------------------------------
-- 7. CENTRALIZED INVENTORY TRANSACTIONS, MONTHLY SNAPSHOTS, LOGS, ATTACHMENTS
-- ----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.inv_txn_seq START 1;

CREATE TABLE IF NOT EXISTS public.inventory_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_no TEXT NOT NULL UNIQUE,
  transaction_type TEXT NOT NULL CHECK (
    transaction_type IN ('PARTS_IN', 'PARTS_OUT', 'REVERSAL_IN', 'REVERSAL_OUT', 'ADJUSTMENT')
  ),
  reference_id UUID,
  reference_no TEXT NOT NULL,
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  quantity_change NUMERIC(12,2) NOT NULL,
  previous_quantity NUMERIC(12,2) NOT NULL,
  new_quantity NUMERIC(12,2) NOT NULL,
  unit_cost NUMERIC(14,2) DEFAULT 0,
  remarks TEXT,
  processed_by UUID REFERENCES public.user_profiles(id),
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inv_txn_item ON public.inventory_transactions(item_id);
CREATE INDEX IF NOT EXISTS idx_inv_txn_date ON public.inventory_transactions(transaction_date);
CREATE INDEX IF NOT EXISTS idx_inv_txn_type ON public.inventory_transactions(transaction_type);

CREATE TABLE IF NOT EXISTS public.monthly_inventory_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year INTEGER NOT NULL CHECK (year >= 2000 AND year <= 2100),
  month INTEGER NOT NULL CHECK (month >= 1 AND month <= 12),
  item_id UUID NOT NULL REFERENCES public.inventory_items(id) ON DELETE RESTRICT,
  beginning_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
  parts_in_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
  parts_out_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
  ending_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
  generated_by UUID REFERENCES public.user_profiles(id),
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(year, month, item_id)
);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.user_profiles(id),
  user_email TEXT,
  user_name TEXT,
  action TEXT NOT NULL,
  module TEXT NOT NULL,
  entity_type TEXT,
  entity_id UUID,
  reference_no TEXT,
  previous_values JSONB,
  new_values JSONB,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON public.activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_module ON public.activity_logs(module);

CREATE TABLE IF NOT EXISTS public.attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('parts_in', 'parts_out', 'purchase_order', 'maintenance', 'rental')),
  entity_id UUID NOT NULL,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size BIGINT,
  mime_type TEXT,
  uploaded_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 8. UPDATED_AT TRIGGER HELPER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'user_profiles', 'categories', 'suppliers', 'inventory_items',
    'purchase_orders', 'vehicles', 'equipment', 'equipment_rentals', 'maintenance_records'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', t, t);
  END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_rentals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parts_in ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parts_in_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parts_out ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parts_out_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_inventory_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;

-- Read access for all active authenticated users
CREATE POLICY "Active users can read roles" ON public.roles FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Active users can read permissions" ON public.permissions FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Active users can read role_permissions" ON public.role_permissions FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Users can read own profile or admin reads all" ON public.user_profiles FOR SELECT USING (id = auth.uid() OR public.is_admin() OR public.is_authenticated_active());
CREATE POLICY "Admin can manage user_profiles" ON public.user_profiles FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Categories & Suppliers: all active read; admin writes (staff can create/read)
CREATE POLICY "Active users read categories" ON public.categories FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Admin manages categories" ON public.categories FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Active users read suppliers" ON public.suppliers FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin manage suppliers" ON public.suppliers FOR ALL USING (public.is_staff_or_admin()) WITH CHECK (public.is_staff_or_admin());

-- Inventory items: all active read; Admin & Staff can insert/update (archive only by admin)
CREATE POLICY "Active users read inventory" ON public.inventory_items FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Admin manages inventory" ON public.inventory_items FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "Staff updates inventory" ON public.inventory_items FOR UPDATE USING (public.is_staff_or_admin()) WITH CHECK (public.is_staff_or_admin());

-- Purchase orders: all active read; Staff/Admin create/update drafts; Admin approves/cancels
CREATE POLICY "Active users read POs" ON public.purchase_orders FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin manage POs" ON public.purchase_orders FOR ALL USING (public.is_staff_or_admin()) WITH CHECK (public.is_staff_or_admin());

CREATE POLICY "Active users read PO items" ON public.purchase_order_items FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin manage PO items" ON public.purchase_order_items FOR ALL USING (public.is_staff_or_admin()) WITH CHECK (public.is_staff_or_admin());

-- Vehicles & Equipment & Rentals & Maintenance
CREATE POLICY "Active users read vehicles" ON public.vehicles FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin manage vehicles" ON public.vehicles FOR ALL USING (public.is_staff_or_admin()) WITH CHECK (public.is_staff_or_admin());

CREATE POLICY "Active users read equipment" ON public.equipment FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin manage equipment" ON public.equipment FOR ALL USING (public.is_staff_or_admin()) WITH CHECK (public.is_staff_or_admin());

CREATE POLICY "Active users read rentals" ON public.equipment_rentals FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin manage rentals" ON public.equipment_rentals FOR ALL USING (public.is_staff_or_admin()) WITH CHECK (public.is_staff_or_admin());

CREATE POLICY "Active users read maintenance" ON public.maintenance_records FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin manage maintenance" ON public.maintenance_records FOR ALL USING (public.is_staff_or_admin()) WITH CHECK (public.is_staff_or_admin());

-- Parts In / Out & Transactions
CREATE POLICY "Active users read parts_in" ON public.parts_in FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin insert parts_in" ON public.parts_in FOR INSERT WITH CHECK (public.is_staff_or_admin());
CREATE POLICY "Admin updates parts_in" ON public.parts_in FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Active users read parts_in_items" ON public.parts_in_items FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin insert parts_in_items" ON public.parts_in_items FOR INSERT WITH CHECK (public.is_staff_or_admin());

CREATE POLICY "Active users read parts_out" ON public.parts_out FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin insert parts_out" ON public.parts_out FOR INSERT WITH CHECK (public.is_staff_or_admin());
CREATE POLICY "Admin updates parts_out" ON public.parts_out FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Active users read parts_out_items" ON public.parts_out_items FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin insert parts_out_items" ON public.parts_out_items FOR INSERT WITH CHECK (public.is_staff_or_admin());

CREATE POLICY "Active users read inventory_transactions" ON public.inventory_transactions FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin insert inventory_transactions" ON public.inventory_transactions FOR INSERT WITH CHECK (public.is_staff_or_admin());

CREATE POLICY "Active users read monthly_snapshots" ON public.monthly_inventory_snapshots FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin manage monthly_snapshots" ON public.monthly_inventory_snapshots FOR ALL USING (public.is_staff_or_admin()) WITH CHECK (public.is_staff_or_admin());

CREATE POLICY "Active users read activity_logs" ON public.activity_logs FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Active users insert activity_logs" ON public.activity_logs FOR INSERT WITH CHECK (public.is_authenticated_active());

CREATE POLICY "Active users read attachments" ON public.attachments FOR SELECT USING (public.is_authenticated_active());
CREATE POLICY "Staff/Admin manage attachments" ON public.attachments FOR ALL USING (public.is_staff_or_admin()) WITH CHECK (public.is_staff_or_admin());

-- Storage bucket for delivery receipts & attachments
INSERT INTO storage.buckets (id, name, public)
VALUES ('attachments', 'attachments', false)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Authenticated users read attachments bucket"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'attachments' AND public.is_authenticated_active());

CREATE POLICY "Staff/Admin upload attachments bucket"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'attachments' AND public.is_staff_or_admin());
