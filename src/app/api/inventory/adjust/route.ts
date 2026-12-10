import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from('user_profiles')
      .select('id, email, full_name, role_name, is_active')
      .eq('id', user.id)
      .single();

    if (!profile || !profile.is_active || !['admin', 'staff'].includes(profile.role_name)) {
      return NextResponse.json({ error: 'Forbidden: insufficient permissions' }, { status: 403 });
    }

    const body = await request.json();
    const itemId = String(body.item_id ?? '').trim();
    const newQuantity = Number(body.new_quantity);
    const reason = String(body.reason ?? '').trim();
    const adjustmentDate = String(body.adjustment_date ?? new Date().toISOString().slice(0, 10)).slice(0, 10);

    if (!itemId) {
      return NextResponse.json({ error: 'Item is required.' }, { status: 400 });
    }
    if (!Number.isFinite(newQuantity) || newQuantity < 0) {
      return NextResponse.json({ error: 'New quantity must be a valid non-negative number.' }, { status: 400 });
    }
    if (!reason) {
      return NextResponse.json({ error: 'Adjustment/reconciliation reason is required.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: item, error: itemErr } = await admin
      .from('inventory_items')
      .select('id, item_code, name, quantity_on_hand, unit_cost')
      .eq('id', itemId)
      .single();

    if (itemErr || !item) {
      return NextResponse.json({ error: 'Inventory item not found.' }, { status: 404 });
    }

    const prevQty = Number(item.quantity_on_hand);
    const diff = Number((newQuantity - prevQty).toFixed(2));
    if (diff === 0) {
      return NextResponse.json({ error: 'New quantity is already equal to current stock on hand.' }, { status: 400 });
    }

    const { error: updateErr } = await admin
      .from('inventory_items')
      .update({
        quantity_on_hand: newQuantity,
        updated_at: new Date().toISOString(),
      })
      .eq('id', itemId);

    if (updateErr) throw updateErr;

    const stamp = Date.now().toString().slice(-6);
    const adjNo = `ADJ-${adjustmentDate.replace(/-/g, '')}-${stamp}`;
    const txnNo = `TXN-${adjustmentDate.replace(/-/g, '')}-${stamp}`;

    const { error: txnErr } = await admin.from('inventory_transactions').insert({
      transaction_no: txnNo,
      transaction_type: 'ADJUSTMENT',
      reference_id: itemId,
      reference_no: adjNo,
      item_id: itemId,
      quantity_change: diff,
      previous_quantity: prevQty,
      new_quantity: newQuantity,
      unit_cost: Number(item.unit_cost ?? 0),
      remarks: reason,
      processed_by: profile.id,
      transaction_date: adjustmentDate,
    });

    if (txnErr) throw txnErr;

    await admin.from('activity_logs').insert({
      user_id: profile.id,
      user_email: profile.email,
      user_name: profile.full_name,
      action: 'INVENTORY_ADJUSTMENT',
      module: 'Monthly Inventory',
      entity_type: 'inventory_items',
      entity_id: itemId,
      reference_no: adjNo,
      previous_values: { quantity_on_hand: prevQty },
      new_values: { quantity_on_hand: newQuantity, difference: diff },
      remarks: reason,
    });

    return NextResponse.json({
      reference_no: adjNo,
      previous_quantity: prevQty,
      new_quantity: newQuantity,
      difference: diff,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Adjustment failed.' },
      { status: 500 }
    );
  }
}
