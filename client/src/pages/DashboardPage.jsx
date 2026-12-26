import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Calendar,
  CalendarClock,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Lock,
  RefreshCw,
  UserPlus,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import DayAccessWarningModal from '../components/DayAccessWarningModal';
import StudentFormModal from '../components/StudentFormModal';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  DAY_THEMES,
  formatDDMMYYYY,
  formatDisplayDate,
  getDateWeekdayInfo,
  getDayAccessWarningMessage,
  getISTWeekdayInfo,
  getMostRecentDateForDay,
  getTodayDateString,
} from '../utils/dateUtils';
import { exportReportToExcel, exportReportToPDF } from '../utils/exportUtils';

export default function DashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const today = getTodayDateString();
  const [istInfo, setIstInfo] = useState(() => getISTWeekdayInfo());
  const [selectedDate, setSelectedDate] = useState(() => getTodayDateString());
  const [blockedDay, setBlockedDay] = useState(null);

  const selectedDateInfo = getDateWeekdayInfo(selectedDate) || istInfo;

  const [days, setDays] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Add Student Modal (Dashboard ONLY)
  const [addStudentOpen, setAddStudentOpen] = useState(false);
  const [addingStudent, setAddingStudent] = useState(false);

  // Inline Date-Range Report bar state
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [batchFilter, setBatchFilter] = useState('all');
  const [exportingType, setExportingType] = useState('');
  const [rangeSummary, setRangeSummary] = useState({
    loading: false,
    error: '',
    totalStudents: 0,
    sessionsMatched: 0,
    avgPercentage: 0,
  });

  const fetchDays = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/days');
      setDays(res.data.days || []);
      if (res.data.todayIST) {
        setIstInfo(res.data.todayIST);
      }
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

  useEffect(() => {
    if (!startDate || !endDate) return;
    if (startDate > endDate) {
      setRangeSummary({
        loading: false,
        error: 'Start Date cannot be after End Date.',
        totalStudents: 0,
        sessionsMatched: 0,
        avgPercentage: 0,
      });
      return;
    }

    let cancelled = false;
    async function loadRangeSummary() {
      setRangeSummary((prev) => ({ ...prev, loading: true, error: '' }));
      try {
        const res = await api.get('/attendance/report', {
          params: {
            startDate,
            endDate,
            day: 'all',
            batchId: batchFilter,
          },
        });
        if (cancelled) return;
        const rows = res.data.rows || [];
        const sessionsMatched = Number(res.data.sessionsMatched || 0);
        const avg =
          rows.length > 0 && sessionsMatched > 0
            ? rows.reduce((sum, r) => sum + (Number.isFinite(r.percentageValue) ? r.percentageValue : 0), 0) /
              rows.length
            : 0;
        setRangeSummary({
          loading: false,
          error: '',
          totalStudents: rows.length,
          sessionsMatched,
          avgPercentage: Number(avg.toFixed(2)),
        });
      } catch (err) {
        if (cancelled) return;
        setRangeSummary({
          loading: false,
          error: err.response?.data?.message || 'Unable to load range summary.',
          totalStudents: 0,
          sessionsMatched: 0,
          avgPercentage: 0,
        });
      }
    }

    loadRangeSummary();
    return () => {
      cancelled = true;
    };
  }, [startDate, endDate, batchFilter]);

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

      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 sm:px-6 sm:py-6 lg:px-8 space-y-4 sm:space-y-6">
        {/* Welcome & Action Bar */}
        <section className="club-card p-4 sm:p-7">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-[11px] sm:text-xs font-bold text-[#1D4ED8]">
                <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                {formatDisplayDate(today)} • II Year B.Tech (Sem-II)
              </span>
              <h1 className="mt-2.5 text-xl font-extrabold tracking-tight text-[#1E293B] sm:text-3xl leading-tight">
                Attendance Dashboard — {user?.name || 'Coordinator'}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[#64748B]">
                Select a scheduled day below to mark attendance, add a new student, or export 4-column reports.
              </p>
            </div>

            {/* Side-by-side on desktop/laptop AND compact 2-col thumb-friendly grid on mobile */}
            <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-row sm:flex-nowrap sm:items-center sm:shrink-0">
              <button
                type="button"
                onClick={() => setAddStudentOpen(true)}
                className="btn-primary min-h-[44px] px-3.5 sm:px-5 text-xs sm:text-sm whitespace-nowrap"
              >
                <UserPlus className="h-4 w-4 shrink-0" />
                <span>Add Student</span>
              </button>
              <Link
                to="/attendance-overview"
                className="btn-secondary min-h-[44px] px-3.5 sm:px-4 text-xs sm:text-sm whitespace-nowrap"
              >
                <BarChart3 className="h-4 w-4 text-[#2563EB] shrink-0" />
                <span className="sm:hidden">Reports</span>
                <span className="hidden sm:inline">Attendance Overview / Reports</span>
              </Link>
            </div>
          </div>

          {/* Inline Date-Range Report Bar */}
          <div className="mt-4 sm:mt-6 rounded-2xl border border-[#E0ECFF] bg-[#F4F8FF] p-3.5 sm:p-4">
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-12 lg:items-end">
              <div className="col-span-1 lg:col-span-2">
                <label
                  htmlFor="dash-start-date"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#64748B]"
                >
                  Start Date
                </label>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-2.5 sm:left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2563EB]" />
                  <input
                    id="dash-start-date"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="input-light bg-white pl-8 sm:pl-9 pr-2 text-xs sm:text-sm font-semibold min-h-[44px]"
                  />
                </div>
              </div>

              <div className="col-span-1 lg:col-span-2">
                <label
                  htmlFor="dash-end-date"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#64748B]"
                >
                  End Date
                </label>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-2.5 sm:left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2563EB]" />
                  <input
                    id="dash-end-date"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="input-light bg-white pl-8 sm:pl-9 pr-2 text-xs sm:text-sm font-semibold min-h-[44px]"
                  />
                </div>
              </div>

              <div className="col-span-2 lg:col-span-2">
                <label
                  htmlFor="dash-batch-filter"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#64748B]"
                >
                  Batch Filter
                </label>
                <select
                  id="dash-batch-filter"
                  value={batchFilter}
                  onChange={(e) => setBatchFilter(e.target.value)}
                  className="input-light bg-white text-xs sm:text-sm font-semibold min-h-[44px]"
                >
                  <option value="all">All Batches</option>
                  <option value="1">Batch 1</option>
                  <option value="2">Batch 2</option>
                  <option value="3">Batch 3</option>
                </select>
              </div>

              <div className="col-span-2 lg:col-span-6 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={Boolean(exportingType)}
                  onClick={() =>
                    runDirectExport({
                      targetStart: startDate,
                      targetEnd: endDate,
                      targetDay: 'all',
                      targetBatch: batchFilter,
                      format: 'excel',
                      setBusy: setExportingType,
                    })
                  }
                  className="btn-mint min-h-[44px] px-2.5 sm:px-4 text-xs sm:text-sm whitespace-nowrap"
                >
                  {exportingType === 'excel' ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4 shrink-0" />
                  )}
                  <span className="sm:hidden">Excel (.xlsx)</span>
                  <span className="hidden sm:inline">Download Excel (.xlsx)</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(exportingType)}
                  onClick={() =>
                    runDirectExport({
                      targetStart: startDate,
                      targetEnd: endDate,
                      targetDay: 'all',
                      targetBatch: batchFilter,
                      format: 'pdf',
                      setBusy: setExportingType,
                    })
                  }
                  className="btn-secondary min-h-[44px] px-2.5 sm:px-4 text-xs sm:text-sm whitespace-nowrap"
                >
                  {exportingType === 'pdf' ? (
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  ) : (
                    <FileText className="h-4 w-4 text-[#2563EB] shrink-0" />
                  )}
                  <span className="sm:hidden">PDF (.pdf)</span>
                  <span className="hidden sm:inline">Download PDF (.pdf)</span>
                </button>
              </div>
            </div>

            {/* Compact Live Date-Range Summary Strip */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#DBEAFE] pt-2.5 text-xs">
              {rangeSummary.loading ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#2563EB]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Calculating attendance for selected range...
                </span>
              ) : rangeSummary.error ? (
                <span className="font-semibold text-[#991B1B]">{rangeSummary.error}</span>
              ) : (
                <>
                  <span className="font-semibold text-[#475569]">
                    Range:{' '}
                    <strong className="font-mono text-[#1D4ED8]">
                      {startDate === endDate
                        ? formatDDMMYYYY(startDate)
                        : `${formatDDMMYYYY(startDate)} to ${formatDDMMYYYY(endDate)}`}
                    </strong>{' '}
                    •{' '}
                    <strong className="text-[#1E293B]">
                      {batchFilter === 'all' ? 'All Batches' : `Batch ${batchFilter}`}
                    </strong>
                  </span>
                  <div className="flex flex-wrap items-center gap-2 font-bold">
                    <span className="rounded-full border border-[#DBEAFE] bg-white px-2.5 py-0.5 text-[#1D4ED8]">
                      {rangeSummary.sessionsMatched}{' '}
                      {rangeSummary.sessionsMatched === 1 ? 'Session' : 'Sessions'}
                    </span>
                    <span className="rounded-full border border-[#DBEAFE] bg-white px-2.5 py-0.5 text-[#334155]">
                      {rangeSummary.totalStudents} Students
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 ${
                        rangeSummary.avgPercentage >= 75
                          ? 'bg-[#D1FAE5] text-[#065F46]'
                          : rangeSummary.avgPercentage >= 50
                          ? 'bg-[#FEF3C7] text-[#92400E]'
                          : 'bg-[#FEE2E2] text-[#991B1B]'
                      }`}
                    >
                      Avg: {rangeSummary.avgPercentage.toFixed(2)}%
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Scheduled Days Heading & Attendance Date Selector */}
        <section className="club-card p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-[#1E293B] sm:text-xl">
                Scheduled Coding Club Days
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-[#64748B]">
                Select an Attendance Date — only the matching weekday dashboard opens.
              </p>
            </div>
            <button
              type="button"
              onClick={fetchDays}
              className="btn-secondary min-h-[40px] text-xs sm:text-sm px-3 py-2 shrink-0"
              disabled={loading}
              aria-label="Refresh schedules"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>

          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between border-t border-[#E0ECFF] pt-3.5">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
              <label
                htmlFor="dash-attendance-date"
                className="text-[11px] sm:text-xs font-bold uppercase tracking-wide text-[#1D4ED8]"
              >
                Attendance Date
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:flex-none min-w-[160px]">
                  <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2563EB]" />
                  <input
                    id="dash-attendance-date"
                    type="date"
                    value={selectedDate}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      if (nextDate) setSelectedDate(nextDate);
                    }}
                    className="input-light bg-white pl-9 pr-3 text-xs sm:text-sm font-semibold min-h-[42px] w-full sm:w-auto"
                  />
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                    selectedDateInfo.isScheduledDay
                      ? 'border-[#6EE7B7] bg-[#D1FAE5] text-[#065F46]'
                      : 'border-[#FCD34D] bg-[#FFFBEB] text-[#92400E]'
                  }`}
                >
                  {selectedDateInfo.dayLabel}, {formatDDMMYYYY(selectedDateInfo.date)}
                  {!selectedDateInfo.isScheduledDay && ' (No session)'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[#64748B] mr-1">
                Quick Pick:
              </span>
              {[
                { key: 'monday', label: 'Mon' },
                { key: 'thursday', label: 'Thu' },
                { key: 'saturday', label: 'Sat' },
              ].map((item) => {
                const recent = getMostRecentDateForDay(item.key, istInfo.date);
                const active = selectedDate === recent;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setSelectedDate(recent)}
                    className={`min-h-[34px] rounded-full border px-3 py-1 text-xs font-bold transition ${
                      active
                        ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                        : 'border-[#DBEAFE] bg-[#F8FBFF] text-[#1D4ED8] hover:bg-[#EFF6FF]'
                    }`}
                  >
                    {item.label} ({formatDisplayDate(recent).replace(/\s\d{4}$/, '')})
                  </button>
                );
              })}
            </div>
          </div>
        </section>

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
              const isMatchingDay = selectedDateInfo.dayKey === d.dayKey;
              const targetUrl = `/day/${d.dayKey}?date=${encodeURIComponent(selectedDateInfo.date)}`;

              const handleCardClick = (e) => {
                if (!isMatchingDay) {
                  e.preventDefault();
                  setBlockedDay({
                    dayKey: d.dayKey,
                    dayLabel: d.dayLabel,
                    message: getDayAccessWarningMessage(d.dayKey, selectedDateInfo),
                  });
                }
              };

              return (
                <Link
                  key={d.dayKey}
                  to={targetUrl}
                  onClick={handleCardClick}
                  className={`group club-card overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-1 hover:shadow-hover focus:outline-none focus:ring-4 focus:ring-[#DBEAFE] ${
                    isMatchingDay ? 'ring-2 ring-[#2563EB]/40' : 'opacity-95'
                  }`}
                >
                  {/* Clean Header */}
                  <div className={`${theme.headerBg} border-b border-[#E0ECFF] p-6`}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${theme.badgeBg}`}
                          >
                            <span className={`h-2 w-2 rounded-full ${theme.dotColor}`} />
                            {d.batchLabel}
                          </span>
                          {isMatchingDay ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#6EE7B7] bg-[#D1FAE5] px-2.5 py-1 text-[11px] font-bold text-[#065F46]">
                              Selected ({formatDDMMYYYY(selectedDateInfo.date)})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-bold text-[#64748B]">
                              <Lock className="h-3 w-3" />
                              {d.dayLabel} Dates Only
                            </span>
                          )}
                        </div>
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

                  {/* Batches, Sections & Room Allocations */}
                  <div className="flex flex-1 flex-col p-6">
                    <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#64748B]">
                      <Layers className="h-3.5 w-3.5" />
                      Assigned Batches &amp; Sections
                    </p>

                    <div className="space-y-3 mb-4 flex-1">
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

                      {Array.isArray(d.rooms) && d.rooms.length > 0 && (
                        <div className="rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5 space-y-1">
                          {d.rooms.map((r) => (
                            <div key={r.room} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-bold text-[#1E293B] shrink-0">{r.room}</span>
                              <span className="text-[#64748B] truncate">{r.sections.join(', ')}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div
                      className={`flex min-h-[44px] items-center justify-between rounded-xl border px-4 py-3 text-sm font-bold transition ${
                        isMatchingDay
                          ? 'border-[#DBEAFE] bg-[#EFF6FF] text-[#1D4ED8] group-hover:bg-gradient-to-r group-hover:from-[#3B82F6] group-hover:to-[#2563EB] group-hover:text-white group-hover:border-transparent'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                      }`}
                    >
                      <span>
                        {isMatchingDay
                          ? `Open ${d.dayLabel} (${formatDDMMYYYY(selectedDateInfo.date)})`
                          : `Pick a ${d.dayLabel} Date`}
                      </span>
                      {isMatchingDay ? (
                        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                      ) : (
                        <Lock className="h-4 w-4" />
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      {/* Day-Wise Access Warning Modal */}
      <DayAccessWarningModal
        isOpen={Boolean(blockedDay)}
        onClose={() => setBlockedDay(null)}
        warningMessage={blockedDay?.message}
        targetDayLabel={blockedDay?.dayLabel}
        selectedDateInfo={selectedDateInfo}
        onGoToCorrectDay={() => {
          setBlockedDay(null);
          if (selectedDateInfo.isScheduledDay) {
            navigate(`/day/${selectedDateInfo.dayKey}?date=${encodeURIComponent(selectedDateInfo.date)}`);
          }
        }}
      />

      {/* Add Student Modal (Dashboard ONLY) */}
      <StudentFormModal
        isOpen={addStudentOpen}
        onClose={() => setAddStudentOpen(false)}
        mode="add"
        onSubmit={handleAddStudent}
        submitting={addingStudent}
      />
    </div>
  );
}
