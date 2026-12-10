import type { SupabaseClient } from '@supabase/supabase-js';
import type { InventoryItem, UserProfile, UserRole } from '@/lib/types';
import { fetchAllInventoryItems } from '@/lib/supabase/queries';
import { formatCurrency, formatDate, formatNumber, getStockStatus } from '@/lib/utils';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface SuggestedPrompt {
  category: string;
  question: string;
}

export function getSuggestedPromptsForRole(role: UserRole): SuggestedPrompt[] {
  const common: SuggestedPrompt[] = [
    { category: 'Inventory', question: 'How many active inventory items do we have?' },
    { category: 'Inventory', question: 'Which items are currently low in stock?' },
    { category: 'Inventory', question: 'Show me the out-of-stock items.' },
    { category: 'Purchasing', question: 'What purchase orders are still pending?' },
    { category: 'Fleet', question: 'How many trucks are registered?' },
    { category: 'Fleet', question: 'Which equipment is currently under maintenance?' },
  ];

  if (role === 'admin') {
    return [
      ...common,
      { category: 'Transactions', question: "Summarize today's Parts In transactions." },
      { category: 'Transactions', question: 'How many units were issued this month?' },
      { category: 'Reports', question: 'Summarize our current inventory status.' },
      { category: 'Reports', question: 'Give me a monthly inventory summary.' },
      { category: 'Audit', question: 'Summarize the recent system activities.' },
    ];
  }

  if (role === 'staff') {
    return [
      ...common,
      { category: 'Transactions', question: "Summarize today's Parts In transactions." },
      { category: 'Transactions', question: 'Show the recent Parts Out records.' },
      { category: 'Transactions', question: 'How many units were issued this month?' },
      { category: 'Activity', question: 'Summarize my recent activity history.' },
    ];
  }

  // viewer
  return [
    ...common,
    { category: 'Fleet', question: 'Show the available rental records.' },
    { category: 'Reports', question: 'Summarize our current inventory status.' },
    { category: 'Reports', question: 'Give me a monthly inventory summary.' },
  ];
}

function includesAny(text: string, terms: string[]): boolean {
  return terms.some((t) => text.includes(t));
}

function extractSearchTerm(q: string): string | null {
  const codeMatch = q.match(/\b(prt-\d+|demo-[a-z0-9-]+|po-[a-z0-9-]+|pin-[a-z0-9-]+|pout-[a-z0-9-]+)\b/i);
  if (codeMatch) return codeMatch[1];
  const quoted = q.match(/["']([^"']+)["']/);
  if (quoted) return quoted[1];
  return null;
}

