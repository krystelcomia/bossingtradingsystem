-- ============================================================================
-- Migration 002: Atomic Database RPC Functions & Business Logic Automation
-- ============================================================================

CREATE OR REPLACE FUNCTION public.generate_ref_no(p_prefix TEXT, p_seq_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seq BIGINT;
  v_year TEXT := to_char(CURRENT_DATE, 'YYYY');
BEGIN
  EXECUTE format('SELECT nextval(%L)', 'public.' || p_seq_name) INTO v_seq;
  RETURN format('%s-%s-%s', p_prefix, v_year, lpad(v_seq::TEXT, 4, '0'));
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. PROCESS PARTS IN (Atomic Stock Increase + PO Receiving Update + Audit)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_parts_in(
  p_po_id UUID,
  p_supplier_id UUID,
  p_supplier_name TEXT,
  p_received_date DATE,
  p_source_type TEXT,
  p_delivery_receipt_no TEXT,
  p_remarks TEXT,
  p_idempotency_key TEXT,
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_user_email TEXT;
  v_user_name TEXT;
  v_existing_id UUID;
  v_parts_in_id UUID;
  v_ref_no TEXT;
  v_txn_no TEXT;
  v_item RECORD;
  v_inv RECORD;
  v_po_item RECORD;
  v_qty NUMERIC(12,2);
  v_cost NUMERIC(14,2);
  v_po_id UUID := p_po_id;
  v_all_received BOOLEAN;
  v_any_received BOOLEAN;
BEGIN
  IF NOT public.is_staff_or_admin() THEN
    RAISE EXCEPTION 'Permission denied: Inventory Staff or Administrator role required.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT id INTO v_existing_id FROM public.parts_in WHERE idempotency_key = p_idempotency_key;
    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('id', v_existing_id, 'duplicate', true);
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one item is required for Parts In.';
  END IF;

  SELECT email, full_name INTO v_user_email, v_user_name
  FROM public.user_profiles WHERE id = v_user_id;

  IF v_po_id IS NOT NULL THEN
    PERFORM 1 FROM public.purchase_orders WHERE id = v_po_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Linked Purchase Order not found.';
    END IF;
  END IF;

  v_ref_no := public.generate_ref_no('PIN', 'parts_in_seq');

  INSERT INTO public.parts_in (
    reference_no, po_id, supplier_id, supplier_name, received_date,
    source_type, delivery_receipt_no, remarks, status, processed_by, idempotency_key
  ) VALUES (
    v_ref_no, v_po_id, p_supplier_id, p_supplier_name, COALESCE(p_received_date, CURRENT_DATE),
    COALESCE(p_source_type, 'Purchase Order'), p_delivery_receipt_no, p_remarks, 'Confirmed',
    v_user_id, NULLIF(trim(p_idempotency_key), '')
  )
  RETURNING id INTO v_parts_in_id;

  FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(
    item_id UUID,
    po_item_id UUID,
    quantity NUMERIC,
    unit_cost NUMERIC,
    remarks TEXT
  )
  LOOP
    v_qty := COALESCE(v_item.quantity, 0);
    v_cost := COALESCE(v_item.unit_cost, 0);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Quantity must be greater than zero.';
    END IF;

    SELECT * INTO v_inv FROM public.inventory_items WHERE id = v_item.item_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Inventory item % not found.', v_item.item_id;
    END IF;
    IF v_inv.is_archived THEN
      RAISE EXCEPTION 'Cannot receive archived item %.', v_inv.item_code;
    END IF;

    -- Prevent duplicate / over-receiving against Purchase Order line item
    IF v_item.po_item_id IS NOT NULL THEN
      SELECT * INTO v_po_item FROM public.purchase_order_items WHERE id = v_item.po_item_id FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Purchase order line item not found.';
      END IF;
      IF (v_po_item.quantity_received + v_qty) > v_po_item.quantity_ordered THEN
        RAISE EXCEPTION 'Cannot receive % of %: exceeds remaining PO balance (%).',
          v_qty, v_inv.name, (v_po_item.quantity_ordered - v_po_item.quantity_received);
      END IF;
      UPDATE public.purchase_order_items
      SET quantity_received = quantity_received + v_qty
      WHERE id = v_item.po_item_id;
    END IF;

    INSERT INTO public.parts_in_items (parts_in_id, item_id, po_item_id, quantity, unit_cost, remarks)
    VALUES (v_parts_in_id, v_item.item_id, v_item.po_item_id, v_qty, v_cost, v_item.remarks);

    UPDATE public.inventory_items
    SET quantity_on_hand = quantity_on_hand + v_qty,
        unit_cost = CASE WHEN v_cost > 0 THEN v_cost ELSE unit_cost END
    WHERE id = v_item.item_id;

    v_txn_no := public.generate_ref_no('TXN', 'inv_txn_seq');
    INSERT INTO public.inventory_transactions (
      transaction_no, transaction_type, reference_id, reference_no, item_id,
      quantity_change, previous_quantity, new_quantity, unit_cost, remarks, processed_by, transaction_date
    ) VALUES (
      v_txn_no, 'PARTS_IN', v_parts_in_id, v_ref_no, v_item.item_id,
      v_qty, v_inv.quantity_on_hand, v_inv.quantity_on_hand + v_qty, v_cost,
      COALESCE(v_item.remarks, p_remarks), v_user_id, COALESCE(p_received_date, CURRENT_DATE)
    );
  END LOOP;

  -- Update PO receiving status if linked
  IF v_po_id IS NOT NULL THEN
    SELECT
      bool_and(quantity_received >= quantity_ordered),
      bool_or(quantity_received > 0)
    INTO v_all_received, v_any_received
    FROM public.purchase_order_items
    WHERE purchase_order_id = v_po_id;

    UPDATE public.purchase_orders
    SET status = CASE
      WHEN v_all_received THEN 'Fully Received'
      WHEN v_any_received THEN 'Partially Received'
      ELSE status
    END
    WHERE id = v_po_id AND status IN ('Approved', 'Partially Received');
  END IF;

  INSERT INTO public.activity_logs (
    user_id, user_email, user_name, action, module, entity_type, entity_id, reference_no, new_values, remarks
  ) VALUES (
    v_user_id, v_user_email, v_user_name, 'PARTS_IN_CONFIRMED', 'Parts In', 'parts_in',
    v_parts_in_id, v_ref_no, jsonb_build_object('po_id', v_po_id, 'items_count', jsonb_array_length(p_items)), p_remarks
  );

  RETURN jsonb_build_object('id', v_parts_in_id, 'reference_no', v_ref_no, 'duplicate', false);
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. PROCESS PARTS OUT (Atomic Stock Deduction + Negative Prevention + Audit)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_parts_out(
  p_issued_date DATE,
  p_assignment_type TEXT,
  p_vehicle_id UUID,
  p_equipment_id UUID,
  p_maintenance_id UUID,
  p_purpose TEXT,
  p_requested_by TEXT,
  p_approved_by TEXT,
  p_remarks TEXT,
  p_idempotency_key TEXT,
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_user_email TEXT;
  v_user_name TEXT;
  v_existing_id UUID;
  v_parts_out_id UUID;
  v_ref_no TEXT;
  v_txn_no TEXT;
  v_item RECORD;
  v_inv RECORD;
  v_qty NUMERIC(12,2);
BEGIN
  IF NOT public.is_staff_or_admin() THEN
    RAISE EXCEPTION 'Permission denied: Inventory Staff or Administrator role required.';
  END IF;

  IF p_idempotency_key IS NOT NULL AND length(trim(p_idempotency_key)) > 0 THEN
    SELECT id INTO v_existing_id FROM public.parts_out WHERE idempotency_key = p_idempotency_key;
    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('id', v_existing_id, 'duplicate', true);
    END IF;
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'At least one item is required for Parts Out.';
  END IF;

  SELECT email, full_name INTO v_user_email, v_user_name
  FROM public.user_profiles WHERE id = v_user_id;

  v_ref_no := public.generate_ref_no('POUT', 'parts_out_seq');

  INSERT INTO public.parts_out (
    reference_no, issued_date, assignment_type, vehicle_id, equipment_id,
    maintenance_id, purpose, requested_by, approved_by, processed_by, remarks, status, idempotency_key
  ) VALUES (
    v_ref_no, COALESCE(p_issued_date, CURRENT_DATE), p_assignment_type, p_vehicle_id, p_equipment_id,
    p_maintenance_id, p_purpose, p_requested_by, p_approved_by, v_user_id, p_remarks, 'Confirmed',
    NULLIF(trim(p_idempotency_key), '')
  )
  RETURNING id INTO v_parts_out_id;

  FOR v_item IN SELECT * FROM jsonb_to_recordset(p_items) AS x(
    item_id UUID,
    quantity NUMERIC,
    remarks TEXT
  )
  LOOP
    v_qty := COALESCE(v_item.quantity, 0);
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Quantity must be greater than zero.';
    END IF;

    SELECT * INTO v_inv FROM public.inventory_items WHERE id = v_item.item_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Inventory item % not found.', v_item.item_id;
    END IF;
    IF v_inv.is_archived THEN
      RAISE EXCEPTION 'Cannot issue archived item %.', v_inv.item_code;
    END IF;
    IF (v_inv.quantity_on_hand - v_inv.quantity_reserved) < v_qty THEN
      RAISE EXCEPTION 'Insufficient available stock for % (%): available %, requested %.',
        v_inv.name, v_inv.item_code, (v_inv.quantity_on_hand - v_inv.quantity_reserved), v_qty;
    END IF;

    INSERT INTO public.parts_out_items (parts_out_id, item_id, quantity, remarks)
    VALUES (v_parts_out_id, v_item.item_id, v_qty, v_item.remarks);

    UPDATE public.inventory_items
    SET quantity_on_hand = quantity_on_hand - v_qty,
        quantity_issued_total = quantity_issued_total + v_qty
    WHERE id = v_item.item_id;

    v_txn_no := public.generate_ref_no('TXN', 'inv_txn_seq');
    INSERT INTO public.inventory_transactions (
      transaction_no, transaction_type, reference_id, reference_no, item_id,
      quantity_change, previous_quantity, new_quantity, unit_cost, remarks, processed_by, transaction_date
    ) VALUES (
      v_txn_no, 'PARTS_OUT', v_parts_out_id, v_ref_no, v_item.item_id,
      -v_qty, v_inv.quantity_on_hand, v_inv.quantity_on_hand - v_qty, v_inv.unit_cost,
      COALESCE(v_item.remarks, p_purpose), v_user_id, COALESCE(p_issued_date, CURRENT_DATE)
    );
  END LOOP;

  INSERT INTO public.activity_logs (
    user_id, user_email, user_name, action, module, entity_type, entity_id, reference_no, new_values, remarks
  ) VALUES (
    v_user_id, v_user_email, v_user_name, 'PARTS_OUT_CONFIRMED', 'Parts Out', 'parts_out',
    v_parts_out_id, v_ref_no, jsonb_build_object('assignment_type', p_assignment_type, 'purpose', p_purpose), p_remarks
  );

  RETURN jsonb_build_object('id', v_parts_out_id, 'reference_no', v_ref_no, 'duplicate', false);
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. REVERSE PARTS IN / PARTS OUT (Accountability Without Deletion)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reverse_parts_in(p_parts_in_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_user_email TEXT;
  v_user_name TEXT;
  v_pi RECORD;
  v_line RECORD;
  v_inv RECORD;
  v_txn_no TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only Administrators can reverse confirmed Parts In transactions.';
  END IF;

  SELECT * INTO v_pi FROM public.parts_in WHERE id = p_parts_in_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Parts In record not found.'; END IF;
  IF v_pi.status = 'Reversed' THEN RAISE EXCEPTION 'Transaction is already reversed.'; END IF;

  SELECT email, full_name INTO v_user_email, v_user_name FROM public.user_profiles WHERE id = v_user_id;

  FOR v_line IN SELECT * FROM public.parts_in_items WHERE parts_in_id = p_parts_in_id
  LOOP
    SELECT * INTO v_inv FROM public.inventory_items WHERE id = v_line.item_id FOR UPDATE;
    IF v_inv.quantity_on_hand < v_line.quantity THEN
      RAISE EXCEPTION 'Cannot reverse: item % only has % on hand (need %).', v_inv.name, v_inv.quantity_on_hand, v_line.quantity;
    END IF;

    UPDATE public.inventory_items SET quantity_on_hand = quantity_on_hand - v_line.quantity WHERE id = v_line.item_id;

    IF v_line.po_item_id IS NOT NULL THEN
      UPDATE public.purchase_order_items
      SET quantity_received = GREATEST(0, quantity_received - v_line.quantity)
      WHERE id = v_line.po_item_id;
    END IF;

    v_txn_no := public.generate_ref_no('TXN', 'inv_txn_seq');
    INSERT INTO public.inventory_transactions (
      transaction_no, transaction_type, reference_id, reference_no, item_id,
      quantity_change, previous_quantity, new_quantity, remarks, processed_by, transaction_date
    ) VALUES (
      v_txn_no, 'REVERSAL_IN', p_parts_in_id, v_pi.reference_no, v_line.item_id,
      -v_line.quantity, v_inv.quantity_on_hand, v_inv.quantity_on_hand - v_line.quantity,
      'Reversal: ' || COALESCE(p_reason, 'Admin reversal'), v_user_id, CURRENT_DATE
    );
  END LOOP;

  UPDATE public.parts_in
  SET status = 'Reversed', reversed_by = v_user_id, reversed_at = now(), reversal_reason = p_reason
  WHERE id = p_parts_in_id;

  INSERT INTO public.activity_logs (
    user_id, user_email, user_name, action, module, entity_type, entity_id, reference_no, remarks
  ) VALUES (
    v_user_id, v_user_email, v_user_name, 'PARTS_IN_REVERSED', 'Parts In', 'parts_in', p_parts_in_id, v_pi.reference_no, p_reason
  );

  RETURN jsonb_build_object('success', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.reverse_parts_out(p_parts_out_id UUID, p_reason TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_user_email TEXT;
  v_user_name TEXT;
  v_po RECORD;
  v_line RECORD;
  v_inv RECORD;
  v_txn_no TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only Administrators can reverse confirmed Parts Out transactions.';
  END IF;

  SELECT * INTO v_po FROM public.parts_out WHERE id = p_parts_out_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Parts Out record not found.'; END IF;
  IF v_po.status = 'Reversed' THEN RAISE EXCEPTION 'Transaction is already reversed.'; END IF;

  SELECT email, full_name INTO v_user_email, v_user_name FROM public.user_profiles WHERE id = v_user_id;

  FOR v_line IN SELECT * FROM public.parts_out_items WHERE parts_out_id = p_parts_out_id
  LOOP
    SELECT * INTO v_inv FROM public.inventory_items WHERE id = v_line.item_id FOR UPDATE;
    UPDATE public.inventory_items
    SET quantity_on_hand = quantity_on_hand + v_line.quantity,
        quantity_issued_total = GREATEST(0, quantity_issued_total - v_line.quantity)
    WHERE id = v_line.item_id;

    v_txn_no := public.generate_ref_no('TXN', 'inv_txn_seq');
    INSERT INTO public.inventory_transactions (
      transaction_no, transaction_type, reference_id, reference_no, item_id,
      quantity_change, previous_quantity, new_quantity, remarks, processed_by, transaction_date
    ) VALUES (
      v_txn_no, 'REVERSAL_OUT', p_parts_out_id, v_po.reference_no, v_line.item_id,
      v_line.quantity, v_inv.quantity_on_hand, v_inv.quantity_on_hand + v_line.quantity,
      'Reversal: ' || COALESCE(p_reason, 'Admin reversal'), v_user_id, CURRENT_DATE
    );
  END LOOP;

  UPDATE public.parts_out
  SET status = 'Reversed', reversed_by = v_user_id, reversed_at = now(), reversal_reason = p_reason
  WHERE id = p_parts_out_id;

  INSERT INTO public.activity_logs (
    user_id, user_email, user_name, action, module, entity_type, entity_id, reference_no, remarks
  ) VALUES (
    v_user_id, v_user_email, v_user_name, 'PARTS_OUT_REVERSED', 'Parts Out', 'parts_out', p_parts_out_id, v_po.reference_no, p_reason
  );

  RETURN jsonb_build_object('success', true);
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. EQUIPMENT RENTAL RELEASE & RETURN (Overlap Prevention + Status Sync)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_equipment_rental(
  p_equipment_id UUID,
  p_customer_name TEXT,
  p_customer_contact TEXT,
  p_customer_address TEXT,
  p_project_site TEXT,
  p_rental_date DATE,
  p_expected_return_date DATE,
  p_daily_rate NUMERIC,
  p_notes TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_user_email TEXT;
  v_user_name TEXT;
  v_eq RECORD;
  v_overlap_count INTEGER;
  v_rental_id UUID;
  v_rental_no TEXT;
  v_days INTEGER;
  v_total NUMERIC(14,2);
BEGIN
  IF NOT public.is_staff_or_admin() THEN
    RAISE EXCEPTION 'Permission denied.';
  END IF;

  SELECT * INTO v_eq FROM public.equipment WHERE id = p_equipment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Equipment not found.'; END IF;
  IF v_eq.status IN ('Under Maintenance', 'Retired', 'Unavailable') THEN
    RAISE EXCEPTION 'Equipment % is currently % and cannot be rented.', v_eq.name, v_eq.status;
  END IF;

  SELECT COUNT(*) INTO v_overlap_count
  FROM public.equipment_rentals
  WHERE equipment_id = p_equipment_id
    AND status IN ('Active', 'Overdue')
    AND rental_date <= p_expected_return_date
    AND expected_return_date >= p_rental_date;

  IF v_overlap_count > 0 THEN
    RAISE EXCEPTION 'Equipment % already has an active rental overlapping % to %.',
      v_eq.name, p_rental_date, p_expected_return_date;
  END IF;

  v_days := GREATEST(1, (p_expected_return_date - p_rental_date) + 1);
  v_total := v_days * COALESCE(p_daily_rate, v_eq.daily_rate, 0);
  v_rental_no := public.generate_ref_no('RNT', 'rental_no_seq');

  INSERT INTO public.equipment_rentals (
    rental_no, equipment_id, customer_name, customer_contact, customer_address,
    project_site, rental_date, expected_return_date, daily_rate, total_amount, status, notes, released_by
  ) VALUES (
    v_rental_no, p_equipment_id, p_customer_name, p_customer_contact, p_customer_address,
    p_project_site, p_rental_date, p_expected_return_date, COALESCE(p_daily_rate, v_eq.daily_rate, 0),
    v_total, 'Active', p_notes, v_user_id
  )
  RETURNING id INTO v_rental_id;

  UPDATE public.equipment SET status = 'Rented' WHERE id = p_equipment_id;

  SELECT email, full_name INTO v_user_email, v_user_name FROM public.user_profiles WHERE id = v_user_id;
  INSERT INTO public.activity_logs (
    user_id, user_email, user_name, action, module, entity_type, entity_id, reference_no, new_values, remarks
  ) VALUES (
    v_user_id, v_user_email, v_user_name, 'EQUIPMENT_RENTED', 'Vehicle List', 'equipment_rentals',
    v_rental_id, v_rental_no, jsonb_build_object('equipment', v_eq.name, 'customer', p_customer_name), p_notes
  );

  RETURN jsonb_build_object('id', v_rental_id, 'rental_no', v_rental_no);
END;
$$;

CREATE OR REPLACE FUNCTION public.return_equipment_rental(
  p_rental_id UUID,
  p_actual_return_date DATE,
  p_notes TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_user_email TEXT;
  v_user_name TEXT;
  v_rnt RECORD;
  v_days INTEGER;
  v_total NUMERIC(14,2);
BEGIN
  IF NOT public.is_staff_or_admin() THEN
    RAISE EXCEPTION 'Permission denied.';
  END IF;

  SELECT * INTO v_rnt FROM public.equipment_rentals WHERE id = p_rental_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Rental record not found.'; END IF;
  IF v_rnt.status = 'Returned' THEN RAISE EXCEPTION 'Rental is already marked returned.'; END IF;

  v_days := GREATEST(1, (COALESCE(p_actual_return_date, CURRENT_DATE) - v_rnt.rental_date) + 1);
  v_total := v_days * v_rnt.daily_rate;

  UPDATE public.equipment_rentals
  SET status = 'Returned',
      actual_return_date = COALESCE(p_actual_return_date, CURRENT_DATE),
      total_amount = v_total,
      returned_by = v_user_id,
      notes = COALESCE(p_notes, notes)
  WHERE id = p_rental_id;

  UPDATE public.equipment SET status = 'Available' WHERE id = v_rnt.equipment_id AND status = 'Rented';

  SELECT email, full_name INTO v_user_email, v_user_name FROM public.user_profiles WHERE id = v_user_id;
  INSERT INTO public.activity_logs (
    user_id, user_email, user_name, action, module, entity_type, entity_id, reference_no, remarks
  ) VALUES (
    v_user_id, v_user_email, v_user_name, 'EQUIPMENT_RETURNED', 'Vehicle List', 'equipment_rentals',
    p_rental_id, v_rnt.rental_no, p_notes
  );

  RETURN jsonb_build_object('success', true);
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. MONTHLY INVENTORY SNAPSHOT GENERATOR (Beginning + In - Out = Ending)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_monthly_snapshot(p_year INTEGER, p_month INTEGER)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_start_date DATE := make_date(p_year, p_month, 1);
  v_end_date DATE := (make_date(p_year, p_month, 1) + INTERVAL '1 month - 1 day')::DATE;
  v_count INTEGER := 0;
BEGIN
  IF NOT public.is_staff_or_admin() THEN
    RAISE EXCEPTION 'Permission denied.';
  END IF;

  INSERT INTO public.monthly_inventory_snapshots (
    year, month, item_id, beginning_qty, parts_in_qty, parts_out_qty, ending_qty, generated_by, generated_at
  )
  SELECT
    p_year,
    p_month,
    i.id,
    -- Beginning = current_on_hand minus all net movements from v_start_date onward
    GREATEST(0, i.quantity_on_hand - COALESCE((
      SELECT SUM(t.quantity_change)
      FROM public.inventory_transactions t
      WHERE t.item_id = i.id AND t.transaction_date >= v_start_date
    ), 0)) AS beginning_qty,
    COALESCE((
      SELECT SUM(t.quantity_change)
      FROM public.inventory_transactions t
      WHERE t.item_id = i.id
        AND t.transaction_date BETWEEN v_start_date AND v_end_date
        AND t.transaction_type IN ('PARTS_IN', 'REVERSAL_OUT')
        AND t.quantity_change > 0
    ), 0) AS parts_in_qty,
    COALESCE((
      SELECT ABS(SUM(t.quantity_change))
      FROM public.inventory_transactions t
      WHERE t.item_id = i.id
        AND t.transaction_date BETWEEN v_start_date AND v_end_date
        AND t.transaction_type IN ('PARTS_OUT', 'REVERSAL_IN')
        AND t.quantity_change < 0
    ), 0) AS parts_out_qty,
    GREATEST(0,
      GREATEST(0, i.quantity_on_hand - COALESCE((
        SELECT SUM(t.quantity_change)
        FROM public.inventory_transactions t
        WHERE t.item_id = i.id AND t.transaction_date >= v_start_date
      ), 0))
      + COALESCE((
        SELECT SUM(t.quantity_change)
        FROM public.inventory_transactions t
        WHERE t.item_id = i.id AND t.transaction_date BETWEEN v_start_date AND v_end_date AND t.quantity_change > 0
      ), 0)
      - COALESCE((
        SELECT ABS(SUM(t.quantity_change))
        FROM public.inventory_transactions t
        WHERE t.item_id = i.id AND t.transaction_date BETWEEN v_start_date AND v_end_date AND t.quantity_change < 0
      ), 0)
    ) AS ending_qty,
    v_user_id,
    now()
  FROM public.inventory_items i
  ON CONFLICT (year, month, item_id)
  DO UPDATE SET
    beginning_qty = EXCLUDED.beginning_qty,
    parts_in_qty = EXCLUDED.parts_in_qty,
    parts_out_qty = EXCLUDED.parts_out_qty,
    ending_qty = EXCLUDED.ending_qty,
    generated_by = EXCLUDED.generated_by,
    generated_at = now();

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
