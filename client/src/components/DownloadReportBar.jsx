import { useState } from 'react';
import { CalendarDays, Download, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { getTodayDateString } from '../utils/dateUtils';
import { exportReportToExcel, exportReportToPDF } from '../utils/reportExportUtils';

export default function DownloadReportBar({ defaultDay = 'All Days' }) {
  const today = getTodayDateString();
  const [startDate, setStartDate] = useState('2000-01-01');
  const [endDate, setEndDate] = useState(today);
  const [day, setDay] = useState(defaultDay);
  const [downloading, setDownloading] = useState('');
  const { showToast } = useToast();

  const handleDownload = async (format) => {
    if (!startDate || !endDate || startDate > endDate) {
      showToast('Choose a valid date range with the start date on or before the end date.', 'error');
      return;
    }

    setDownloading(format);
    try {
      const { data } = await api.get('/attendance/report', {
        params: { startDate, endDate, day },
      });
      const filename =
        format === 'excel' ? exportReportToExcel(data) : exportReportToPDF(data);
      showToast(`Downloaded ${filename}`, 'success');
    } catch (error) {
      showToast(error.response?.data?.message || 'Failed to generate attendance report.', 'error');
    } finally {
      setDownloading('');
    }
  };

  return (
    <section className="club-card p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#DBEAFE] text-[#1D4ED8]">
          <Download className="h-4 w-4" />
        </span>
        <div>
          <h2 className="text-base font-extrabold text-[#1E293B]">Download Attendance Report</h2>
          <p className="text-xs text-[#64748B]">Export student attendance totals for a date range.</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto_auto] lg:items-end">
        <label className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
          Start Date
          <span className="relative mt-1.5 block">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3B82F6]" />
            <input type="date" value={startDate} max={today} onChange={(event) => setStartDate(event.target.value)} className="input-light pl-9" />
          </span>
        </label>
        <label className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
          End Date
          <span className="relative mt-1.5 block">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3B82F6]" />
            <input type="date" value={endDate} max={today} onChange={(event) => setEndDate(event.target.value)} className="input-light pl-9" />
          </span>
        </label>
        <label className="text-xs font-bold uppercase tracking-wide text-[#64748B]">
          Day
          <select value={day} onChange={(event) => setDay(event.target.value)} className="input-light mt-1.5">
            <option>All Days</option>
            <option>Monday</option>
            <option>Thursday</option>
            <option>Saturday</option>
          </select>
        </label>
        <button type="button" onClick={() => handleDownload('excel')} disabled={Boolean(downloading)} className="btn-secondary">
          {downloading === 'excel' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
          Download Excel (.xlsx)
        </button>
        <button type="button" onClick={() => handleDownload('pdf')} disabled={Boolean(downloading)} className="btn-primary">
          {downloading === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
          Download PDF (.pdf)
        </button>
      </div>
    </section>
  );
}
