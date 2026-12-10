-- ============================================================================
-- BossTradingSystem: Migration 003
-- Excel-aligned columns, staff inventory insert policy, and Monthly Adjustment RPC
-- ============================================================================

-- 1. Inventory Items: Excel masterlist attributes & import review flags
ALTER TABLE public.inventory_items
  ADD COLUMN IF NOT EXISTS barcode TEXT,
  ADD COLUMN IF NOT EXISTS brand TEXT,
  ADD COLUMN IF NOT EXISTS size TEXT,
  ADD COLUMN IF NOT EXISTS part_no TEXT,
  ADD COLUMN IF NOT EXISTS store_location TEXT,
  ADD COLUMN IF NOT EXISTS needs_review BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_notes TEXT;

-- 2. Vehicles & Heavy Equipment: Company, Driver, Year, Chassis
ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS company TEXT,
  ADD COLUMN IF NOT EXISTS assigned_driver TEXT,
  ADD COLUMN IF NOT EXISTS year_model TEXT,
  ADD COLUMN IF NOT EXISTS chassis_no TEXT;

ALTER TABLE public.equipment
  ADD COLUMN IF NOT EXISTS company TEXT,
  ADD COLUMN IF NOT EXISTS assigned_driver TEXT,
  ADD COLUMN IF NOT EXISTS year_model TEXT,
  ADD COLUMN IF NOT EXISTS chassis_no TEXT;

-- 3. Purchase Orders: Voucher & Check payment tracking
ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS voucher_no TEXT,
  ADD COLUMN IF NOT EXISTS payment_mode TEXT,
  ADD COLUMN IF NOT EXISTS check_no TEXT,
  ADD COLUMN IF NOT EXISTS check_date DATE,
  ADD COLUMN IF NOT EXISTS check_amount NUMERIC(14,2),
  ADD COLUMN IF NOT EXISTS check_received_by TEXT,
  ADD COLUMN IF NOT EXISTS needs_review BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_notes TEXT;

-- 4. Parts In: Store location, Invoice, Dates, Warranty, Review flags
ALTER TABLE public.parts_in
  ADD COLUMN IF NOT EXISTS store_location TEXT,
  ADD COLUMN IF NOT EXISTS invoice_no TEXT,
  ADD COLUMN IF NOT EXISTS date_ordered DATE,
  ADD COLUMN IF NOT EXISTS date_paid DATE,
  ADD COLUMN IF NOT EXISTS warranty TEXT,
  ADD COLUMN IF NOT EXISTS needs_review BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_notes TEXT;

-- 5. Parts Out: Store location, Company, Driver/Operator, Mechanic, Review flags
ALTER TABLE public.parts_out
  ADD COLUMN IF NOT EXISTS store_location TEXT,
  ADD COLUMN IF NOT EXISTS company TEXT,
  ADD COLUMN IF NOT EXISTS driver_operator TEXT,
  ADD COLUMN IF NOT EXISTS mechanic TEXT,
  ADD COLUMN IF NOT EXISTS needs_review BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_notes TEXT;

-- 6. Allow Inventory Staff to also create new inventory items/parts when needed
DROP POLICY IF EXISTS "Staff/Admin insert inventory" ON public.inventory_items;
CREATE POLICY "Staff/Admin insert inventory" ON public.inventory_items
  FOR INSERT WITH CHECK (public.is_staff_or_admin());

-- 7. RPC: Process Inventory Adjustment / Reconciliation Record
CREATE OR REPLACE FUNCTION public.process_inventory_adjustment(
  p_item_id UUID,
  p_new_quantity NUMERIC,
  p_reason TEXT,
  p_adjustment_date DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_item RECORD;
  v_diff NUMERIC;
  v_adj_no TEXT;
  v_txn_no TEXT;
BEGIN
  IF NOT public.is_staff_or_admin() THEN
    RAISE EXCEPTION 'Unauthorized: only admin or staff can record inventory adjustments';
  END IF;

  IF p_new_quantity < 0 THEN
    RAISE EXCEPTION 'Adjusted stock quantity cannot be negative';
  END IF;

  IF COALESCE(trim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'Adjustment reason is required';
  END IF;

  SELECT * INTO v_item FROM public.inventory_items WHERE id = p_item_id FOR UPDATE;
  IF v_item IS NULL THEN
    RAISE EXCEPTION 'Inventory item not found';
  END IF;

  v_diff := p_new_quantity - v_item.quantity_on_hand;
  IF v_diff = 0 THEN
    RAISE EXCEPTION 'New quantity equals current stock on hand';
  END IF;

  UPDATE public.inventory_items
  SET quantity_on_hand = p_new_quantity,
      updated_at = now()
  WHERE id = p_item_id;

  v_adj_no := 'ADJ-' || to_char(COALESCE(p_adjustment_date, CURRENT_DATE), 'YYYYMMDD') || '-' || lpad(nextval('public.inv_txn_seq')::TEXT, 5, '0');
  v_txn_no := 'TXN-' || to_char(now(), 'YYYYMMDD') || '-' || lpad(nextval('public.inv_txn_seq')::TEXT, 5, '0');

  INSERT INTO public.inventory_transactions (
    transaction_no, transaction_type, reference_id, reference_no,
    item_id, quantity_change, previous_quantity, new_quantity,
    unit_cost, remarks, processed_by, transaction_date
  ) VALUES (
    v_txn_no, 'ADJUSTMENT', p_item_id, v_adj_no,
    p_item_id, v_diff, v_item.quantity_on_hand, p_new_quantity,
    v_item.unit_cost, p_reason, v_user_id, COALESCE(p_adjustment_date, CURRENT_DATE)
  );

  INSERT INTO public.activity_logs (
    user_id, action, module, entity_type, entity_id, reference_no,
    previous_values, new_values, remarks
  ) VALUES (
    v_user_id,
    'INVENTORY_ADJUSTMENT',
    'Monthly Inventory',
    'inventory_items',
    p_item_id,
    v_adj_no,
    jsonb_build_object('quantity_on_hand', v_item.quantity_on_hand),
    jsonb_build_object('quantity_on_hand', p_new_quantity, 'difference', v_diff),
    p_reason
  );

  RETURN jsonb_build_object(
    'reference_no', v_adj_no,
    'previous_quantity', v_item.quantity_on_hand,
    'new_quantity', p_new_quantity,
    'difference', v_diff
  );
END;
$$;