export async function generateBossReply(
  supabase: SupabaseClient,
  profile: UserProfile,
  message: string,
  history: ChatTurn[] = []
): Promise<string> {
  const rawQ = message.trim();
  const q = rawQ.toLowerCase();
  const role = profile.role_name;

  // Resolve follow-up context from previous user turn if the message is short/ambiguous
  const prevUserTurn = [...history]
    .reverse()
    .find((h) => h.role === 'user')?.content.toLowerCase() ?? '';

  const isFollowUp =
    q.length < 55 &&
    includesAny(q, [
      'more',
      'detail',
      'those',
      'them',
      'they',
      'their',
      'that role',
      'list',
      'show all',
      'what about',
      'explain',
      'summarize that',
      'how many',
      'who are',
      'active',
      'restricted',
      'cannot',
      "can't",
      'compare',
      'difference',
    ]);
  const effectiveQ = isFollowUp && prevUserTurn ? `${prevUserTurn} ${q}` : q;

  // 1. STRICT ROLE-BASED RESTRICTION CHECKS
  if (includesAny(q, ['password', 'secret', 'api key', 'service_role', 'credential', 'token'])) {
    return [
      '### Access Restricted',
      'For security reasons, I cannot access or disclose passwords, API keys, tokens, or confidential credentials.',
    ].join('\n\n');
  }

  if (
    role !== 'admin' &&
    includesAny(q, ['user account', 'employee account', 'users & backup', 'backup', 'suspend', 'delete user', 'all employee'])
  ) {
    return [
      '### Administrator Access Required',
      `Your account (**${profile.full_name}**, role: **${role === 'staff' ? 'Inventory Staff' : 'Viewer'}**) does not have permission to access **Users & Backup**, employee account management, or database backups. Please contact an **Administrator**.`,
    ].join('\n\n');
  }

  if (
    role === 'viewer' &&
    includesAny(q, ['activity log', 'audit log', 'parts in', 'parts out', 'record transaction', 'issue parts', 'add new'])
  ) {
    return [
      '### Viewer Read-Only Restriction',
      'As a **Viewer**, you have read-only access to **Inventory**, **Parts Lists**, **Categories**, **Suppliers**, **Purchase Orders**, **Vehicle List & Rentals**, **Monthly Inventory**, and **Reports**.',
      'You cannot access **Parts In**, **Parts Out**, **Activity Logs**, or perform/modify transactions.',
    ].join('\n\n');
  }

  if (
    role === 'staff' &&
    includesAny(q, ['monthly inventory', 'category list', 'categories', 'supplier', 'reports center'])
  ) {
    return [
      '### Role Scope Notice',
      'As **Inventory Staff**, your workspace is focused on **Inventory**, **Parts Lists**, **Parts In**, **Parts Out**, **Purchase Orders**, **Vehicle List**, and **your own Activity History**.',
      'Categories, Suppliers, Monthly Inventory snapshots, and Reports Center are managed by Administrators and Viewers.',
    ].join('\n\n');
  }

  // 2. SYSTEM HELP / HOW-TO QUESTIONS
  if (includesAny(q, ['how do i', 'how to', 'explain', 'what is', 'help me use'])) {
    if (includesAny(q, ['parts in'])) {
      return role === 'viewer'
        ? '### Parts In (Restricted)\nYour Viewer account has read-only access and cannot record Parts In transactions.'
        : [
            '### How to Record Parts In',
            '1. Open **Parts In** from the sidebar.',
            '2. Click **+ Add New** in the top-right banner.',
            '3. Choose the **Source Type** (`Purchase Order`, `Direct Purchase`, `Return`, or `Adjustment`). If linked to an approved PO, items auto-populate.',
            '4. Verify quantities and unit costs, then submit — inventory stock updates automatically.',
          ].join('\n');
    }
    if (includesAny(q, ['parts out'])) {
      return role === 'viewer'
        ? '### Parts Out (Restricted)\nYour Viewer account has read-only access and cannot issue Parts Out.'
        : [
            '### How to Issue Parts Out',
            '1. Open **Parts Out** from the sidebar and click **+ Add New**.',
            '2. Select the **Assignment Type** (`Company Truck`, `Heavy Equipment`, `Maintenance`, `Repair`, or `Other`) and choose the corresponding vehicle/equipment.',
            '3. Add items and quantities (validated so stock cannot go negative) and confirm.',
          ].join('\n');
    }
    if (includesAny(q, ['monthly inventory'])) {
      return [
        '### How Monthly Inventory Works',
        '- Ending inventory is calculated from verified transactions: **Beginning Inventory + Parts In − Parts Out = Ending Inventory**.',
        '- Click **Generate / Refresh Snapshot** on the **Monthly Inventory** page to compute the selected month, or **+ Add New** to record a physical count adjustment.',
      ].join('\n');
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);

  // 2.5. ROLE & INVENTORY STAFF QUERIES (Must run BEFORE generic 'inventory' keyword matching)
  const isRoleComparison =
    includesAny(effectiveQ, ['difference', 'compare', ' vs ', 'versus']) &&
    includesAny(effectiveQ, ['staff', 'admin', 'administrator', 'viewer']);

  const isInventoryStaffQuery =
    includesAny(effectiveQ, [
      'inventory staff',
      'staff role',
      'staff account',
      'staff member',
      'staff permission',
      'staff access',
      'staff module',
      'staff responsibilit',
      'staff restriction',
    ]) ||
    (includesAny(effectiveQ, ['staff']) &&
      includesAny(effectiveQ, [
        'how many',
        'count',
        'who',
        'role',
        'permission',
        'access',
        'module',
        'can ',
        'cannot',
        "can't",
        'allowed',
        'restrict',
        'responsib',
        'do',
      ]));

  if (isRoleComparison || isInventoryStaffQuery) {
    // A. Comparison between Administrator and Inventory Staff (only when requested)
    if (isRoleComparison) {
      return [
        '### Administrator vs. Inventory Staff',
        '| Capability | Administrator | Inventory Staff |',
        '| --- | --- | --- |',
        '| **Dashboard** | Operations Dashboard (`/dashboard`) | Staff Dashboard (`/staff/dashboard`) |',
        '| **Inventory & Parts Lists** | Full CRUD + Archive | View items, search, and check stock |',
        '| **Parts In & Parts Out** | Record & Reverse | Record Parts In & issue Parts Out |',
        '| **Purchase Orders** | Create, Approve, Cancel, View | View POs & statuses |',
        '| **Vehicle List & Rentals** | Full CRUD, Rentals & Maintenance | View trucks & heavy equipment |',
        '| **Categories & Suppliers** | Full CRUD + Archive | Not accessible |',
        '| **Monthly Inventory & Reports** | Full access + Adjustments | Not accessible |',
        '| **Activity History** | All system users (`/activity-logs`) | Own recorded activities only |',
        '| **Users & DB Backup** | Manage accounts, roles, JSON backup/restore | Not accessible |',
      ].join('\n');
    }

    // B. Live count / directory of Inventory Staff accounts
    const asksCountOrList = includesAny(effectiveQ, [
      'how many',
      'count',
      'total',
      'number of',
      'who are',
      'list',
      'active',
      'suspended',
    ]);

    if (asksCountOrList) {
      if (role !== 'admin') {
        return [
          '### Administrator Access Required',
          `Your account (**${profile.full_name}**, role: **${role === 'staff' ? 'Inventory Staff' : 'Viewer'}**) cannot view employee account counts or user directories. Only an **Administrator** can access **Users & Backup** account records.`,
        ].join('\n\n');
      }

      const { data: staffRows, error: staffErr } = await supabase
        .from('user_profiles')
        .select('full_name, department, is_active, created_at')
        .eq('role_name', 'staff')
        .order('created_at', { ascending: true });

      if (staffErr) {
        return '### Inventory Staff Accounts\nUnable to verify Inventory Staff account records from the database right now.';
      }

      const list = staffRows ?? [];
      const activeCount = list.filter((u) => u.is_active).length;
      const suspendedCount = list.length - activeCount;

      if (list.length === 0) {
        return '### Inventory Staff Accounts\nThere are currently **0** Inventory Staff accounts registered in the system.';
      }

      const tableRows = list.map(
        (u) =>
          `| ${u.full_name} | ${u.department || '—'} | ${u.is_active ? 'Active' : 'Suspended'} | ${formatDate(u.created_at)} |`
      );

      return [
        '### Inventory Staff Accounts (Live Database)',
        `- **Total Inventory Staff Accounts:** ${list.length}`,
        `- **Active:** ${activeCount}`,
        `- **Suspended:** ${suspendedCount}`,
        '',
        '| Name | Department | Status | Created |',
        '| --- | --- | --- | --- |',
        ...tableRows,
      ].join('\n');
    }

    // C. Inventory Staff Role Responsibilities, Modules, Permissions & Restrictions
    const { data: roleMeta } = await supabase
      .from('roles')
      .select('label, description')
      .eq('name', 'staff')
      .maybeSingle();

    const asksRestrictionsOnly =
      includesAny(q, ['restrict', 'cannot', "can't", 'not allowed', 'blocked']) &&
      !includesAny(q, ['permission', 'access', 'module', 'responsib', 'can do', 'what is']);

    if (asksRestrictionsOnly) {
      return [
        '### Inventory Staff — Access Restrictions',
        'In the **BOSS TRADING** system, **Inventory Staff** accounts cannot:',
        '- Access **Users & Backup** (creating, editing, suspending, or deleting employee accounts, or downloading/importing DB backups).',
        '- Change their own role or elevate permissions.',
        '- Access **Categories**, **Suppliers**, **Monthly Inventory**, or **Reports Center**.',
        '- View other employees’ activity logs (Staff only see their own recorded transactions in **Activity History**).',
        '- Approve or cancel Purchase Orders (Administrator-only).',
      ].join('\n');
    }

    return [
      '### Inventory Staff Role Overview',
      roleMeta?.description
        ? `**System Role Description:** ${roleMeta.description}`
        : '**System Role:** Daily warehouse & inventory operations role.',
      '',
      '**Accessible Sidebar Modules:**',
      '- **Staff Dashboard** (`/staff/dashboard`) — Daily operations, low-stock/out-of-stock alerts, approved PO notifications, and personal activity summary.',
      '- **Inventory** (`/inventory`) — View stock levels, search items, and check availability.',
      '- **Purchase Orders** (`/purchase-orders`) — View purchase orders and their current statuses.',
      '- **Parts In** (`/parts-in`) — Record incoming deliveries and returned parts.',
      '- **Parts Out** (`/parts-out`) — Issue parts to company trucks, heavy equipment, or maintenance jobs.',
      '- **Vehicle List** (`/vehicles`) — View registered company trucks and heavy equipment.',
      '- **Parts Lists** (`/parts-list`) — View registered parts and item details.',
      '- **Activity History** (`/activity-logs`) — View their own recorded transactions and activities.',
      '',
      '**Key Restrictions:**',
      '- Cannot access **Users & Backup**, **Categories**, **Suppliers**, **Monthly Inventory**, **Reports Center**, or other users’ activity logs.',
    ].join('\n');
  }

  // 3. SPECIFIC ENTITY SEARCH (item code, PO #, PIN #, POUT #, or item name)
  const explicitTerm = extractSearchTerm(rawQ);
  if (explicitTerm) {
    const term = explicitTerm.toLowerCase();
    const items = await fetchAllInventoryItems<InventoryItem>(supabase);
    const matchedItems = items.filter(
      (i) =>
        i.item_code.toLowerCase().includes(term) ||
        i.name.toLowerCase().includes(term) ||
        (i.description ?? '').toLowerCase().includes(term)
    );
    if (matchedItems.length > 0) {
      const rows = matchedItems.slice(0, 10).map(
        (i) =>
          `| \`${i.item_code}\` | ${i.name} | ${i.category?.name ?? '—'} | ${formatNumber(i.quantity_on_hand)} ${i.unit} | ${getStockStatus(i)} |`
      );
      return [
        `### Matching Inventory Items (${matchedItems.length} found for "${explicitTerm}")`,
        '| Code | Item Name | Category | On Hand | Status |',
        '| --- | --- | --- | ---: | --- |',
        ...rows,
      ].join('\n');
    }
  }

  // 4. INVENTORY & PARTS QUERIES
  if (
    includesAny(effectiveQ, [
      'inventory',
      'stock',
      'low stock',
      'out of stock',
      'out-of-stock',
      'sku',
      'recent item',
      'recently added',
      'parts list',
      'part',
    ]) &&
    !includesAny(effectiveQ, ['parts in', 'parts out', 'monthly inventory'])
  ) {
    const items = await fetchAllInventoryItems<InventoryItem>(supabase);
    const active = items.filter((i) => !i.is_archived);
    const totalUnits = active.reduce((s, i) => s + Number(i.quantity_on_hand), 0);
    const lowStock = active.filter((i) => getStockStatus(i) === 'Low Stock');
    const outOfStock = active.filter((i) => getStockStatus(i) === 'Out of Stock');
    const inStock = active.filter((i) => getStockStatus(i) === 'In Stock');

    if (includesAny(effectiveQ, ['out of stock', 'out-of-stock'])) {
      if (outOfStock.length === 0) {
        return '### Out-of-Stock Items\nThere are currently **0** out-of-stock items. All active items have stock on hand.';
      }
      const rows = outOfStock.slice(0, 15).map(
        (i) => `| \`${i.item_code}\` | ${i.name} | ${i.category?.name ?? '—'} | ${i.min_stock_level} ${i.unit} |`
      );
      return [
        `### Out-of-Stock Items (${outOfStock.length} total)`,
        '| Code | Item Name | Category | Min Level |',
        '| --- | --- | --- | ---: |',
        ...rows,
        outOfStock.length > 15 ? `\n*Showing first 15 of ${outOfStock.length} out-of-stock items.*` : '',
      ].join('\n');
    }

    if (includesAny(effectiveQ, ['low in stock', 'low stock', 'low-stock'])) {
      if (lowStock.length === 0) {
        return '### Low Stock Items\nThere are currently **0** low-stock items.';
      }
      const rows = lowStock.slice(0, 15).map(
        (i) =>
          `| \`${i.item_code}\` | ${i.name} | ${formatNumber(i.quantity_on_hand)} ${i.unit} | ${formatNumber(i.min_stock_level)} ${i.unit} |`
      );
      return [
        `### Low Stock Items (${lowStock.length} total)`,
        '| Code | Item Name | On Hand | Min Level |',
        '| --- | --- | ---: | ---: |',
        ...rows,
        lowStock.length > 15 ? `\n*Showing first 15 of ${lowStock.length} low-stock items.*` : '',
      ].join('\n');
    }

    if (includesAny(effectiveQ, ['recently added', 'recent item', 'newest'])) {
      const sorted = [...active]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 10);
      if (sorted.length === 0) {
        return '### Recently Added Items\nNo active inventory items are currently recorded in the database.';
      }
      const rows = sorted.map(
        (i) =>
          `| \`${i.item_code}\` | ${i.name} | ${formatNumber(i.quantity_on_hand)} ${i.unit} | ${formatDate(i.created_at)} |`
      );
      return [
        '### Most Recently Added Inventory Items',
        '| Code | Item Name | On Hand | Added Date |',
        '| --- | --- | ---: | --- |',
        ...rows,
      ].join('\n');
    }

    // Comprehensive Inventory Summary
    return [
      '### Current Inventory Status Summary',
      `- **Active SKUs:** ${formatNumber(active.length)}`,
      `- **Total Units On Hand:** ${formatNumber(totalUnits)}`,
      `- **In Stock:** ${formatNumber(inStock.length)}`,
      `- **Low Stock Alerts:** ${formatNumber(lowStock.length)}`,
      `- **Out of Stock Alerts:** ${formatNumber(outOfStock.length)}`,
      lowStock.length + outOfStock.length > 0
        ? `\n**Top Alert Items:**\n${[...outOfStock, ...lowStock]
            .slice(0, 5)
            .map((i) => `- \`${i.item_code}\` **${i.name}** — ${formatNumber(i.quantity_on_hand)} ${i.unit} (${getStockStatus(i)})`)
            .join('\n')}`
        : '\nAll active inventory items are currently at healthy stock levels.',
    ].join('\n');
  }

  // 5. PARTS IN / PARTS OUT TRANSACTIONS (Admin & Staff only)
  if (includesAny(effectiveQ, ['parts in', 'incoming', 'received today'])) {
    const isToday = includesAny(effectiveQ, ['today']);
    let query = supabase
      .from('parts_in')
      .select('reference_no, received_date, source_type, supplier_name, status, items:parts_in_items(quantity, item:inventory_items(name, unit))')
      .order('created_at', { ascending: false })
      .limit(15);
    if (isToday) query = query.eq('received_date', todayStr);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const list = data ?? [];
    if (list.length === 0) {
      return isToday
        ? `### Today's Parts In Summary (${formatDate(todayStr)})\nNo Parts In transactions have been recorded today.`
        : '### Recent Parts In Transactions\nNo Parts In records found in the database.';
    }

    const totalUnits = list.reduce(
      (sum, r) => sum + ((r.items as Array<{ quantity: number }>) ?? []).reduce((s, it) => s + Number(it.quantity), 0),
      0
    );
    const rows = list.slice(0, 10).map((r) => {
      const qty = ((r.items as Array<{ quantity: number }>) ?? []).reduce((s, it) => s + Number(it.quantity), 0);
      return `| \`${r.reference_no}\` | ${formatDate(r.received_date)} | ${r.supplier_name || r.source_type} | +${formatNumber(qty)} | ${r.status} |`;
    });

    return [
      isToday ? `### Today's Parts In Summary (${formatDate(todayStr)})` : '### Recent Parts In Transactions',
      `- **Transactions Found:** ${list.length}`,
      `- **Total Units Received:** +${formatNumber(totalUnits)}`,
      '',
      '| Reference # | Date | Supplier / Source | Units | Status |',
      '| --- | --- | --- | ---: | --- |',
      ...rows,
    ].join('\n');
  }

  if (includesAny(effectiveQ, ['parts out', 'issued', 'outgoing', 'released'])) {
    const isMonth = includesAny(effectiveQ, ['this month', 'month']);
    const [{ data: recs, error }, { data: monthTxns }] = await Promise.all([
      supabase
        .from('parts_out')
        .select('reference_no, issued_date, assignment_type, requested_by, status, items:parts_out_items(quantity)')
        .order('created_at', { ascending: false })
        .limit(15),
      supabase
        .from('inventory_transactions')
        .select('quantity_change')
        .eq('transaction_type', 'PARTS_OUT')
        .gte('transaction_date', monthStart),
    ]);
    if (error) throw new Error(error.message);

    const issuedMonthUnits = (monthTxns ?? []).reduce((s, t) => s + Math.abs(Number(t.quantity_change)), 0);
    const list = recs ?? [];

    if (isMonth) {
      return [
        `### Monthly Parts Out Summary (Since ${formatDate(monthStart)})`,
        `- **Total Units Issued This Month:** ${formatNumber(issuedMonthUnits)}`,
        `- **Recent Releases Logged:** ${list.length}`,
      ].join('\n');
    }

    if (list.length === 0) {
      return '### Recent Parts Out Records\nNo Parts Out transactions have been recorded yet.';
    }

    const rows = list.slice(0, 10).map((r) => {
      const qty = ((r.items as Array<{ quantity: number }>) ?? []).reduce((s, it) => s + Number(it.quantity), 0);
      return `| \`${r.reference_no}\` | ${formatDate(r.issued_date)} | ${r.assignment_type} | ${r.requested_by} | -${formatNumber(qty)} | ${r.status} |`;
    });

    return [
      '### Recent Parts Out Records',
      `- **Units Issued This Month:** ${formatNumber(issuedMonthUnits)}`,
      '',
      '| Reference # | Date | Assignment | Requested By | Units | Status |',
      '| --- | --- | --- | --- | ---: | --- |',
      ...rows,
    ].join('\n');
  }

  // 6. PURCHASE ORDERS
  if (includesAny(effectiveQ, ['purchase order', 'po ', 'pos', 'pending order', 'purchasing'])) {
    const { data: pos, error } = await supabase
      .from('purchase_orders')
      .select('po_number, order_date, total_amount, status, supplier:suppliers(name)')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);

    const list = pos ?? [];
    if (list.length === 0) {
      return '### Purchase Orders\nNo purchase orders are currently recorded in the system.';
    }

    const pendingOnly = includesAny(effectiveQ, ['pending', 'open', 'outstanding']);
    const filtered = pendingOnly
      ? list.filter((p) => ['Draft', 'Pending Approval', 'Approved', 'Partially Received'].includes(p.status))
      : list;

    const totalVal = filtered.reduce((s, p) => s + Number(p.total_amount), 0);
    const rows = filtered.slice(0, 10).map(
      (p) =>
        `| \`${p.po_number}\` | ${(p.supplier as { name?: string })?.name ?? '—'} | ${formatDate(p.order_date)} | ${formatCurrency(p.total_amount)} | ${p.status} |`
    );

    return [
      pendingOnly ? `### Pending / Open Purchase Orders (${filtered.length})` : `### Purchase Order Summary (${list.length} latest)`,
      `- **Total Value:** ${formatCurrency(totalVal)}`,
      '',
      filtered.length === 0
        ? 'No pending purchase orders found.'
        : ['| PO # | Supplier | Order Date | Amount | Status |', '| --- | --- | --- | ---: | --- |', ...rows].join('\n'),
    ].join('\n');
  }

  // 7. FLEET MANAGEMENT (Vehicles, Equipment, Rentals, Maintenance)
  if (includesAny(effectiveQ, ['truck', 'vehicle', 'equipment', 'fleet', 'rental', 'rented', 'maintenance'])) {
    const [{ data: vehicles }, { data: equipment }, { data: rentals }, { data: maint }] = await Promise.all([
      supabase.from('vehicles').select('asset_code, name, vehicle_type, plate_number, status').eq('is_archived', false),
      supabase.from('equipment').select('asset_code, name, equipment_type, status, daily_rate').eq('is_archived', false),
      supabase.from('equipment_rentals').select('rental_no, customer_name, rental_date, expected_return_date, status, equipment:equipment(name)').order('created_at', { ascending: false }).limit(15),
      supabase.from('maintenance_records').select('record_no, maintenance_type, description, start_date, status').order('created_at', { ascending: false }).limit(15),
    ]);

    const vehList = vehicles ?? [];
    const eqpList = equipment ?? [];
    const rntList = rentals ?? [];
    const mntList = maint ?? [];

    if (includesAny(effectiveQ, ['maintenance'])) {
      const underMaintVeh = vehList.filter((v) => v.status === 'Under Maintenance');
      const underMaintEqp = eqpList.filter((e) => e.status === 'Under Maintenance');
      const activeMaint = mntList.filter((m) => m.status === 'In Progress' || m.status === 'Scheduled');
      return [
        '### Fleet & Equipment Under Maintenance',
        `- **Vehicles Under Maintenance:** ${underMaintVeh.length}`,
        `- **Heavy Equipment Under Maintenance:** ${underMaintEqp.length}`,
        `- **Active Maintenance Jobs:** ${activeMaint.length}`,
        ...[...underMaintVeh.map((v) => `- Vehicle \`${v.asset_code}\` **${v.name}** (${v.plate_number || 'No Plate'})`),
          ...underMaintEqp.map((e) => `- Equipment \`${e.asset_code}\` **${e.name}**`)],
      ].join('\n');
    }

    if (includesAny(effectiveQ, ['rental', 'rented'])) {
      const availEqp = eqpList.filter((e) => e.status === 'Available');
      return [
        '### Equipment Rentals Overview',
        `- **Active / Recorded Rentals:** ${rntList.length}`,
        `- **Equipment Currently Available for Rent:** ${availEqp.length}`,
        rntList.length > 0
          ? '\n| Rental # | Equipment | Customer | Return Date | Status |\n| --- | --- | --- | --- | --- |\n' +
            rntList
              .slice(0, 8)
              .map(
                (r) =>
                  `| \`${r.rental_no}\` | ${(r.equipment as { name?: string })?.name ?? '—'} | ${r.customer_name} | ${formatDate(r.expected_return_date)} | ${r.status} |`
              )
              .join('\n')
          : '\nNo rental records found.',
      ].join('\n');
    }

    return [
      '### Fleet & Heavy Equipment Summary',
      `- **Registered Company Trucks / Vehicles:** ${vehList.length} (${vehList.filter((v) => v.status === 'Available').length} Available, ${vehList.filter((v) => v.status === 'Under Maintenance').length} Under Maintenance)`,
      `- **Registered Heavy Equipment:** ${eqpList.length} (${eqpList.filter((e) => e.status === 'Available').length} Available, ${eqpList.filter((e) => e.status === 'Rented').length} Rented, ${eqpList.filter((e) => e.status === 'Under Maintenance').length} Under Maintenance)`,
      `- **Active Rentals:** ${rntList.filter((r) => r.status === 'Active' || r.status === 'Overdue').length}`,
    ].join('\n');
  }

  // 8. MONTHLY INVENTORY SUMMARY (Admin & Viewer)
  if (includesAny(effectiveQ, ['monthly inventory', 'monthly summary', 'snapshot'])) {
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const { data: snaps } = await supabase
      .from('monthly_inventory_snapshots')
      .select('beginning_qty, parts_in_qty, parts_out_qty, ending_qty')
      .eq('year', year)
      .eq('month', month);

    const list = snaps ?? [];
    if (list.length === 0) {
      return `### Monthly Inventory Summary (${now.toLocaleString('en-US', { month: 'long', year: 'numeric' })})\nNo monthly snapshot has been generated for this month yet. Open **Monthly Inventory** and click **Generate / Refresh Snapshot**.`;
    }
    const beg = list.reduce((s, r) => s + Number(r.beginning_qty), 0);
    const inQ = list.reduce((s, r) => s + Number(r.parts_in_qty), 0);
    const outQ = list.reduce((s, r) => s + Number(r.parts_out_qty), 0);
    const end = list.reduce((s, r) => s + Number(r.ending_qty), 0);
    return [
      `### Monthly Inventory Summary (${now.toLocaleString('en-US', { month: 'long', year: 'numeric' })})`,
      `- **Items Tracked:** ${list.length}`,
      `- **Beginning Inventory:** ${formatNumber(beg)}`,
      `- **Total Parts In:** +${formatNumber(inQ)}`,
      `- **Total Parts Out:** -${formatNumber(outQ)}`,
      `- **Ending Inventory:** ${formatNumber(end)}`,
    ].join('\n');
  }

  // 9. ACTIVITY LOGS / AUDIT TRAIL (Admin sees all; Staff sees own)
  if (includesAny(effectiveQ, ['activity', 'activities', 'audit', 'recent action', 'history'])) {
    let query = supabase
      .from('activity_logs')
      .select('action, module, reference_no, user_name, remarks, created_at')
      .order('created_at', { ascending: false })
      .limit(10);
    if (role === 'staff') query = query.eq('user_id', profile.id);

    const { data: logs } = await query;
    const list = logs ?? [];
    if (list.length === 0) {
      return '### Recent System Activities\nNo activity log entries were found for your scope.';
    }
    const rows = list.map(
      (l) => `| ${l.module} | \`${l.action}\` | ${l.reference_no || '—'} | ${l.user_name || 'System'} | ${formatDate(l.created_at)} |`
    );
    return [
      role === 'staff' ? '### My Recent Activity History' : '### Recent System Activities',
      '| Module | Action | Reference | User | Date |',
      '| --- | --- | --- | --- | --- |',
      ...rows,
    ].join('\n');
  }

  // 10. CATEGORIES & SUPPLIERS (Admin & Viewer)
  if (includesAny(effectiveQ, ['categor', 'supplier', 'vendor'])) {
    const [{ data: cats }, { data: sups }] = await Promise.all([
      supabase.from('categories').select('code, name, is_archived').eq('is_archived', false),
      supabase.from('suppliers').select('code, name, phone, is_archived').eq('is_archived', false),
    ]);
    return [
      '### Master Data Summary',
      `- **Active Categories:** ${(cats ?? []).length}`,
      ...(cats ?? []).slice(0, 8).map((c) => `  - \`${c.code}\` ${c.name}`),
      `- **Active Suppliers:** ${(sups ?? []).length}`,
      ...(sups ?? []).slice(0, 8).map((s) => `  - \`${s.code}\` ${s.name}${s.phone ? ` (${s.phone})` : ''}`),
    ].join('\n');
  }

  // 11. GENERAL / OVERALL SUMMARY FALLBACK
  const [items, { count: poCount }, { count: vehCount }, { count: eqpCount }] = await Promise.all([
    fetchAllInventoryItems<InventoryItem>(supabase),
    supabase.from('purchase_orders').select('*', { count: 'exact', head: true }),
    supabase.from('vehicles').select('*', { count: 'exact', head: true }).eq('is_archived', false),
    supabase.from('equipment').select('*', { count: 'exact', head: true }).eq('is_archived', false),
  ]);
  const active = items.filter((i) => !i.is_archived);
  const lowCount = active.filter((i) => getStockStatus(i) === 'Low Stock').length;
  const outCount = active.filter((i) => getStockStatus(i) === 'Out of Stock').length;

  return [
    `### BOSS System Overview (${role === 'admin' ? 'Administrator' : role === 'staff' ? 'Inventory Staff' : 'Viewer'})`,
    `Here is a live snapshot from the **BOSS TRADING** database:`,
    `- **Active Inventory Items:** ${formatNumber(active.length)} (${lowCount} Low Stock, ${outCount} Out of Stock)`,
    `- **Purchase Orders:** ${formatNumber(poCount ?? 0)}`,
    `- **Fleet:** ${formatNumber(vehCount ?? 0)} Company Vehicles, ${formatNumber(eqpCount ?? 0)} Heavy Equipment`,
    '\nAsk me about specific items (e.g. `PRT-0001`), low-stock alerts, Purchase Orders, Parts In/Out, Fleet maintenance, or Monthly Inventory!',
  ].join('\n');
}
