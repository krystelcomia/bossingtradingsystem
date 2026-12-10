import { NextResponse } from 'next/server';
import { getCurrentUserProfile } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/server';

const VALID_ROLES = new Set(['admin', 'staff', 'viewer']);

export async function POST(request: Request) {
  try {
    const profile = await getCurrentUserProfile();
    if (!profile || profile.role_name !== 'admin') {
      return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
    }

    const body = await request.json();
    const { email, password, full_name, role_name, department } = body as {
      email: string;
      password: string;
      full_name: string;
      role_name: 'admin' | 'staff' | 'viewer';
      department?: string;
    };

    if (!email?.trim() || !password || !full_name?.trim()) {
      return NextResponse.json({ error: 'Email, password, and full name are required.' }, { status: 400 });
    }
    if (!VALID_ROLES.has(role_name)) {
      return NextResponse.json({ error: 'Invalid role selected.' }, { status: 400 });
    }

    const cleanEmail = email.trim().toLowerCase();
    const admin = createAdminClient();

    const { data: existing } = await admin
      .from('user_profiles')
      .select('id')
      .ilike('email', cleanEmail)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({ error: 'An account with this email already exists.' }, { status: 409 });
    }

    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: cleanEmail,
      password,
      email_confirm: true,
      user_metadata: { full_name: full_name.trim(), role_name },
    });

    if (createErr) {
      return NextResponse.json({ error: createErr.message }, { status: 400 });
    }

    if (created.user) {
      const { data: roleRow } = await admin.from('roles').select('id').eq('name', role_name).single();
      await admin
        .from('user_profiles')
        .update({
          full_name: full_name.trim(),
          role_name,
          role_id: roleRow?.id ?? null,
          department: department?.trim() || null,
        })
        .eq('id', created.user.id);

      await admin.from('activity_logs').insert({
        user_id: profile.id,
        user_email: profile.email,
        user_name: profile.full_name,
        action: 'USER_CREATED',
        module: 'User Management',
        entity_type: 'user_profiles',
        entity_id: created.user.id,
        new_values: { email: cleanEmail, full_name: full_name.trim(), role_name },
        remarks: `Created ${role_name} account for ${cleanEmail}`,
      });
    }

    return NextResponse.json({ user: created.user });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create user.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const profile = await getCurrentUserProfile();
    if (!profile || profile.role_name !== 'admin') {
      return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
    }

    const body = await request.json();
    const { id, full_name, email, department, role_name, is_active } = body as {
      id: string;
      full_name?: string;
      email?: string;
      department?: string;
      role_name?: 'admin' | 'staff' | 'viewer';
      is_active?: boolean;
    };

    if (!id) {
      return NextResponse.json({ error: 'User ID is required.' }, { status: 400 });
    }

    if (id === profile.id && (role_name !== undefined || is_active !== undefined)) {
      return NextResponse.json(
        { error: 'You cannot change your own role or suspend your own account.' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: target, error: targetErr } = await admin
      .from('user_profiles')
      .select('*')
      .eq('id', id)
      .single();

    if (targetErr || !target) {
      return NextResponse.json({ error: 'User account not found.' }, { status: 404 });
    }

    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    const authPatch: {
      email?: string;
      email_confirm?: boolean;
      user_metadata?: Record<string, unknown>;
      ban_duration?: string;
    } = {};

    if (full_name !== undefined && full_name.trim()) {
      patch.full_name = full_name.trim();
    }
    if (email !== undefined && email.trim()) {
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail !== target.email.toLowerCase()) {
        const { data: dup } = await admin
          .from('user_profiles')
          .select('id')
          .ilike('email', cleanEmail)
          .neq('id', id)
          .maybeSingle();
        if (dup) {
          return NextResponse.json({ error: 'Another account already uses this email.' }, { status: 409 });
        }
        patch.email = cleanEmail;
        authPatch.email = cleanEmail;
        authPatch.email_confirm = true;
      }
    }
    if (department !== undefined) {
      patch.department = department.trim() || null;
    }
    if (role_name !== undefined) {
      if (!VALID_ROLES.has(role_name)) {
        return NextResponse.json({ error: 'Invalid role selected.' }, { status: 400 });
      }
      const { data: roleRow } = await admin.from('roles').select('id').eq('name', role_name).single();
      patch.role_name = role_name;
      if (roleRow) patch.role_id = roleRow.id;
    }
    if (typeof is_active === 'boolean') {
      patch.is_active = is_active;
      authPatch.ban_duration = is_active ? 'none' : '876000h';
    }

    if (patch.full_name || patch.role_name) {
      authPatch.user_metadata = {
        full_name: (patch.full_name as string) ?? target.full_name,
        role_name: (patch.role_name as string) ?? target.role_name,
      };
    }

    if (Object.keys(authPatch).length > 0) {
      const { error: authErr } = await admin.auth.admin.updateUserById(id, authPatch);
      if (authErr) {
        return NextResponse.json({ error: authErr.message }, { status: 400 });
      }
    }

    const { data: updatedProfile, error } = await admin
      .from('user_profiles')
      .update(patch)
      .eq('id', id)
      .select('*')
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    const action =
      typeof is_active === 'boolean' && Object.keys(patch).length <= 2
        ? is_active
          ? 'USER_ACTIVATED'
          : 'USER_SUSPENDED'
        : 'USER_UPDATED';

    await admin.from('activity_logs').insert({
      user_id: profile.id,
      user_email: profile.email,
      user_name: profile.full_name,
      action,
      module: 'User Management',
      entity_type: 'user_profiles',
      entity_id: id,
      previous_values: {
        full_name: target.full_name,
        email: target.email,
        role_name: target.role_name,
        is_active: target.is_active,
      },
      new_values: patch,
      remarks: `${action} for ${target.email}`,
    });

    return NextResponse.json({ success: true, user: updatedProfile });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update user.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const profile = await getCurrentUserProfile();
    if (!profile || profile.role_name !== 'admin') {
      return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
    }

    const { id } = (await request.json()) as { id: string };
    if (!id) {
      return NextResponse.json({ error: 'User ID is required.' }, { status: 400 });
    }
    if (id === profile.id) {
      return NextResponse.json({ error: 'You cannot delete your own administrator account.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: target, error: targetErr } = await admin
      .from('user_profiles')
      .select('id, email, full_name, role_name')
      .eq('id', id)
      .single();

    if (targetErr || !target) {
      return NextResponse.json({ error: 'User account not found.' }, { status: 404 });
    }

    // Preserve historical records and audit logs by detaching foreign-key references before deleting auth user
    await Promise.all([
      admin.from('inventory_items').update({ created_by: null }).eq('created_by', id),
      admin.from('purchase_orders').update({ created_by: null }).eq('created_by', id),
      admin.from('purchase_orders').update({ approved_by: null }).eq('approved_by', id),
      admin.from('parts_in').update({ processed_by: null }).eq('processed_by', id),
      admin.from('parts_in').update({ reversed_by: null }).eq('reversed_by', id),
      admin.from('parts_out').update({ processed_by: null }).eq('processed_by', id),
      admin.from('parts_out').update({ reversed_by: null }).eq('reversed_by', id),
      admin.from('inventory_transactions').update({ processed_by: null }).eq('processed_by', id),
      admin.from('equipment_rentals').update({ released_by: null }).eq('released_by', id),
      admin.from('equipment_rentals').update({ returned_by: null }).eq('returned_by', id),
      admin.from('maintenance_records').update({ created_by: null }).eq('created_by', id),
      admin.from('monthly_inventory_snapshots').update({ generated_by: null }).eq('generated_by', id),
      admin.from('attachments').update({ uploaded_by: null }).eq('uploaded_by', id),
      admin.from('activity_logs').update({ user_id: null }).eq('user_id', id),
    ]);

    const { error: delAuthErr } = await admin.auth.admin.deleteUser(id);
    if (delAuthErr) {
      return NextResponse.json({ error: delAuthErr.message }, { status: 400 });
    }

    await admin.from('activity_logs').insert({
      user_id: profile.id,
      user_email: profile.email,
      user_name: profile.full_name,
      action: 'USER_DELETED',
      module: 'User Management',
      entity_type: 'user_profiles',
      entity_id: id,
      previous_values: target,
      remarks: `Deleted account ${target.email} (${target.role_name}); historical records preserved.`,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete user.' },
      { status: 500 }
    );
  }
}
