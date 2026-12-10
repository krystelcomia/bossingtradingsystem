import { NextResponse } from 'next/server';
import { getCurrentUserProfile } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/server';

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

    if (!email || !password || !full_name) {
      return NextResponse.json({ error: 'Email, password, and full name are required.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: email.trim(),
      password,
      email_confirm: true,
      user_metadata: { full_name: full_name.trim(), role_name },
    });

    if (createErr) {
      return NextResponse.json({ error: createErr.message }, { status: 400 });
    }

    if (created.user) {
      await admin
        .from('user_profiles')
        .update({ full_name: full_name.trim(), role_name, department: department?.trim() || null })
        .eq('id', created.user.id);

      await admin.from('activity_logs').insert({
        user_id: profile.id,
        user_email: profile.email,
        user_name: profile.full_name,
        action: 'USER_CREATED',
        module: 'User Management',
        entity_type: 'user_profiles',
        entity_id: created.user.id,
        new_values: { email, role_name },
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
    const { id, role_name, is_active } = body as {
      id: string;
      role_name?: 'admin' | 'staff' | 'viewer';
      is_active?: boolean;
    };

    const admin = createAdminClient();
    const patch: Record<string, unknown> = {};
    if (role_name) {
      const { data: roleRow } = await admin.from('roles').select('id').eq('name', role_name).single();
      patch.role_name = role_name;
      if (roleRow) patch.role_id = roleRow.id;
    }
    if (typeof is_active === 'boolean') {
      patch.is_active = is_active;
    }

    const { error } = await admin.from('user_profiles').update(patch).eq('id', id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await admin.from('activity_logs').insert({
      user_id: profile.id,
      user_email: profile.email,
      user_name: profile.full_name,
      action: 'USER_UPDATED',
      module: 'User Management',
      entity_type: 'user_profiles',
      entity_id: id,
      new_values: patch,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update user.' },
      { status: 500 }
    );
  }
}
