import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable/es';
import { formatDDMMYYYY } from './dateUtils';

function sanitizeFilePart(value) {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function formatDateRangeLabel(startDate, endDate) {
  const start = formatDDMMYYYY(startDate);
  const end = formatDDMMYYYY(endDate);
  if (startDate && endDate && startDate === endDate) {
    return start;
  }
  return `${start} to ${end}`;
}

/**
 * Generates and downloads a 4-column Excel (.xlsx) Attendance Report using SheetJS.
 * Columns: Reg No | Name | Batch Name | Attendance Percentage (%)
 */
export function exportReportToExcel({
  rows = [],
  startDate,
  endDate,
  dayFilter = 'all',
  batchFilter = 'all',
}) {
  if (!Array.isArray(rows)) {
    throw new Error('Invalid report data.');
  }

  const wb = XLSX.utils.book_new();
  const dayLabel = dayFilter === 'all' ? 'All Days' : dayFilter.charAt(0).toUpperCase() + dayFilter.slice(1);
  const batchLabel = batchFilter === 'all' ? 'All Batches' : `Batch ${batchFilter}`;

  const rangeLabel = formatDateRangeLabel(startDate, endDate);
  const sheetData = [
    ['Vignan Coding Club — Attendance Report'],
    [`Date Range: ${rangeLabel}`, `Day: ${dayLabel}`, `Batch: ${batchLabel}`, `Total Students: ${rows.length}`],
    [],
    ['Reg No', 'Name', 'Batch Name', 'Attendance Percentage (%)'],
  ];

  for (const row of rows) {
    sheetData.push([
      row.regNo || '',
      row.name || '',
      row.batchName || '',
      row.attendancePercentage || '0.00%',
    ]);
  }

  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }];
  ws['!cols'] = [
    { wch: 20 }, // Reg No
    { wch: 36 }, // Name
    { wch: 16 }, // Batch Name
    { wch: 26 }, // Attendance Percentage (%)
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Attendance Report');

  const suffix = batchFilter !== 'all' ? `Batch_${batchFilter}` : sanitizeFilePart(dayLabel);
  const filename = `VCC_Attendance_Report_${suffix}_${startDate}_to_${endDate}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

/**
 * Generates and downloads a 4-column light White & Blue PDF Attendance Report.
 * Columns: Reg No | Name | Batch Name | Attendance Percentage (%)
 */
export function exportReportToPDF({
  rows = [],
  startDate,
  endDate,
  dayFilter = 'all',
  batchFilter = 'all',
}) {
  if (!Array.isArray(rows)) {
    throw new Error('Invalid report data.');
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;

  const dayLabel = dayFilter === 'all' ? 'All Days' : dayFilter.charAt(0).toUpperCase() + dayFilter.slice(1);
  const batchLabel = batchFilter === 'all' ? 'All Batches' : `Batch ${batchFilter}`;

  // Light White & Blue Header Card
  doc.setFillColor(244, 248, 255); // #F4F8FF
  doc.setDrawColor(191, 219, 254); // #BFDBFE
  doc.setLineWidth(1);
  doc.roundedRect(marginX, 28, contentWidth, 68, 8, 8, 'FD');

  // Royal blue left accent bar
  doc.setFillColor(37, 99, 235); // #2563EB
  doc.roundedRect(marginX, 28, 6, 68, 3, 3, 'F');

  const rangeLabel = formatDateRangeLabel(startDate, endDate);
  doc.setTextColor(29, 78, 216); // #1D4ED8
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Vignan Coding Club — Attendance Report', marginX + 18, 52);

  doc.setTextColor(71, 85, 105); // #475569
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(
    `Date Range: ${rangeLabel}   |   Day: ${dayLabel}   |   Batch: ${batchLabel}   |   Students: ${rows.length}`,
    marginX + 18,
    74
  );

  const body = rows.map((row) => [
    row.regNo || '',
    row.name || '—',
    row.batchName || '',
    row.attendancePercentage || '0.00%',
  ]);

  autoTable(doc, {
    startY: 110,
    margin: { left: marginX, right: marginX },
    head: [['Reg No', 'Name', 'Batch Name', 'Attendance Percentage (%)']],
    body,
    theme: 'grid',
    headStyles: {
      fillColor: [219, 234, 254], // #DBEAFE soft blue
      textColor: [29, 78, 216], // #1D4ED8 royal blue
      fontStyle: 'bold',
      fontSize: 9.5,
      lineColor: [191, 219, 254],
      lineWidth: 0.7,
    },
    bodyStyles: {
      textColor: [30, 41, 59], // #1E293B
      fontSize: 9,
      cellPadding: { top: 6, right: 8, bottom: 6, left: 8 },
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    alternateRowStyles: {
      fillColor: [248, 251, 255],
    },
    columnStyles: {
      0: { cellWidth: 110, fontStyle: 'bold' },
      1: { cellWidth: 'auto' },
      2: { cellWidth: 85, halign: 'center' },
      3: { cellWidth: 125, halign: 'center', fontStyle: 'bold' },
    },
  });

  // Page footer
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Vignan Coding Club Attendance System  •  Date Range: ${rangeLabel}`,
      marginX,
      pageHeight - 16
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - marginX, pageHeight - 16, {
      align: 'right',
    });
  }

  const suffix = batchFilter !== 'all' ? `Batch_${batchFilter}` : sanitizeFilePart(dayLabel);
  const filename = `VCC_Attendance_Report_${suffix}_${startDate}_to_${endDate}.pdf`;
  doc.save(filename);
  return filename;
}
