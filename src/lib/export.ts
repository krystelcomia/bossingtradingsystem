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
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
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
      margin: 10mm 11mm 14mm 11mm;
      @bottom-left {
        content: "BOSS TRADING — Inventory & Fleet Operations";
        font-family: 'Inter', 'Aptos', 'Segoe UI', Arial, sans-serif;
        font-size: 8pt;
        color: #64748b;
      }
      @bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: 'Inter', 'Aptos', 'Segoe UI', Arial, sans-serif;
        font-size: 8pt;
        color: #64748b;
      }
    }
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: 'Inter', 'Aptos', 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    table.report-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    table.report-table thead {
      display: table-header-group;
    }
    table.report-table tbody tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .doc-header-cell {
      padding: 0 0 8px 0;
      border: none;
      background: #ffffff;
      text-align: center;
      font-weight: normal;
    }
    .doc-header-wrap {
      border-top: 3px solid #f97316;
      border-bottom: 1.5px solid #cbd5e1;
      padding: 8px 0 8px 0;
      text-align: center;
    }
    .brand-logo {
      display: block;
      height: 44px;
      width: auto;
      margin: 0 auto 4px auto;
      object-fit: contain;
    }
    .brand-name {
      font-size: 20px;
      font-weight: 800;
      letter-spacing: 0.05em;
      color: #111827;
      line-height: 1.15;
      margin: 0;
    }
    .brand-name span {
      color: #ea580c;
    }
    .brand-sub {
      font-size: 10px;
      font-style: italic;
      color: #475569;
      margin: 2px 0 0 0;
    }
    .report-title {
      font-size: 13.5px;
      font-weight: 700;
      color: #1e293b;
      margin: 7px 0 2px 0;
      line-height: 1.2;
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 8.5px;
      color: #475569;
      margin-top: 5px;
      padding-top: 4px;
      border-top: 1px dashed #e2e8f0;
    }
    th.col-th {
      background-color: #1a1d21;
      color: #ffffff;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.02em;
      padding: 5px 6px;
      border: 1px solid #1a1d21;
      border-bottom: 2px solid #f97316;
      vertical-align: middle;
      word-break: break-word;
      overflow-wrap: break-word;
    }
    td.col-td {
      padding: 5px 6px;
      border: 1px solid #e2e8f0;
      vertical-align: middle;
      word-break: break-word;
      overflow-wrap: break-word;
      line-height: 1.3;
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
      padding: 18px;
      font-style: italic;
      border: 1px solid #e2e8f0;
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

  // Wait for logo image inside iframe to finish loading before opening print dialog
  const imgs = Array.from(doc.images);
  if (imgs.length === 0) {
    setTimeout(triggerPrint, 120);
  } else {
    let remaining = imgs.length;
    const onDone = () => {
      remaining -= 1;
      if (remaining <= 0) {
        setTimeout(triggerPrint, 80);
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
    setTimeout(triggerPrint, 1500);
  }
}

export function printReport(
  title: string,
  subtitle: string,
  columns: ExportColumn[],
  rows: Record<string, unknown>[],
  orientation: 'portrait' | 'landscape' = 'portrait'
) {
  const colKinds = columns.map((c) => detectColumnKind(c.header));

  // Compute proportional column widths so any table fits cleanly inside A4 Portrait
  const weights = columns.map((col, idx) => {
    const kind = colKinds[idx];
    const hLen = col.header.length;
    let maxSample = hLen;
    for (let i = 0; i < Math.min(rows.length, 40); i++) {
      const text = formatCellForDisplay(rows[i][col.key], kind);
      maxSample = Math.max(maxSample, Math.min(text.length, 38));
    }
    if (kind === 'code') return Math.max(10, Math.min(maxSample * 0.9, 15));
    if (kind === 'date') return 12;
    if (kind === 'number' || kind === 'currency') return Math.max(10, Math.min(maxSample * 0.95, 14));
    return Math.max(15, Math.min(maxSample * 1.1, 30));
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const colgroup = `<colgroup>${weights
    .map((w) => `<col style="width: ${((w / totalWeight) * 100).toFixed(2)}%;" />`)
    .join('')}</colgroup>`;

  // Adapt font size cleanly for portrait density without sacrificing readability
  const bodyFontSize =
    columns.length >= 8 ? '8.5px' : columns.length >= 6 ? '9px' : '10px';
  const headFontSize =
    columns.length >= 8 ? '8px' : columns.length >= 6 ? '8.5px' : '9.5px';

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
                  return `<td class="col-td ${alignClass(kind)}">${escapeHtml(text)}</td>`;
                })
                .join('')}</tr>`
          )
          .join('');

  const logoUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/images/boss-logo.png`
      : '/images/boss-logo.png';

  const bodyHtml = `
    <table class="report-table">
      ${colgroup}
      <thead>
        <tr>
          <th colspan="${columns.length}" class="doc-header-cell">
            <div class="doc-header-wrap">
              <img src="${escapeHtml(logoUrl)}" alt="BOSS TRADING Logo" class="brand-logo" />
              <div class="brand-name">BOSS <span>TRADING</span></div>
              <div class="brand-sub">Inventory &amp; Fleet Operations System</div>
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

  printHtmlDocument(
    bodyHtml,
    `${title} (Boss Trading)`,
    orientation,
    `th.col-th { font-size: ${headFontSize}; } td.col-td { font-size: ${bodyFontSize}; }`
  );
}

export function printDocument() {
  if (typeof window !== 'undefined') {
    window.print();
  }
}
