import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Calendar,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  Search,
  Users,
  X,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatDDMMYYYY, getTodayDateString } from '../utils/dateUtils';
import { exportReportToExcel, exportReportToPDF } from '../utils/exportUtils';

export default function AttendanceOverviewPage() {
  const { showToast } = useToast();
  const today = getTodayDateString();

  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [dayFilter, setDayFilter] = useState('all');
  const [batchFilter, setBatchFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [rows, setRows] = useState([]);
  const [sessionsMatched, setSessionsMatched] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchReport = useCallback(async () => {
    if (!startDate || !endDate) return;
    if (startDate > endDate) {
      setError('Start Date cannot be after End Date.');
      setRows([]);
      setSessionsMatched(0);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await api.get('/attendance/report', {
        params: {
          startDate,
          endDate,
          day: dayFilter,
          batchId: batchFilter,
        },
      });
      setRows(res.data.rows || []);
      setSessionsMatched(res.data.sessionsMatched || 0);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load attendance report.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, dayFilter, batchFilter, showToast]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.regNo.toLowerCase().includes(q) ||
        (r.name || '').toLowerCase().includes(q) ||
        r.batchName.toLowerCase().includes(q)
    );
  }, [rows, searchQuery]);

  const handleDownloadExcel = () => {
    try {
      const filename = exportReportToExcel({
        rows: filteredRows,
        startDate,
        endDate,
        dayFilter,
        batchFilter,
      });
      showToast(`Downloaded ${filename}`, 'success');
    } catch (err) {
      console.error(err);
      showToast(err.message || 'Failed to generate Excel file.', 'error');
    }
  };

  const handleDownloadPDF = () => {
    try {
      const filename = exportReportToPDF({
        rows: filteredRows,
        startDate,
        endDate,
        dayFilter,
        batchFilter,
      });
      showToast(`Downloaded ${filename}`, 'success');
    } catch (err) {
      console.error(err);
      showToast(err.message || 'Failed to generate PDF file.', 'error');
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar showBack />

      <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 py-6 sm:px-6 lg:px-8 space-y-5">
        {/* Top Filter & Export Card */}
        <section className="club-card overflow-hidden">
          <div className="bg-gradient-to-br from-[#EFF6FF] via-[#F4F8FF] to-white border-b border-[#E0ECFF] px-5 py-5 sm:px-7">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-[#DBEAFE] px-3 py-1 text-xs font-bold text-[#1D4ED8]">
                  <Filter className="h-3.5 w-3.5" />
                  Attendance Overview &amp; Reports
                </span>
                <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-[#1E293B] sm:text-3xl">
                  Student Attendance Summary
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadExcel}
                  disabled={loading || filteredRows.length === 0}
                  className="btn-mint text-xs sm:text-sm"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  Download Excel (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPDF}
                  disabled={loading || filteredRows.length === 0}
                  className="btn-primary text-xs sm:text-sm"
                >
                  <FileText className="h-4 w-4" />
                  Download PDF (.pdf)
                </button>
              </div>
            </div>
          </div>

          <div className="p-4 sm:p-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label
                htmlFor="overview-start"
                className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
              >
                Start Date
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2563EB]" />
                <input
                  id="overview-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="input-light pl-10 font-semibold"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="overview-end"
                className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
              >
                End Date
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2563EB]" />
                <input
                  id="overview-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="input-light pl-10 font-semibold"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="overview-day"
                className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
              >
                Day Filter
              </label>
              <select
                id="overview-day"
                value={dayFilter}
                onChange={(e) => setDayFilter(e.target.value)}
                className="input-light font-semibold"
              >
                <option value="all">All Days</option>
                <option value="monday">Monday</option>
                <option value="thursday">Thursday</option>
                <option value="saturday">Saturday</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="overview-batch"
                className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
              >
                Batch Filter
              </label>
              <select
                id="overview-batch"
                value={batchFilter}
                onChange={(e) => setBatchFilter(e.target.value)}
                className="input-light font-semibold"
              >
                <option value="all">All Batches</option>
                <option value="1">Batch 1</option>
                <option value="2">Batch 2</option>
                <option value="3">Batch 3</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="overview-search"
                className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
              >
                Search
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3B82F6]" />
                <input
                  id="overview-search"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Reg No or Name..."
                  className="input-light pl-10 pr-8"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#94A3B8] hover:text-[#2563EB]"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Date Range Banner & 4-Column Table */}
        <section className="club-card overflow-hidden">
          <div className="border-b border-[#E0ECFF] bg-[#EFF6FF]/70 px-5 py-3.5 sm:px-6 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-[#1D4ED8]">
                {startDate === endDate ? (
                  <>
                    Attendance for <span className="font-mono">{formatDDMMYYYY(startDate)}</span>
                  </>
                ) : (
                  <>
                    Attendance from <span className="font-mono">{formatDDMMYYYY(startDate)}</span> to{' '}
                    <span className="font-mono">{formatDDMMYYYY(endDate)}</span>
                  </>
                )}
              </p>
              <p className="text-xs text-[#475569]">
                Calculated only from submitted sessions within the selected date range (inclusive). Future and unsubmitted dates are excluded.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-semibold text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-[#2563EB]" />
                {filteredRows.length} Students
              </span>
              <span>•</span>
              <span>
                {sessionsMatched} Conducted {sessionsMatched === 1 ? 'Session' : 'Sessions'} in Range
              </span>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2.5 py-14 text-sm font-semibold text-[#2563EB]">
              <Loader2 className="h-5 w-5 animate-spin" />
              Calculating attendance percentages...
            </div>
          ) : error ? (
            <div className="p-8 text-center">
              <p className="text-sm font-bold text-[#991B1B]">{error}</p>
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#64748B]">
              No student records match the selected filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#E0ECFF] bg-[#F8FBFF] text-xs font-bold uppercase tracking-wider text-[#1D4ED8]">
                    <th className="px-5 py-3.5">Reg No</th>
                    <th className="px-4 py-3.5">Name</th>
                    <th className="px-4 py-3.5">Batch Name</th>
                    <th className="px-5 py-3.5 text-right">Attendance Percentage (%)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFF6FF]">
                  {filteredRows.map((row) => (
                    <tr
                      key={`${row.batchName}-${row.regNo}`}
                      className="bg-white transition-colors hover:bg-[#F4F8FF]"
                    >
                      <td className="px-5 py-3 font-mono text-sm font-bold text-[#1E293B] whitespace-nowrap">
                        {row.regNo}
                      </td>
                      <td className="px-4 py-3 text-sm text-[#1E293B]">
                        {row.name ? (
                          <span className="font-medium">{row.name}</span>
                        ) : (
                          <span className="text-[#94A3B8]">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center rounded-full border border-[#DBEAFE] bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-bold text-[#1D4ED8]">
                          {row.batchName}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          {row.totalSessions > 0 ? (
                            <span className="text-[11px] font-semibold text-[#64748B]">
                              {row.present}/{row.totalSessions}
                              {row.absent > 0 ? ` (${row.absent}A)` : ''}
                            </span>
                          ) : (
                            <span className="text-[11px] text-[#94A3B8]">No classes</span>
                          )}
                          <span
                            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${
                              row.percentageValue >= 75
                                ? 'bg-[#D1FAE5] text-[#065F46]'
                                : row.percentageValue >= 50
                                ? 'bg-[#FEF3C7] text-[#92400E]'
                                : 'bg-[#FEE2E2] text-[#991B1B]'
                            }`}
                          >
                            {row.attendancePercentage}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
