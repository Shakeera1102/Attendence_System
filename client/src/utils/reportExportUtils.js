import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

function safeFilePart(value) {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'All_Days';
}

function getReportRows(report) {
  return (report.rows || []).map((row) => [
    row.registrationNumber || '',
    row.name || '',
    row.section || '',
    row.room || '',
    (row.sessionDates || []).join(', '),
    row.sessionsHeld || 0,
    row.totalPresent || 0,
    row.totalAbsent || 0,
    `${Number(row.attendancePercentage || 0).toFixed(2)}%`,
  ]);
}

function getSummaryRow(summary) {
  const safeSummary = summary || {};
  return [
    'CLASS SUMMARY',
    `${safeSummary.students || 0} students`,
    '',
    '',
    '',
    safeSummary.sessionsHeld || 0,
    safeSummary.present || 0,
    safeSummary.absent || 0,
    `${Number(safeSummary.attendancePercentage || 0).toFixed(2)}%`,
  ];
}

export function exportReportToExcel(report) {
  const rows = [
    ['Vignan Coding Club — Attendance Report'],
    [`Range: ${report.startDate} to ${report.endDate}`, `Day: ${report.day}`],
    [`Session dates: ${(report.sessions || []).join(', ') || 'No sessions found'}`],
    [],
    [
      'Registration Number',
      'Name',
      'Section',
      'Room',
      'Session Dates',
      'Total Sessions Held',
      'Total Present',
      'Total Absent',
      'Attendance Percentage (%)',
    ],
    ...getReportRows(report),
    getSummaryRow(report.summary),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 8 } },
    { s: { r: rows.length - 1, c: 0 }, e: { r: rows.length - 1, c: 0 } },
  ];
  sheet['!cols'] = [
    { wch: 22 },
    { wch: 32 },
    { wch: 12 },
    { wch: 10 },
    { wch: 30 },
    { wch: 20 },
    { wch: 15 },
    { wch: 14 },
    { wch: 25 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Attendance Report');
  const filename = `VCC_Attendance_${safeFilePart(report.day)}_${report.startDate}_${report.endDate}.xlsx`;
  XLSX.writeFile(workbook, filename);
  return filename;
}

export function exportReportToPDF(report) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 32;

  doc.setFillColor(239, 246, 255);
  doc.roundedRect(margin, 26, pageWidth - margin * 2, 62, 8, 8, 'F');
  doc.setDrawColor(191, 219, 254);
  doc.roundedRect(margin, 26, pageWidth - margin * 2, 62, 8, 8, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(30, 64, 175);
  doc.text('Vignan Coding Club — Attendance Report', margin + 14, 51);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Date range: ${report.startDate} to ${report.endDate}    |    Day: ${report.day}    |    Sessions: ${(report.sessions || []).join(', ') || 'None'}`,
    margin + 14,
    72
  );

  autoTable(doc, {
    startY: 102,
    margin: { left: margin, right: margin },
    head: [[
      'Registration Number',
      'Name',
      'Section',
      'Room',
      'Session Dates',
      'Sessions Held',
      'Present',
      'Absent',
      'Attendance %',
    ]],
    body: [...getReportRows(report), getSummaryRow(report.summary)],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59], lineColor: [224, 236, 255] },
    headStyles: { fillColor: [219, 234, 254], textColor: [30, 64, 175], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didParseCell(data) {
      if (data.section === 'body' && data.row.index === (report.rows || []).length) {
        data.cell.styles.fillColor = [239, 246, 255];
        data.cell.styles.textColor = [30, 64, 175];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  const filename = `VCC_Attendance_${safeFilePart(report.day)}_${report.startDate}_${report.endDate}.pdf`;
  doc.save(filename);
  return filename;
}

function getBatchReportRows(report) {
  return (report.rows || []).map((row, index) => [
    index + 1,
    row.registrationNumber || '',
    row.name || '',
    row.section || '',
    row.batch || '',
    `${row.present || 0} / ${row.totalSessions || 0}`,
    `${Number(row.attendancePercentage || 0).toFixed(2)}%`,
  ]);
}

function getBatchSummaryRow(summary) {
  const safeSummary = summary || {};
  return [
    'SUMMARY',
    `Total Students: ${safeSummary.totalStudents || 0}`,
    '',
    '',
    '',
    '',
    `Average Attendance: ${Number(safeSummary.averageAttendancePercentage || 0).toFixed(2)}%`,
  ];
}

export function exportBatchReportToExcel(report) {
  const rows = [
    ['Vignan Coding Club — Batch-Wise Attendance Report'],
    [`Date Range: ${report.startDate} to ${report.endDate}`, `Batch: ${report.batchName}`],
    [],
    [
      'S.No',
      'Reg No',
      'Name',
      'Section',
      'Batch',
      'Present / Total Sessions',
      'Attendance Percentage (%)',
    ],
    ...getBatchReportRows(report),
    getBatchSummaryRow(report.summary),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
    { s: { r: rows.length - 1, c: 1 }, e: { r: rows.length - 1, c: 5 } },
  ];
  sheet['!cols'] = [
    { wch: 8 },
    { wch: 20 },
    { wch: 30 },
    { wch: 12 },
    { wch: 14 },
    { wch: 24 },
    { wch: 28 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Batch Attendance');
  const filename = `VCC_Batch_Attendance_${safeFilePart(report.batchName)}_${report.startDate}_${report.endDate}.xlsx`;
  XLSX.writeFile(workbook, filename);
  return filename;
}

export function exportBatchReportToPDF(report) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 32;

  doc.setFillColor(239, 246, 255);
  doc.roundedRect(margin, 26, pageWidth - margin * 2, 62, 8, 8, 'F');
  doc.setDrawColor(191, 219, 254);
  doc.roundedRect(margin, 26, pageWidth - margin * 2, 62, 8, 8, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(30, 64, 175);
  doc.text('Vignan Coding Club — Batch-Wise Attendance Report', margin + 14, 51);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Date range: ${report.startDate} to ${report.endDate}    |    Batch: ${report.batchName}`,
    margin + 14,
    72
  );

  autoTable(doc, {
    startY: 102,
    margin: { left: margin, right: margin },
    head: [[
      'S.No',
      'Reg No',
      'Name',
      'Section',
      'Batch',
      'Present / Total Sessions',
      'Attendance Percentage (%)',
    ]],
    body: [...getBatchReportRows(report), getBatchSummaryRow(report.summary)],
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 6, textColor: [30, 41, 59], lineColor: [224, 236, 255] },
    headStyles: { fillColor: [219, 234, 254], textColor: [30, 64, 175], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didParseCell(data) {
      if (data.section === 'body' && data.row.index === (report.rows || []).length) {
        data.cell.styles.fillColor = [239, 246, 255];
        data.cell.styles.textColor = [30, 64, 175];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  const filename = `VCC_Batch_Attendance_${safeFilePart(report.batchName)}_${report.startDate}_${report.endDate}.pdf`;
  doc.save(filename);
  return filename;
}
