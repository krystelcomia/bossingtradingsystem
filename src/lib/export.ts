import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface ExportColumn {
  header: string;
  key: string;
}

/**
 * Ensures every downloaded filename follows the exact BOSS TRADING naming standard:
 * "[Report Name] (Boss Trading)"
 */
export function formatBossFilename(baseName: string): string {
  const cleaned = baseName
    .replace(/\.(xlsx|pdf)$/i, '')
    .replace(/\s*\(boss trading\)\s*$/i, '')
    .trim();
  return `${cleaned || 'Report'} (Boss Trading)`;
}

type ColumnKind = 'currency' | 'number' | 'date' | 'code' | 'text';

function detectColumnKind(header: string): ColumnKind {
  const h = header.toLowerCase();
  if (/(cost|amount|price|total|rate)/.test(h)) return 'currency';
  if (
    /(on hand|min stock|min level|qty|quantity|count|items|beginning|ending|parts in|parts out|net)/.test(
      h
    )
  ) {
    return 'number';
  }
  if (/(date|expected|created)/.test(h)) return 'date';
  if (/(code|status|unit|po #|po number|ref|rental #|record #|dr #)/.test(h)) {
    return 'code';
  }
  return 'text';
}

function parseNumericValue(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    // Handle pre-formatted currency/number strings like "₱1,450.00" or "1,200"
    const stripped = trimmed.replace(/[₱$,\s]/g, '');
    if (/^-?\d+(\.\d+)?$/.test(stripped)) {
      const n = Number(stripped);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

export async function exportToExcel(
  filename: string,
  sheetName: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[]
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'BOSS TRADING Inventory & Fleet Operations';
  workbook.created = new Date();

  const safeSheetName =
    sheetName.replace(/[\\/*?:[\]]/g, '').trim().slice(0, 31) || 'Report';

  const worksheet = workbook.addWorksheet(safeSheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const colKinds = columns.map((c) => detectColumnKind(c.header));

  // Compute optimal column widths based on header (including filter arrow buffer) + data
  const colWidths = columns.map((col, idx) => {
    const kind = colKinds[idx];
    let maxLen = col.header.length + 5; // Extra room for AutoFilter arrow
    for (const row of rows) {
      const raw = row[col.key];
      const str = raw === null || raw === undefined ? '' : String(raw);
      const longestLine = str
        .split(/\r?\n/)
        .reduce((m, line) => Math.max(m, line.length), 0);
      if (longestLine + 3 > maxLen) {
        maxLen = longestLine + 3;
      }
    }
    const minW = kind === 'code' || kind === 'date' ? 14 : 12;
    const maxW = kind === 'text' ? 46 : 32;
    return Math.min(Math.max(maxLen, minW), maxW);
  });

  worksheet.columns = columns.map((col, idx) => ({
    header: col.header,
    key: col.key,
    width: colWidths[idx],
  }));

  // Style Header Row (Row 1) — Charcoal with White Bold Text & Orange Accent Bottom Border
  const headerRow = worksheet.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell, colNumber) => {
    const kind = colKinds[colNumber - 1];
    cell.font = {
      name: 'Aptos',
      size: 11,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1A1D21' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal:
        kind === 'currency' || kind === 'number'
          ? 'right'
          : kind === 'date' || kind === 'code'
          ? 'center'
          : 'left',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1A1D21' } },
      left: { style: 'thin', color: { argb: 'FF2D333B' } },
      right: { style: 'thin', color: { argb: 'FF2D333B' } },
      bottom: { style: 'medium', color: { argb: 'FFF97316' } },
    };
  });

  // Add & Style Data Rows
  rows.forEach((rawRow, rowIdx) => {
    const prepared: Record<string, unknown> = {};
    columns.forEach((col, colIdx) => {
      const kind = colKinds[colIdx];
      const val = rawRow[col.key];
      if (kind === 'currency' || kind === 'number') {
        const num = parseNumericValue(val);
        prepared[col.key] = num !== null ? num : val ?? '';
      } else {
        prepared[col.key] = val ?? '';
      }
    });

    const row = worksheet.addRow(prepared);
    const isAlt = rowIdx % 2 === 1;
    let maxLines = 1;

    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const kind = colKinds[colNumber - 1];
      const colWidth = colWidths[colNumber - 1] || 16;
      const cellStr = cell.value === null || cell.value === undefined ? '' : String(cell.value);
      const explicitLines = cellStr.split(/\r?\n/);
      const wrappedCount = explicitLines.reduce(
        (acc, line) => acc + Math.max(1, Math.ceil(line.length / Math.max(1, colWidth - 3))),
        0
      );
      if (wrappedCount > maxLines) maxLines = wrappedCount;

      cell.font = {
        name: 'Aptos',
        size: 10.5,
        color: { argb: 'FF0F172A' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isAlt ? 'FFF8FAFC' : 'FFFFFFFF' },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          kind === 'currency' || kind === 'number'
            ? 'right'
            : kind === 'date' || kind === 'code'
            ? 'center'
            : 'left',
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };

      if (kind === 'currency' && typeof cell.value === 'number') {
        cell.numFmt = '₱#,##0.00';
      } else if (kind === 'number' && typeof cell.value === 'number') {
        cell.numFmt = '#,##0.##';
      }
    });

    row.height = Math.max(22, Math.min(maxLines, 6) * 15 + 6);
  });

  // Enable Excel AutoFilter across all headers
  if (columns.length > 0) {
    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, rows.length + 1), column: columns.length },
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${formatBossFilename(filename)}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportToPdf(
  filename: string,
  title: string,
  subtitle: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[],
  orientation?: 'portrait' | 'landscape'
) {
  const resolvedOrientation =
    orientation ?? (columns.length >= 6 ? 'landscape' : 'portrait');
  const doc = new jsPDF({
    orientation: resolvedOrientation,
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;

  // Branded Charcoal & Orange Header Banner on Page 1
  doc.setFillColor(20, 23, 28);
  doc.rect(marginX, 24, pageWidth - marginX * 2, 54, 'F');
  doc.setFillColor(249, 115, 22);
  doc.rect(marginX, 24, 5, 54, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(251, 146, 60);
  doc.text('BOSS TRADING • INVENTORY & FLEET OPERATIONS', marginX + 14, 40);

  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text(title, marginX + 14, 57);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${subtitle} • Generated ${new Date().toLocaleString()}`,
    marginX + 14,
    70
  );

  const colKinds = columns.map((c) => detectColumnKind(c.header));
  const columnStyles: Record<number, { halign?: 'left' | 'center' | 'right' }> =
    {};
  colKinds.forEach((kind, idx) => {
    if (kind === 'currency' || kind === 'number') {
      columnStyles[idx] = { halign: 'right' };
    } else if (kind === 'date' || kind === 'code') {
      columnStyles[idx] = { halign: 'center' };
    } else {
      columnStyles[idx] = { halign: 'left' };
    }
  });

  const head = [columns.map((c) => c.header)];
  const body = rows.map((row) =>
    columns.map((c) => String(row[c.key] ?? ''))
  );

  autoTable(doc, {
    head,
    body,
    startY: 88,
    margin: { left: marginX, right: marginX, bottom: 40 },
    showHead: 'everyPage',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 5,
      valign: 'middle',
      overflow: 'linebreak',
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
      textColor: [15, 23, 42],
    },
    headStyles: {
      fillColor: [26, 29, 33],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
      halign: 'left',
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles,
    didDrawPage: () => {
      const pageCount = doc.getNumberOfPages();
      const currentPage = doc.getCurrentPageInfo().pageNumber;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        'BOSS TRADING — Official System Report',
        marginX,
        pageHeight - 20
      );
      doc.text(
        `Page ${currentPage} of ${pageCount}`,
        pageWidth - marginX,
        pageHeight - 20,
        { align: 'right' }
      );
    },
  });

  doc.save(`${formatBossFilename(filename)}.pdf`);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCellForDisplay(val: unknown, kind: ColumnKind): string {
  if (val === null || val === undefined || val === '') return '—';
  if (kind === 'currency') {
    const num = parseNumericValue(val);
    if (num !== null) {
      return `₱${num.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    }
  }
  if (kind === 'number') {
    const num = parseNumericValue(val);
    if (num !== null) {
      return num.toLocaleString('en-US', { maximumFractionDigits: 2 });
    }
  }
  return String(val);
}

let cachedPrintLogoDataUrl: string | null = null;

async function getPrintLogoSrc(): Promise<string> {
  if (typeof window === 'undefined') return '/images/boss-print-logo.png';
  if (cachedPrintLogoDataUrl) return cachedPrintLogoDataUrl;

  const url = `${window.location.origin}/images/boss-print-logo.png`;
  try {
    const res = await fetch(url);
    if (!res.ok) return url;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : url);
      reader.onerror = () => resolve(url);
      reader.readAsDataURL(blob);
    });
    cachedPrintLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return url;
  }
}

export function printHtmlDocument(
  bodyHtml: string,
  documentTitle: string,
  orientation: 'portrait' | 'landscape' = 'portrait',
  extraStyles = ''
) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(documentTitle)}</title>
  <style>
    @page {
      size: A4 ${orientation};
      margin: 15mm 16mm 17mm 16mm;
      @bottom-left {
        content: "BOSS TRADING — Inventory & Fleet Operations";
        font-family: 'Aptos', 'Arial', sans-serif;
        font-size: 9pt;
        color: #64748b;
      }
      @bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: 'Aptos', 'Arial', sans-serif;
        font-size: 9pt;
        color: #64748b;
      }
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 6px 22px;
      font-family: 'Aptos', 'Arial', sans-serif;
      color: #0f172a;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    table.report-table {
      width: 96%;
      margin: 0 auto;
      border-collapse: collapse;
      table-layout: auto;
    }
    table.report-table thead {
      display: table-header-group;
    }
    table.report-table tbody tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .doc-header-cell {
      padding: 0 0 14px 0;
      border: none;
      background: #ffffff;
      text-align: left;
      font-weight: normal;
    }
    .doc-header-wrap {
      border-top: 3px solid #f97316;
      border-bottom: 1.5px solid #cbd5e1;
      padding: 12px 0 10px 0;
    }
    .logo-wrap {
      text-align: center;
      margin-bottom: 12px;
    }
    .brand-logo {
      display: inline-block;
      height: 76px;
      width: auto;
      max-width: 300px;
      object-fit: contain;
    }
    .report-title {
      font-size: 13pt;
      font-weight: 700;
      color: #111827;
      text-align: left;
      margin: 0 0 5px 0;
      line-height: 1.25;
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 9pt;
      color: #475569;
      margin-top: 5px;
    }
    th.col-th {
      background-color: #1a1d21;
      color: #ffffff;
      font-size: 11pt;
      font-weight: 700;
      padding: 6px 7px;
      border: 1px solid #1a1d21;
      border-bottom: 2px solid #f97316;
      vertical-align: middle;
      white-space: nowrap;
    }
    td.col-td {
      font-size: 11pt;
      font-weight: 400;
      padding: 6px 7px;
      border: 1px solid #cbd5e1;
      vertical-align: middle;
      word-break: normal;
      overflow-wrap: break-word;
      line-height: 1.3;
    }
    td.nowrap-col {
      white-space: nowrap;
    }
    table.report-table tbody tr:nth-child(even) {
      background-color: #f8fafc;
    }
    .align-left { text-align: left; }
    .align-center { text-align: center; }
    .align-right { text-align: right; font-variant-numeric: tabular-nums; }
    .empty-row {
      text-align: center;
      color: #64748b;
      font-size: 11pt;
      padding: 18px;
      font-style: italic;
      border: 1px solid #cbd5e1;
    }
    ${extraStyles}
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`);
  doc.close();

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 500);
  };

  const win = iframe.contentWindow;
  if (!win) {
    cleanup();
    return;
  }

  let printed = false;
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    win.onafterprint = cleanup;
    win.focus();
    win.print();
    setTimeout(cleanup, 60000);
  };

  const imgs = Array.from(doc.images);
  if (imgs.length === 0) {
    setTimeout(triggerPrint, 100);
  } else {
    let remaining = imgs.length;
    const onDone = () => {
      remaining -= 1;
      if (remaining <= 0) {
        setTimeout(triggerPrint, 60);
      }
    };
    imgs.forEach((img) => {
      if (img.complete) {
        onDone();
      } else {
        img.addEventListener('load', onDone, { once: true });
        img.addEventListener('error', onDone, { once: true });
      }
    });
    setTimeout(triggerPrint, 1200);
  }
}

export async function printReport(
  title: string,
  subtitle: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[],
  orientation: 'portrait' | 'landscape' = 'portrait'
) {
  const logoSrc = await getPrintLogoSrc();
  const colKinds = columns.map((c) => detectColumnKind(c.header));

  const alignClass = (kind: ColumnKind) =>
    kind === 'currency' || kind === 'number'
      ? 'align-right'
      : kind === 'date' || kind === 'code'
      ? 'align-center'
      : 'align-left';

  const ths = columns
    .map(
      (c, idx) =>
        `<th class="col-th ${alignClass(colKinds[idx])}">${escapeHtml(c.header)}</th>`
    )
    .join('');

  const trs =
    rows.length === 0
      ? `<tr><td colspan="${columns.length}" class="empty-row">No records found matching the current filters.</td></tr>`
      : rows
          .map(
            (row) =>
              `<tr>${columns
                .map((c, idx) => {
                  const kind = colKinds[idx];
                  const text = formatCellForDisplay(row[c.key], kind);
                  const nowrap =
                    kind === 'code' ||
                    kind === 'date' ||
                    kind === 'number' ||
                    kind === 'currency'
                      ? ' nowrap-col'
                      : '';
                  return `<td class="col-td ${alignClass(kind)}${nowrap}">${escapeHtml(text)}</td>`;
                })
                .join('')}</tr>`
          )
          .join('');

  const bodyHtml = `
    <table class="report-table">
      <thead>
        <tr>
          <th colspan="${columns.length}" class="doc-header-cell">
            <div class="doc-header-wrap">
              <div class="logo-wrap">
                <img src="${escapeHtml(logoSrc)}" alt="BOSS TRADING Logo" class="brand-logo" />
              </div>
              <h1 class="report-title">${escapeHtml(title)}</h1>
              <div class="meta-row">
                <span>${subtitle ? escapeHtml(subtitle) : `Total Records: ${rows.length}`}</span>
                <span>Printed: ${escapeHtml(new Date().toLocaleString())}</span>
              </div>
            </div>
          </th>
        </tr>
        <tr>${ths}</tr>
      </thead>
      <tbody>${trs}</tbody>
    </table>
  `;

  printHtmlDocument(bodyHtml, `${title} (Boss Trading)`, orientation);
}

export function printDocument() {
  if (typeof window !== 'undefined') {
    window.print();
  }
}

export interface MonthlyCategoryReportRow {
  itemCode: string;
  itemName: string;
  category: string;
  unit: string;
  beginningQty: number;
  partsInQty: number;
  partsOutQty: number;
  endingQty: number;
}

export interface MonthlyCategorySheetGroup {
  categoryName: string;
  rows: MonthlyCategoryReportRow[];
}

function makeUniqueSheetName(rawName: string, usedNames: Set<string>): string {
  const cleaned =
    rawName
      .replace(/[\\/*?:[\]]/g, '')
      .replace(/\s+/g, ' ')
      .trim() || 'Category';

  let candidate = cleaned.slice(0, 31).trim() || 'Category';
  let suffixNum = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` (${suffixNum})`;
    candidate = `${cleaned.slice(0, Math.max(1, 31 - suffix.length)).trim()}${suffix}`;
    suffixNum += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

export async function exportMonthlyInventoryByCategoryExcel(
  filename: string,
  periodLabel: string,
  groups: MonthlyCategorySheetGroup[]
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'BOSS TRADING Inventory & Fleet Operations';
  workbook.created = new Date();

  const generatedAt = new Date().toLocaleString();
  const usedSheetNames = new Set<string>();
  const effectiveGroups: MonthlyCategorySheetGroup[] =
    groups.length > 0 ? groups : [{ categoryName: 'Monthly Inventory', rows: [] }];

  const headers = [
    'Item Code',
    'Item Name',
    'Category',
    'Unit',
    'Beginning Inventory',
    'Total Parts In',
    'Total Parts Out',
    'Ending Inventory',
  ];

  const colSpecs: Array<{
    align: 'left' | 'center' | 'right';
    minW: number;
    maxW: number;
    isNum: boolean;
  }> = [
    { align: 'center', minW: 14, maxW: 20, isNum: false },
    { align: 'left', minW: 26, maxW: 46, isNum: false },
    { align: 'left', minW: 18, maxW: 30, isNum: false },
    { align: 'center', minW: 11, maxW: 16, isNum: false },
    { align: 'right', minW: 19, maxW: 24, isNum: true },
    { align: 'right', minW: 16, maxW: 22, isNum: true },
    { align: 'right', minW: 16, maxW: 22, isNum: true },
    { align: 'right', minW: 18, maxW: 24, isNum: true },
  ];

  for (const group of effectiveGroups) {
    const sheetName = makeUniqueSheetName(group.categoryName, usedSheetNames);
    const worksheet = workbook.addWorksheet(sheetName, {
      views: [{ state: 'frozen', ySplit: 4 }],
      pageSetup: {
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });

    // Compute optimal column widths from headers and data
    const colWidths = headers.map((hdr, idx) => {
      const spec = colSpecs[idx];
      let maxLen = hdr.length + 5;
      for (const r of group.rows) {
        const val = [
          r.itemCode,
          r.itemName,
          r.category,
          r.unit,
          r.beginningQty,
          r.partsInQty,
          r.partsOutQty,
          r.endingQty,
        ][idx];
        const str = val === null || val === undefined ? '' : String(val);
        const longestLine = str
          .split(/\r?\n/)
          .reduce((m, line) => Math.max(m, line.length), 0);
        if (longestLine + 4 > maxLen) {
          maxLen = longestLine + 4;
        }
      }
      return Math.min(Math.max(maxLen, spec.minW), spec.maxW);
    });

    worksheet.columns = colWidths.map((w) => ({ width: w }));

    // Row 1: Company Banner
    worksheet.mergeCells('A1:H1');
    const r1 = worksheet.getRow(1);
    r1.height = 24;
    const c1 = worksheet.getCell('A1');
    c1.value = 'BOSS TRADING — INVENTORY & FLEET OPERATIONS';
    c1.font = { name: 'Aptos', size: 11, bold: true, color: { argb: 'FFFB923C' } };
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14171C' } };
    c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    // Row 2: Report Title & Category
    worksheet.mergeCells('A2:H2');
    const r2 = worksheet.getRow(2);
    r2.height = 28;
    const c2 = worksheet.getCell('A2');
    c2.value = `MONTHLY INVENTORY REPORT — ${group.categoryName.toUpperCase()}`;
    c2.font = { name: 'Aptos', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14171C' } };
    c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    // Row 3: Reporting Period & Formula
    worksheet.mergeCells('A3:H3');
    const r3 = worksheet.getRow(3);
    r3.height = 22;
    const c3 = worksheet.getCell('A3');
    c3.value = `Reporting Period: ${periodLabel}   |   Records: ${group.rows.length}   |   Formula: Beginning Inventory + Parts In − Parts Out = Ending Inventory   |   Generated: ${generatedAt}`;
    c3.font = { name: 'Aptos', size: 9.5, italic: true, color: { argb: 'FFCBD5E1' } };
    c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E232A' } };
    c3.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    for (let col = 1; col <= 8; col++) {
      worksheet.getCell(3, col).border = {
        bottom: { style: 'medium', color: { argb: 'FFF97316' } },
      };
    }

    // Row 4: Table Column Headers
    const headerRow = worksheet.getRow(4);
    headerRow.height = 28;
    headers.forEach((hdr, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = hdr;
      cell.font = { name: 'Aptos', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A1D21' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colSpecs[idx].align,
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF1A1D21' } },
        left: { style: 'thin', color: { argb: 'FF2D333B' } },
        right: { style: 'thin', color: { argb: 'FF2D333B' } },
        bottom: { style: 'medium', color: { argb: 'FFF97316' } },
      };
    });

    if (group.rows.length === 0) {
      // Empty category row
      const emptyRow = worksheet.getRow(5);
      emptyRow.height = 28;
      worksheet.mergeCells('A5:H5');
      const emptyCell = emptyRow.getCell(1);
      emptyCell.value = `No inventory records found for "${group.categoryName}" in ${periodLabel}.`;
      emptyCell.font = { name: 'Aptos', size: 10.5, italic: true, color: { argb: 'FF64748B' } };
      emptyCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
      for (let col = 1; col <= 8; col++) {
        emptyRow.getCell(col).border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      }

      // Totals Row (0s)
      const totalRow = worksheet.getRow(6);
      totalRow.height = 26;
      worksheet.mergeCells('A6:D6');
      totalRow.getCell(1).value = 'CATEGORY TOTAL (0 items)';
      for (let col = 1; col <= 8; col++) {
        const cell = totalRow.getCell(col);
        if (col >= 5) {
          cell.value = 0;
          cell.numFmt = '#,##0.##';
        }
        cell.font = { name: 'Aptos', size: 11, bold: true, color: { argb: 'FF0F172A' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7ED' } };
        cell.alignment = { vertical: 'middle', horizontal: col <= 4 ? 'left' : 'right', indent: col <= 4 ? 1 : 0 };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFF97316' } },
          left: { style: 'thin', color: { argb: 'FFFED7AA' } },
          right: { style: 'thin', color: { argb: 'FFFED7AA' } },
          bottom: { style: 'double', color: { argb: 'FFF97316' } },
        };
      }
      continue;
    }

    let sumBeg = 0;
    let sumIn = 0;
    let sumOut = 0;
    let sumEnd = 0;

    group.rows.forEach((item, idx) => {
      const rowNum = 5 + idx;
      const row = worksheet.getRow(rowNum);
      const isAlt = idx % 2 === 1;

      const beg = Number(item.beginningQty) || 0;
      const pIn = Number(item.partsInQty) || 0;
      const pOut = Number(item.partsOutQty) || 0;
      const end = Number(item.endingQty) || 0;

      sumBeg += beg;
      sumIn += pIn;
      sumOut += pOut;
      sumEnd += end;

      const vals: Array<string | number> = [
        item.itemCode,
        item.itemName,
        item.category,
        item.unit,
        beg,
        pIn,
        pOut,
        end,
      ];

      let maxLines = 1;
      vals.forEach((v, colIdx) => {
        const cell = row.getCell(colIdx + 1);
        cell.value = v;

        const w = colWidths[colIdx] || 16;
        const str = String(v ?? '');
        const wrappedCount = str
          .split(/\r?\n/)
          .reduce((acc, line) => acc + Math.max(1, Math.ceil(line.length / Math.max(1, w - 3))), 0);
        if (wrappedCount > maxLines) maxLines = wrappedCount;

        const fontColor =
          colIdx === 5
            ? 'FF047857'
            : colIdx === 6
            ? 'FFB91C1C'
            : 'FF0F172A';

        cell.font = {
          name: 'Aptos',
          size: 10.5,
          bold: colIdx === 0 || colIdx === 7,
          color: { argb: fontColor },
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: isAlt ? 'FFF8FAFC' : 'FFFFFFFF' },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: colSpecs[colIdx].align,
          wrapText: true,
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
        if (colSpecs[colIdx].isNum) {
          cell.numFmt = '#,##0.##';
        }
      });

      row.height = Math.max(22, Math.min(maxLines, 6) * 15 + 6);
    });

    const lastDataRow = 4 + group.rows.length;
    worksheet.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: lastDataRow, column: 8 },
    };

    // Category Totals Row
    const totalRowNum = lastDataRow + 1;
    const totalRow = worksheet.getRow(totalRowNum);
    totalRow.height = 26;
    worksheet.mergeCells(`A${totalRowNum}:D${totalRowNum}`);
    totalRow.getCell(1).value = `CATEGORY TOTAL (${group.rows.length} ${group.rows.length === 1 ? 'item' : 'items'})`;

    const totalConfigs: Array<{ col: number; letter: string; result: number; color: string }> = [
      { col: 5, letter: 'E', result: sumBeg, color: 'FF0F172A' },
      { col: 6, letter: 'F', result: sumIn, color: 'FF047857' },
      { col: 7, letter: 'G', result: sumOut, color: 'FFB91C1C' },
      { col: 8, letter: 'H', result: sumEnd, color: 'FFC2410C' },
    ];

    for (let col = 1; col <= 4; col++) {
      const cell = totalRow.getCell(col);
      cell.font = { name: 'Aptos', size: 11, bold: true, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7ED' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFF97316' } },
        left: { style: 'thin', color: { argb: 'FFFED7AA' } },
        right: { style: 'thin', color: { argb: 'FFFED7AA' } },
        bottom: { style: 'double', color: { argb: 'FFF97316' } },
      };
    }

    for (const cfg of totalConfigs) {
      const cell = totalRow.getCell(cfg.col);
      cell.value = {
        formula: `SUM(${cfg.letter}5:${cfg.letter}${lastDataRow})`,
        result: cfg.result,
      };
      cell.numFmt = '#,##0.##';
      cell.font = { name: 'Aptos', size: 11, bold: true, color: { argb: cfg.color } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7ED' } };
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFF97316' } },
        left: { style: 'thin', color: { argb: 'FFFED7AA' } },
        right: { style: 'thin', color: { argb: 'FFFED7AA' } },
        bottom: { style: 'double', color: { argb: 'FFF97316' } },
      };
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${formatBossFilename(filename)}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface MonthlyModuleSheet {
  sheetName: string;
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: Record<string, unknown>[];
  sumKeys?: string[];
}

function colToLetter(colNum: number): string {
  let n = colNum;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result || 'A';
}

export async function exportMonthlyModulesExcel(
  filename: string,
  periodLabel: string,
  sheets: MonthlyModuleSheet[]
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'BOSS TRADING Inventory & Fleet Operations';
  workbook.created = new Date();

  const generatedAt = new Date().toLocaleString();
  const usedSheetNames = new Set<string>();

  for (const sheet of sheets) {
    const sheetName = makeUniqueSheetName(sheet.sheetName, usedSheetNames);
    const colCount = Math.max(1, sheet.columns.length);
    const lastColLetter = colToLetter(colCount);
    const colKinds = sheet.columns.map((c) => detectColumnKind(c.header));

    const worksheet = workbook.addWorksheet(sheetName, {
      views: [{ state: 'frozen', ySplit: 4 }],
      pageSetup: {
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });

    const colWidths = sheet.columns.map((col, idx) => {
      const kind = colKinds[idx];
      let maxLen = col.header.length + 5;
      for (const row of sheet.rows) {
        const raw = row[col.key];
        const str = raw === null || raw === undefined ? '' : String(raw);
        const longestLine = str
          .split(/\r?\n/)
          .reduce((m, line) => Math.max(m, line.length), 0);
        if (longestLine + 3 > maxLen) {
          maxLen = longestLine + 3;
        }
      }
      const minW = kind === 'code' || kind === 'date' ? 14 : 12;
      const maxW = kind === 'text' ? 46 : 28;
      return Math.min(Math.max(maxLen, minW), maxW);
    });

    worksheet.columns = colWidths.map((w) => ({ width: w }));

    // Row 1: Company Banner
    worksheet.mergeCells(`A1:${lastColLetter}1`);
    worksheet.getRow(1).height = 24;
    const c1 = worksheet.getCell('A1');
    c1.value = 'BOSS TRADING — INVENTORY & FLEET OPERATIONS';
    c1.font = { name: 'Aptos', size: 11, bold: true, color: { argb: 'FFFB923C' } };
    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14171C' } };
    c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    // Row 2: Module Report Title
    worksheet.mergeCells(`A2:${lastColLetter}2`);
    worksheet.getRow(2).height = 28;
    const c2 = worksheet.getCell('A2');
    c2.value = sheet.title.toUpperCase();
    c2.font = { name: 'Aptos', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14171C' } };
    c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    // Row 3: Period & Record Count
    worksheet.mergeCells(`A3:${lastColLetter}3`);
    worksheet.getRow(3).height = 22;
    const c3 = worksheet.getCell('A3');
    const subParts = [
      `Reporting Period: ${periodLabel}`,
      sheet.subtitle ? sheet.subtitle : null,
      `Records: ${sheet.rows.length}`,
      `Generated: ${generatedAt}`,
    ].filter(Boolean);
    c3.value = subParts.join('   |   ');
    c3.font = { name: 'Aptos', size: 9.5, italic: true, color: { argb: 'FFCBD5E1' } };
    c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E232A' } };
    c3.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    for (let col = 1; col <= colCount; col++) {
      worksheet.getCell(3, col).border = {
        bottom: { style: 'medium', color: { argb: 'FFF97316' } },
      };
    }

    // Row 4: Table Column Headers
    const headerRow = worksheet.getRow(4);
    headerRow.height = 28;
    sheet.columns.forEach((col, idx) => {
      const kind = colKinds[idx];
      const cell = headerRow.getCell(idx + 1);
      cell.value = col.header;
      cell.font = { name: 'Aptos', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A1D21' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          kind === 'currency' || kind === 'number'
            ? 'right'
            : kind === 'date' || kind === 'code'
            ? 'center'
            : 'left',
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF1A1D21' } },
        left: { style: 'thin', color: { argb: 'FF2D333B' } },
        right: { style: 'thin', color: { argb: 'FF2D333B' } },
        bottom: { style: 'medium', color: { argb: 'FFF97316' } },
      };
    });

    if (sheet.rows.length === 0) {
      const emptyRow = worksheet.getRow(5);
      emptyRow.height = 28;
      worksheet.mergeCells(`A5:${lastColLetter}5`);
      const emptyCell = emptyRow.getCell(1);
      emptyCell.value = `No records found for "${sheet.sheetName}" in ${periodLabel}.`;
      emptyCell.font = { name: 'Aptos', size: 10.5, italic: true, color: { argb: 'FF64748B' } };
      emptyCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
      for (let col = 1; col <= colCount; col++) {
        emptyRow.getCell(col).border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      }
      continue;
    }

    const sumMap = new Map<number, number>();
    const sumKeySet = new Set(sheet.sumKeys ?? []);

    sheet.rows.forEach((rawRow, rowIdx) => {
      const rowNum = 5 + rowIdx;
      const row = worksheet.getRow(rowNum);
      const isAlt = rowIdx % 2 === 1;
      let maxLines = 1;

      sheet.columns.forEach((col, colIdx) => {
        const kind = colKinds[colIdx];
        const cell = row.getCell(colIdx + 1);
        const rawVal = rawRow[col.key];

        if (kind === 'currency' || kind === 'number') {
          const num = parseNumericValue(rawVal);
          cell.value = num !== null ? num : (rawVal ?? '') as ExcelJS.CellValue;
          if (num !== null && sumKeySet.has(col.key)) {
            sumMap.set(colIdx, (sumMap.get(colIdx) ?? 0) + num);
          }
        } else {
          cell.value = (rawVal ?? '') as ExcelJS.CellValue;
        }

        const colWidth = colWidths[colIdx] || 16;
        const cellStr = cell.value === null || cell.value === undefined ? '' : String(cell.value);
        const wrappedCount = cellStr
          .split(/\r?\n/)
          .reduce((acc, line) => acc + Math.max(1, Math.ceil(line.length / Math.max(1, colWidth - 3))), 0);
        if (wrappedCount > maxLines) maxLines = wrappedCount;

        cell.font = {
          name: 'Aptos',
          size: 10.5,
          bold: colIdx === 0,
          color: { argb: 'FF0F172A' },
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: isAlt ? 'FFF8FAFC' : 'FFFFFFFF' },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal:
            kind === 'currency' || kind === 'number'
              ? 'right'
              : kind === 'date' || kind === 'code'
              ? 'center'
              : 'left',
          wrapText: true,
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };

        if (kind === 'currency' && typeof cell.value === 'number') {
          cell.numFmt = '₱#,##0.00';
        } else if (kind === 'number' && typeof cell.value === 'number') {
          cell.numFmt = '#,##0.##';
        }
      });

      row.height = Math.max(22, Math.min(maxLines, 6) * 15 + 6);
    });

    const lastDataRow = 4 + sheet.rows.length;
    worksheet.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: lastDataRow, column: colCount },
    };

    if (sumKeySet.size > 0) {
      const totalRowNum = lastDataRow + 1;
      const totalRow = worksheet.getRow(totalRowNum);
      totalRow.height = 26;

      sheet.columns.forEach((col, colIdx) => {
        const cell = totalRow.getCell(colIdx + 1);
        const kind = colKinds[colIdx];
        if (colIdx === 0) {
          cell.value = `TOTAL (${sheet.rows.length})`;
        } else if (sumKeySet.has(col.key)) {
          const letter = colToLetter(colIdx + 1);
          cell.value = {
            formula: `SUM(${letter}5:${letter}${lastDataRow})`,
            result: sumMap.get(colIdx) ?? 0,
          };
          cell.numFmt = kind === 'currency' ? '₱#,##0.00' : '#,##0.##';
        } else {
          cell.value = '';
        }

        cell.font = {
          name: 'Aptos',
          size: 11,
          bold: true,
          color: { argb: sumKeySet.has(col.key) ? 'FFC2410C' : 'FF0F172A' },
        };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7ED' } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: colIdx === 0 ? 'left' : sumKeySet.has(col.key) ? 'right' : 'left',
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFF97316' } },
          left: { style: 'thin', color: { argb: 'FFFED7AA' } },
          right: { style: 'thin', color: { argb: 'FFFED7AA' } },
          bottom: { style: 'double', color: { argb: 'FFF97316' } },
        };
      });
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${formatBossFilename(filename)}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
