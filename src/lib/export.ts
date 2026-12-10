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

export function printDocument() {
  if (typeof window !== 'undefined') {
    window.print();
  }
}
