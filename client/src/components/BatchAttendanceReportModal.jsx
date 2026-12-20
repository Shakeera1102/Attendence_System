import { useState } from 'react';
import { CalendarDays, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import Modal from './Modal';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { getTodayDateString } from '../utils/dateUtils';
import { exportBatchReportToExcel, exportBatchReportToPDF } from '../utils/reportExportUtils';

export default function BatchAttendanceReportModal({ isOpen, onClose }) {
  const [startDate, setStartDate] = useState('2000-01-01');
  const [endDate, setEndDate] = useState(getTodayDateString());
  const [batchId, setBatchId] = useState('all');
  const [downloading, setDownloading] = useState('');
  const { showToast } = useToast();

  const handleDownload = async (format) => {
    if (!startDate || !endDate || startDate > endDate) {
      showToast('Choose a valid date range with the start date on or before the end date.', 'error');
      return;
    }

    setDownloading(format);
    try {
      const { data } = await api.get('/attendance/batch-report', {
        params: { startDate, endDate, batchId },
      });
      const filename = format === 'excel'
        ? exportBatchReportToExcel(data)
        : exportBatchReportToPDF(data);
      showToast(`Downloaded ${filename}`, 'success');
    } catch (error) {
      console.error('Batch attendance report export failed:', error);
      showToast(
        error.response?.data?.message || `Failed to generate the ${format === 'excel' ? 'Excel' : 'PDF'} report.`,
        'error'
      );
    } finally {
      setDownloading('');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Batch-Wise Attendance Report"
      subtitle="Choose a date range and batch to export every student with their attendance totals."
      maxWidth="max-w-3xl"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
          Start Date
          <span className="relative mt-1.5 block">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3B82F6]" />
            <input
              type="date"
              value={startDate}
              max={getTodayDateString()}
              onChange={(event) => setStartDate(event.target.value)}
              className="input-light pl-9"
            />
          </span>
        </label>
        <label className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
          End Date
          <span className="relative mt-1.5 block">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3B82F6]" />
            <input
              type="date"
              value={endDate}
              max={getTodayDateString()}
              onChange={(event) => setEndDate(event.target.value)}
              className="input-light pl-9"
            />
          </span>
        </label>
        <label className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
          Batch
          <select
            value={batchId}
            onChange={(event) => setBatchId(event.target.value)}
            className="input-light mt-1.5"
          >
            <option value="all">All Batches</option>
            <option value="1">Batch 1</option>
            <option value="2">Batch 2</option>
            <option value="3">Batch 3</option>
          </select>
        </label>
      </div>

      <div className="mt-6 flex flex-col justify-end gap-3 border-t border-[#E0ECFF] pt-5 sm:flex-row">
        <button
          type="button"
          onClick={() => handleDownload('excel')}
          disabled={Boolean(downloading)}
          className="btn-secondary"
        >
          {downloading === 'excel'
            ? <Loader2 className="h-4 w-4 animate-spin" />
            : <FileSpreadsheet className="h-4 w-4" />}
          Download Excel (.xlsx)
        </button>
        <button
          type="button"
          onClick={() => handleDownload('pdf')}
          disabled={Boolean(downloading)}
          className="btn-primary"
        >
          {downloading === 'pdf'
            ? <Loader2 className="h-4 w-4 animate-spin" />
            : <FileText className="h-4 w-4" />}
          Download PDF (.pdf)
        </button>
      </div>
    </Modal>
  );
}
