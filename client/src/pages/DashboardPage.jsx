import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Calendar,
  CalendarClock,
  Download,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  UserPlus,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Modal from '../components/Modal';
import StudentFormModal from '../components/StudentFormModal';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DAY_THEMES, formatDisplayDate, getTodayDateString } from '../utils/dateUtils';
import { exportReportToExcel, exportReportToPDF } from '../utils/exportUtils';

export default function DashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const today = getTodayDateString();

  const [days, setDays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add Student Modal (Dashboard ONLY)
  const [addStudentOpen, setAddStudentOpen] = useState(false);
  const [addingStudent, setAddingStudent] = useState(false);

  // Inline Date-Range Report bar state
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [dayFilter, setDayFilter] = useState('all');
  const [exportingType, setExportingType] = useState('');

  // Batch-Wise Attendance Report modal state
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchStartDate, setBatchStartDate] = useState(today);
  const [batchEndDate, setBatchEndDate] = useState(today);
  const [batchFilter, setBatchFilter] = useState('all');
  const [batchExporting, setBatchExporting] = useState('');

  const fetchDays = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/days');
      setDays(res.data.days || []);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load day schedules.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDays();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAddStudent = async ({ regNo, name, batchId, section }) => {
    setAddingStudent(true);
    try {
      const res = await api.post('/students', { regNo, name, batchId, section });
      const created = res.data.student;
      setAddStudentOpen(false);
      showToast(
        `Added ${created.regNo} to ${created.batchName} (${created.section}).`,
        'success'
      );
      await fetchDays();
    } finally {
      setAddingStudent(false);
    }
  };

  const runDirectExport = async ({
    targetStart,
    targetEnd,
    targetDay = 'all',
    targetBatch = 'all',
    format,
    setBusy,
  }) => {
    if (!targetStart || !targetEnd) {
      showToast('Please select both Start Date and End Date.', 'error');
      return;
    }
    if (targetStart > targetEnd) {
      showToast('Start Date cannot be after End Date.', 'error');
      return;
    }

    setBusy(format);
    try {
      const res = await api.get('/attendance/report', {
        params: {
          startDate: targetStart,
          endDate: targetEnd,
          day: targetDay,
          batchId: targetBatch,
        },
      });
      const rows = res.data.rows || [];

      const filename =
        format === 'excel'
          ? exportReportToExcel({
              rows,
              startDate: targetStart,
              endDate: targetEnd,
              dayFilter: targetDay,
              batchFilter: targetBatch,
            })
          : exportReportToPDF({
              rows,
              startDate: targetStart,
              endDate: targetEnd,
              dayFilter: targetDay,
              batchFilter: targetBatch,
            });

      showToast(`Downloaded ${filename}`, 'success');
    } catch (err) {
      console.error(err);
      showToast(err.response?.data?.message || err.message || 'Export failed.', 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* Welcome & Action Bar */}
        <section className="club-card p-5 sm:p-7">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-xs font-bold text-[#1D4ED8]">
                <CalendarClock className="h-3.5 w-3.5" />
                {formatDisplayDate(today)} • II Year B.Tech (Sem-II)
              </span>
              <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-[#1E293B] sm:text-3xl">
                Attendance Dashboard — {user?.name || 'Coordinator'}
              </h1>
              <p className="mt-1 text-sm text-[#64748B]">
                Select a scheduled day below to mark attendance, add a new student, or export 4-column reports.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                onClick={() => setAddStudentOpen(true)}
                className="btn-primary min-h-[44px] text-xs sm:text-sm"
              >
                <UserPlus className="h-4 w-4" />
                + Add Student
              </button>
              <Link
                to="/attendance-overview"
                className="btn-secondary min-h-[44px] text-xs sm:text-sm"
              >
                <BarChart3 className="h-4 w-4 text-[#2563EB]" />
                Attendance Overview / Reports
              </Link>
              <button
                type="button"
                onClick={() => setBatchModalOpen(true)}
                className="btn-indigo min-h-[44px] text-xs sm:text-sm"
              >
                <Download className="h-4 w-4" />
                Batch-Wise Attendance Report
              </button>
            </div>
          </div>

          {/* Inline Date-Range Report Bar */}
          <div className="mt-6 rounded-2xl border border-[#E0ECFF] bg-[#F4F8FF] p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
              <div className="lg:col-span-3">
                <label
                  htmlFor="dash-start-date"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
                >
                  Start Date
                </label>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2563EB]" />
                  <input
                    id="dash-start-date"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="input-light bg-white pl-9 font-semibold min-h-[44px]"
                  />
                </div>
              </div>

              <div className="lg:col-span-3">
                <label
                  htmlFor="dash-end-date"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
                >
                  End Date
                </label>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2563EB]" />
                  <input
                    id="dash-end-date"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="input-light bg-white pl-9 font-semibold min-h-[44px]"
                  />
                </div>
              </div>

              <div className="lg:col-span-2">
                <label
                  htmlFor="dash-day-filter"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
                >
                  Day Filter
                </label>
                <select
                  id="dash-day-filter"
                  value={dayFilter}
                  onChange={(e) => setDayFilter(e.target.value)}
                  className="input-light bg-white font-semibold min-h-[44px]"
                >
                  <option value="all">All Days</option>
                  <option value="monday">Monday</option>
                  <option value="thursday">Thursday</option>
                  <option value="saturday">Saturday</option>
                </select>
              </div>

              <div className="lg:col-span-4 flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={Boolean(exportingType)}
                  onClick={() =>
                    runDirectExport({
                      targetStart: startDate,
                      targetEnd: endDate,
                      targetDay: dayFilter,
                      targetBatch: 'all',
                      format: 'excel',
                      setBusy: setExportingType,
                    })
                  }
                  className="btn-mint flex-1 min-h-[44px] px-3 text-xs sm:text-sm"
                >
                  {exportingType === 'excel' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" />
                  )}
                  Download Excel (.xlsx)
                </button>

                <button
                  type="button"
                  disabled={Boolean(exportingType)}
                  onClick={() =>
                    runDirectExport({
                      targetStart: startDate,
                      targetEnd: endDate,
                      targetDay: dayFilter,
                      targetBatch: 'all',
                      format: 'pdf',
                      setBusy: setExportingType,
                    })
                  }
                  className="btn-secondary flex-1 min-h-[44px] px-3 text-xs sm:text-sm"
                >
                  {exportingType === 'pdf' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileText className="h-4 w-4 text-[#2563EB]" />
                  )}
                  Download PDF (.pdf)
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Scheduled Days Heading */}
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-[#1E293B] sm:text-xl">
              Scheduled Coding Club Days
            </h2>
            <p className="text-sm text-[#64748B]">
              03:00 PM – 03:45 PM • Click any Day card to open its attendance sheet.
            </p>
          </div>
          <button
            type="button"
            onClick={fetchDays}
            className="btn-secondary min-h-[40px] text-xs sm:text-sm px-3.5 py-2"
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* 3 Clean Day Cards (1 col on mobile, 3 cols on desktop) */}
        {loading ? (
          <div className="grid gap-6 grid-cols-1 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="club-card p-6 animate-pulse">
                <div className="h-6 w-32 rounded-full bg-[#DBEAFE] mb-4" />
                <div className="h-4 w-3/4 rounded bg-[#EFF6FF] mb-3" />
                <div className="h-4 w-1/2 rounded bg-[#EFF6FF] mb-6" />
                <div className="h-11 w-full rounded-xl bg-[#EFF6FF]" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="club-card border-[#FECACA] bg-[#FEF2F2] p-8 text-center">
            <p className="text-base font-bold text-[#991B1B]">{error}</p>
            <button type="button" onClick={fetchDays} className="btn-primary mt-5">
              Try Again
            </button>
          </div>
        ) : (
          <div className="grid gap-6 grid-cols-1 lg:grid-cols-3">
            {days.map((d) => {
              const theme = DAY_THEMES[d.dayKey] || DAY_THEMES.monday;

              return (
                <Link
                  key={d.dayKey}
                  to={`/day/${d.dayKey}`}
                  className="group club-card overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-1 hover:shadow-hover focus:outline-none focus:ring-4 focus:ring-[#DBEAFE]"
                >
                  {/* Clean Header */}
                  <div className={`${theme.headerBg} border-b border-[#E0ECFF] p-6`}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${theme.badgeBg}`}
                        >
                          <span className={`h-2 w-2 rounded-full ${theme.dotColor}`} />
                          {d.batchLabel}
                        </span>
                        <h3 className="mt-3 text-2xl font-extrabold text-[#1E293B]">
                          {d.dayLabel}
                        </h3>
                      </div>
                      <div className="rounded-2xl border border-[#DBEAFE] bg-white px-3.5 py-2 text-center shadow-sm">
                        <p className="text-xl font-extrabold leading-none text-[#1E293B]">
                          {d.totalStudents}
                        </p>
                        <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                          Students
                        </p>
                      </div>
                    </div>

                    <div className="mt-3.5 flex items-center gap-2 text-xs font-semibold text-[#475569]">
                      <CalendarClock className={`h-4 w-4 shrink-0 ${theme.accentText}`} />
                      <span>{d.time}</span>
                    </div>
                  </div>

                  {/* Batches & Sections Only (no Present/Absent summary buttons) */}
                  <div className="flex flex-1 flex-col p-6">
                    <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#64748B]">
                      <Layers className="h-3.5 w-3.5" />
                      Assigned Batches &amp; Sections
                    </p>

                    <div className="space-y-3 mb-6 flex-1">
                      {(d.batches || []).map((b) => (
                        <div
                          key={b.batchId}
                          className="rounded-xl border border-[#E0ECFF] bg-[#F8FBFF] px-3.5 py-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-[#1D4ED8]">
                              {b.batchName}
                            </span>
                            <span className="rounded-full bg-white border border-[#DBEAFE] px-2 py-0.5 text-[11px] font-bold text-[#475569]">
                              {b.studentCount} Students
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {b.sections.map((sec) => (
                              <span
                                key={sec}
                                className={`rounded-md border px-2 py-0.5 text-xs font-bold ${theme.chipBg}`}
                              >
                                {sec}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex min-h-[44px] items-center justify-between rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] px-4 py-3 text-sm font-bold text-[#1D4ED8] transition group-hover:bg-gradient-to-r group-hover:from-[#3B82F6] group-hover:to-[#2563EB] group-hover:text-white group-hover:border-transparent">
                      <span>Open {d.dayLabel} Attendance</span>
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      {/* Add Student Modal (Dashboard ONLY) */}
      <StudentFormModal
        isOpen={addStudentOpen}
        onClose={() => setAddStudentOpen(false)}
        mode="add"
        onSubmit={handleAddStudent}
        submitting={addingStudent}
      />

      {/* Batch-Wise Attendance Report Modal */}
      <Modal
        isOpen={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        title="Batch-Wise Attendance Report"
        subtitle="Select a date range and batch to download the 4-column report (Reg No, Name, Batch Name, Attendance Percentage %)."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#64748B]">
                Start Date
              </label>
              <input
                type="date"
                value={batchStartDate}
                onChange={(e) => setBatchStartDate(e.target.value)}
                className="input-light font-semibold min-h-[44px]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#64748B]">
                End Date
              </label>
              <input
                type="date"
                value={batchEndDate}
                onChange={(e) => setBatchEndDate(e.target.value)}
                className="input-light font-semibold min-h-[44px]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-[#64748B]">
              Select Batch
            </label>
            <select
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="input-light font-semibold min-h-[44px]"
            >
              <option value="all">All Batches</option>
              <option value="1">Batch 1</option>
              <option value="2">Batch 2</option>
              <option value="3">Batch 3</option>
            </select>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              disabled={Boolean(batchExporting)}
              onClick={() =>
                runDirectExport({
                  targetStart: batchStartDate,
                  targetEnd: batchEndDate,
                  targetDay: 'all',
                  targetBatch: batchFilter,
                  format: 'excel',
                  setBusy: setBatchExporting,
                })
              }
              className="btn-mint flex-1 min-h-[44px]"
            >
              {batchExporting === 'excel' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-4 w-4" />
              )}
              Download Excel (.xlsx)
            </button>

            <button
              type="button"
              disabled={Boolean(batchExporting)}
              onClick={() =>
                runDirectExport({
                  targetStart: batchStartDate,
                  targetEnd: batchEndDate,
                  targetDay: 'all',
                  targetBatch: batchFilter,
                  format: 'pdf',
                  setBusy: setBatchExporting,
                })
              }
              className="btn-primary flex-1 min-h-[44px]"
            >
              {batchExporting === 'pdf' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
              Download PDF (.pdf)
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
