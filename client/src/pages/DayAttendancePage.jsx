import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  Calendar,
  CalendarClock,
  Check,
  CheckCheck,
  CheckCircle2,
  Loader2,
  MoreVertical,
  PencilLine,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Modal from '../components/Modal';
import StudentFormModal from '../components/StudentFormModal';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import {
  DAY_THEMES,
  formatDisplayDate,
  getDayFromDateString,
  getTodayDateString,
} from '../utils/dateUtils';

export default function DayAttendancePage() {
  const { day: rawDay } = useParams();
  const dayKey = String(rawDay || '').trim().toLowerCase();
  const theme = DAY_THEMES[dayKey] || DAY_THEMES.monday;
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [dayInfo, setDayInfo] = useState(null);
  const [sections, setSections] = useState([]);
  const [loadingRoster, setLoadingRoster] = useState(true);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [rosterError, setRosterError] = useState('');

  // Attendance session metadata
  const today = getTodayDateString();
  const [date, setDate] = useState(today);
  const [topic, setTopic] = useState('');
  const [statusMap, setStatusMap] = useState({});
  const [saving, setSaving] = useState(false);

  // Filters
  const [roomFilter, setRoomFilter] = useState('All Rooms');
  const [batchFilter, setBatchFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // 3-dot menu state (stores student._id)
  const [openMenuId, setOpenMenuId] = useState(null);

  // Edit / Delete Modals (Add Student is on Dashboard only)
  const [editingStudent, setEditingStudent] = useState(null);
  const [studentSubmitting, setStudentSubmitting] = useState(false);
  const [deletingStudent, setDeletingStudent] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [successSummary, setSuccessSummary] = useState(null);

  // Close 3-dot dropdown when clicking outside
  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [openMenuId]);

  // Load day roster
  const loadRoster = useCallback(async () => {
    if (!['monday', 'thursday', 'saturday'].includes(dayKey)) {
      setRosterError(
        'Invalid day. Please return to the dashboard and select Monday, Thursday, or Saturday.'
      );
      setLoadingRoster(false);
      return;
    }
    setLoadingRoster(true);
    setRosterError('');
    try {
      const res = await api.get(`/days/${dayKey}/students`);
      setDayInfo(res.data.day);
      setSections(res.data.sections || []);
      setRoomFilter('All Rooms');
      setBatchFilter('all');
    } catch (err) {
      setRosterError(err.response?.data?.message || 'Failed to load day roster.');
    } finally {
      setLoadingRoster(false);
    }
  }, [dayKey]);

  // Load saved attendance for selected date
  const loadAttendanceForDate = useCallback(
    async (targetDate) => {
      if (!['monday', 'thursday', 'saturday'].includes(dayKey)) return;
      setLoadingAttendance(true);
      try {
        const res = await api.get(`/attendance/${dayKey}`, {
          params: { date: targetDate },
        });
        const data = res.data;
        const map = {};
        if (Array.isArray(data.records)) {
          for (const rec of data.records) {
            if (rec.studentId) {
              map[rec.studentId] = rec.status || 'Unmarked';
            }
          }
        }
        setStatusMap(map);
        setTopic(data.topic || '');
      } catch (err) {
        showToast(err.response?.data?.message || 'Failed to load saved attendance.', 'error');
      } finally {
        setLoadingAttendance(false);
      }
    },
    [dayKey, showToast]
  );

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  useEffect(() => {
    loadAttendanceForDate(date);
  }, [date, loadAttendanceForDate]);

  // Room options for dropdown
  const roomOptions = useMemo(() => {
    if (!dayInfo?.rooms) return ['All Rooms'];
    return ['All Rooms', ...dayInfo.rooms.map((r) => r.room)];
  }, [dayInfo]);

  // Batch filter chips for this day
  const batchChips = useMemo(() => {
    const ids = dayInfo?.batchIds || [];
    return [
      { key: 'all', label: 'All Batches' },
      ...ids.map((id) => ({ key: String(id), label: `Batch ${id}` })),
    ];
  }, [dayInfo]);

  // Filtered sections
  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sections
      .filter((sec) => roomFilter === 'All Rooms' || sec.room === roomFilter)
      .filter((sec) => batchFilter === 'all' || String(sec.batchId) === batchFilter)
      .map((sec) => {
        const filtered = sec.students.filter((st) => {
          if (!q) return true;
          return (
            st.regNo.toLowerCase().includes(q) ||
            (st.name || '').toLowerCase().includes(q) ||
            sec.section.toLowerCase().includes(q) ||
            sec.batchName.toLowerCase().includes(q)
          );
        });
        return {
          ...sec,
          filteredStudents: filtered,
        };
      })
      .filter((sec) => (q ? sec.filteredStudents.length > 0 : true));
  }, [sections, roomFilter, batchFilter, searchQuery]);

  // Global flat list & S.No lookup
  const { allStudents, serialNumberMap } = useMemo(() => {
    const flat = [];
    const snMap = {};
    let sn = 1;
    for (const sec of sections) {
      for (const st of sec.students) {
        flat.push(st);
        snMap[st._id] = sn++;
      }
    }
    return { allStudents: flat, serialNumberMap: snMap };
  }, [sections]);

  // Live counters (over visible students in selected Room / Batch)
  const visibleStudents = useMemo(
    () =>
      sections
        .filter((sec) => roomFilter === 'All Rooms' || sec.room === roomFilter)
        .filter((sec) => batchFilter === 'all' || String(sec.batchId) === batchFilter)
        .flatMap((sec) => sec.students),
    [sections, roomFilter, batchFilter]
  );

  const stats = useMemo(() => {
    const total = visibleStudents.length;
    let present = 0;
    let absent = 0;
    let unmarked = 0;

    for (const st of visibleStudents) {
      const status = statusMap[st._id] || 'Unmarked';
      if (status === 'Present') present += 1;
      else if (status === 'Absent') absent += 1;
      else unmarked += 1;
    }

    return { total, present, absent, unmarked };
  }, [visibleStudents, statusMap]);

  // Attendance actions
  const toggleStudentStatus = (studentId, nextStatus) => {
    setStatusMap((prev) => {
      const current = prev[studentId] || 'Unmarked';
      const updated = current === nextStatus ? 'Unmarked' : nextStatus;
      return { ...prev, [studentId]: updated };
    });
  };

  const markVisiblePresent = () => {
    setStatusMap((prev) => {
      const next = { ...prev };
      for (const st of visibleStudents) {
        next[st._id] = 'Present';
      }
      return next;
    });
    showToast(`Marked ${visibleStudents.length} students as Present.`, 'info');
  };

  const resetVisible = () => {
    setStatusMap((prev) => {
      const next = { ...prev };
      for (const st of visibleStudents) {
        delete next[st._id];
      }
      return next;
    });
    showToast('Cleared marks for current view.', 'info');
  };

  const handleSubmitAttendance = async () => {
    if (!date) {
      showToast('Please select an Attendance Date.', 'error');
      return;
    }

    setSaving(true);
    try {
      const records = allStudents.map((st) => ({
        studentId: st._id,
        regNo: st.regNo,
        name: st.name || '',
        section: st.section,
        batchId: st.batchId,
        batchName: st.batchName,
        room: st.room,
        status: statusMap[st._id] || 'Unmarked',
      }));

      const res = await api.post(`/attendance/${dayKey}`, {
        date,
        day: dayInfo?.dayLabel || getDayFromDateString(date),
        topic: topic.trim(),
        records,
      });

      const summary = res.data.summary || {
        present: allStudents.filter((s) => statusMap[s._id] === 'Present').length,
        absent: allStudents.filter((s) => statusMap[s._id] === 'Absent').length,
      };

      setSuccessSummary({
        dayLabel: dayInfo?.dayLabel || dayKey,
        date,
        present: summary.present,
        absent: summary.absent,
      });
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to submit attendance.', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Student Edit & Delete (via 3-dot menu)
  const handleEditStudent = async ({ regNo, name, section }) => {
    if (!editingStudent) return;
    setStudentSubmitting(true);
    try {
      const res = await api.put(`/students/${editingStudent._id}`, {
        regNo,
        name,
        section,
      });
      const updated = res.data.student;

      setSections((prev) =>
        prev.map((sec) => {
          const exists = sec.students.some((st) => st._id === updated._id);
          if (!exists) return sec;
          const nextStudents = sec.students.map((st) =>
            st._id === updated._id ? { ...st, ...updated } : st
          );
          return { ...sec, students: nextStudents };
        })
      );
      setEditingStudent(null);
      showToast(`Updated ${updated.regNo} successfully.`, 'success');
    } finally {
      setStudentSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingStudent) return;
    setDeletingBusy(true);
    try {
      await api.delete(`/students/${deletingStudent._id}`);
      const deletedId = deletingStudent._id;

      setSections((prev) =>
        prev.map((sec) => {
          if (sec.section !== deletingStudent.section) return sec;
          const next = sec.students.filter((st) => st._id !== deletedId);
          return { ...sec, count: next.length, students: next };
        })
      );
      setStatusMap((prev) => {
        const next = { ...prev };
        delete next[deletedId];
        return next;
      });
      showToast(`Removed ${deletingStudent.regNo}.`, 'success');
      setDeletingStudent(null);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to remove student.', 'error');
    } finally {
      setDeletingBusy(false);
    }
  };

  if (loadingRoster) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar showBack />
        <main className="flex flex-1 items-center justify-center p-6">
          <div className="club-card flex items-center gap-3 px-7 py-5">
            <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
            <span className="text-sm font-semibold text-[#1E293B]">
              Loading {rawDay} attendance roster...
            </span>
          </div>
        </main>
      </div>
    );
  }

  if (rosterError || !dayInfo) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar showBack />
        <main className="mx-auto max-w-xl flex-1 px-4 py-16">
          <div className="club-card p-8 text-center">
            <p className="text-lg font-bold text-[#991B1B]">{rosterError || 'Day not found.'}</p>
            <Link to="/dashboard" className="btn-primary mt-5">
              Back to Dashboard
            </Link>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col pb-24 md:pb-10">
      <Navbar showBack />

      <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 py-5 sm:px-6 lg:px-8 space-y-5">
        {/* ================= TOP CONTROL BAR ================= */}
        <section className="club-card overflow-hidden">
          <div className={`${theme.headerBg} border-b border-[#E0ECFF] px-5 py-5 sm:px-7`}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${theme.badgeBg}`}
                  >
                    <span className={`h-2 w-2 rounded-full ${theme.dotColor}`} />
                    {dayInfo.batchLabel}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DBEAFE] bg-white px-3 py-1 text-xs font-semibold text-[#475569]">
                    <CalendarClock className="h-3.5 w-3.5 text-[#2563EB]" />
                    {dayInfo.time}
                  </span>
                </div>
                <h1 className="mt-2.5 text-2xl font-extrabold tracking-tight text-[#1E293B] sm:text-3xl">
                  {dayInfo.dayLabel} Attendance
                </h1>
              </div>

              {/* Batch Filter Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                {batchChips.map((chip) => {
                  const active = batchFilter === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setBatchFilter(chip.key)}
                      className={`min-h-[38px] rounded-full border px-3.5 py-1.5 text-xs font-bold transition ${
                        active
                          ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                          : 'border-[#DBEAFE] bg-white text-[#1E40AF] hover:bg-[#EFF6FF]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-4">
            {/* Live Counter Badges */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3.5">
              <div className="rounded-2xl border border-[#DBEAFE] bg-[#EFF6FF] px-3.5 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Total
                </p>
                <p className="mt-0.5 text-xl sm:text-2xl font-extrabold text-[#1E293B]">
                  {stats.total}
                </p>
              </div>

              <div className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#065F46]">
                  Present
                </p>
                <p className="mt-0.5 text-xl sm:text-2xl font-extrabold text-[#065F46]">
                  {stats.present}
                </p>
              </div>

              <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#991B1B]">
                  Absent
                </p>
                <p className="mt-0.5 text-xl sm:text-2xl font-extrabold text-[#991B1B]">
                  {stats.absent}
                </p>
              </div>

              <div className="rounded-2xl border border-[#C7D2FE] bg-[#EEF2FF] px-3.5 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#3730A3]">
                  Unmarked
                </p>
                <p className="mt-0.5 text-xl sm:text-2xl font-extrabold text-[#3730A3]">
                  {stats.unmarked}
                </p>
              </div>
            </div>

            {/* Date, Room Filter, Topic, Search */}
            <div className="grid gap-3 md:grid-cols-12">
              <div className="md:col-span-3">
                <label
                  htmlFor="attendance-date"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
                >
                  Attendance Date
                </label>
                <div className="relative">
                  <Calendar className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2563EB]" />
                  <input
                    id="attendance-date"
                    type="date"
                    min={today}
                    value={date}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      if (nextDate && nextDate < today) {
                        showToast('Previous dates cannot be selected for attendance marking.', 'error');
                        setDate(today);
                        return;
                      }
                      setDate(nextDate || today);
                    }}
                    className="input-light pl-10 font-semibold min-h-[44px]"
                  />
                </div>
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="room-filter"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
                >
                  Room Filter
                </label>
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#2563EB]" />
                  <select
                    id="room-filter"
                    value={roomFilter}
                    onChange={(e) => setRoomFilter(e.target.value)}
                    className="input-light pl-10 font-semibold min-h-[44px]"
                  >
                    {roomOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="session-topic"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
                >
                  Session Topic <span className="font-normal text-[#94A3B8]">(Optional)</span>
                </label>
                <input
                  id="session-topic"
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g., Arrays & Hashing"
                  className="input-light min-h-[44px]"
                />
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="student-search"
                  className="mb-1 block text-xs font-bold uppercase tracking-wide text-[#64748B]"
                >
                  Search Student
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3B82F6]" />
                  <input
                    id="student-search"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Reg No or Name..."
                    className="input-light pl-10 pr-8 min-h-[44px]"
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

            {/* Quick bulk actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E0ECFF] pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={markVisiblePresent}
                  className="btn-mint min-h-[40px] py-2 px-3.5 text-xs"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark All Present
                </button>
                <button
                  type="button"
                  onClick={resetVisible}
                  className="btn-secondary min-h-[40px] py-2 px-3.5 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Marks
                </button>
              </div>
              {loadingAttendance && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Loading {formatDisplayDate(date)}...
                </span>
              )}
            </div>
          </div>
        </section>

        {/* ================= SECTION-WISE ATTENDANCE CARDS ================= */}
        {filteredSections.length === 0 ? (
          <div className="club-card p-10 text-center">
            <p className="text-base font-bold text-[#1E293B]">No matching students found.</p>
            <p className="mt-1 text-sm text-[#64748B]">
              Try clearing your search or resetting the Room / Batch filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setRoomFilter('All Rooms');
                setBatchFilter('all');
              }}
              className="btn-secondary mt-4 min-h-[44px]"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {filteredSections.map((sec) => (
              <section key={sec.section} className="club-card overflow-visible">
                {/* Section Header (No Add Student / Add Member button here) */}
                <div
                  className={`${theme.sectionHeaderBg} border-b border-[#E0ECFF] rounded-t-2xl px-4 py-3.5 sm:px-6 flex flex-wrap items-center justify-between gap-2`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base sm:text-lg font-extrabold text-[#1E293B]">
                      Section {sec.section}
                    </h2>
                    {sec.room && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#BFDBFE] bg-white px-2.5 py-0.5 text-xs font-bold text-[#1D4ED8]">
                        <Building2 className="h-3 w-3" />
                        {sec.room}
                      </span>
                    )}
                    <span className="inline-flex items-center rounded-full border border-[#E0E7FF] bg-[#F1F5F9] px-2.5 py-0.5 text-xs font-bold text-[#475569]">
                      {sec.count} Students
                    </span>
                  </div>

                  <span className="inline-flex items-center rounded-full border border-[#DBEAFE] bg-white px-3 py-0.5 text-xs font-bold text-[#1D4ED8]">
                    {sec.batchName}
                  </span>
                </div>

                {/* Desktop Table (>= md) */}
                <div className="hidden md:block">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#E0ECFF] bg-[#F8FBFF] text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                        <th className="w-16 px-5 py-3 text-center">S.No</th>
                        <th className="w-44 px-4 py-3">Registration Number</th>
                        <th className="px-4 py-3">Student Name</th>
                        <th className="w-64 px-4 py-3 text-center">
                          Attendance (Present / Absent)
                        </th>
                        <th className="w-16 px-4 py-3 text-right">Menu</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFF6FF]">
                      {sec.filteredStudents.map((student) => {
                        const status = statusMap[student._id] || 'Unmarked';
                        const isPresent = status === 'Present';
                        const isAbsent = status === 'Absent';
                        const hasName = Boolean(student.name && student.name.trim());
                        const isMenuOpen = openMenuId === student._id;

                        return (
                          <tr
                            key={student._id}
                            className={`transition-colors ${
                              isPresent
                                ? 'bg-[#ECFDF5]/45'
                                : isAbsent
                                ? 'bg-[#FEF2F2]/50'
                                : 'bg-white hover:bg-[#F4F8FF]'
                            }`}
                          >
                            <td className="px-5 py-3 text-center text-sm font-semibold text-[#64748B]">
                              {serialNumberMap[student._id]}
                            </td>

                            <td className="px-4 py-3">
                              <span className="font-mono text-sm font-bold text-[#1E293B] tracking-wide">
                                {student.regNo}
                              </span>
                            </td>

                            <td className="px-4 py-3">
                              {hasName ? (
                                <span className="text-sm font-medium text-[#1E293B]">
                                  {student.name}
                                </span>
                              ) : (
                                <span className="text-xs italic text-[#94A3B8]">
                                  Name not provided
                                </span>
                              )}
                            </td>

                            <td className="px-4 py-3">
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => toggleStudentStatus(student._id, 'Present')}
                                  aria-pressed={isPresent}
                                  className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold border transition-all duration-150 active:scale-95 ${
                                    isPresent
                                      ? 'border-[#6EE7B7] bg-[#D1FAE5] text-[#065F46] shadow-sm ring-2 ring-[#D1FAE5]'
                                      : 'border-[#E2E8F0] bg-white text-[#64748B] hover:border-[#A7F3D0] hover:bg-[#ECFDF5] hover:text-[#065F46]'
                                  }`}
                                >
                                  <Check className={`h-3.5 w-3.5 ${isPresent ? 'opacity-100' : 'opacity-40'}`} />
                                  Present
                                </button>

                                <button
                                  type="button"
                                  onClick={() => toggleStudentStatus(student._id, 'Absent')}
                                  aria-pressed={isAbsent}
                                  className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold border transition-all duration-150 active:scale-95 ${
                                    isAbsent
                                      ? 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B] shadow-sm ring-2 ring-[#FEE2E2]'
                                      : 'border-[#E2E8F0] bg-white text-[#64748B] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#991B1B]'
                                  }`}
                                >
                                  <X className={`h-3.5 w-3.5 ${isAbsent ? 'opacity-100' : 'opacity-40'}`} />
                                  Absent
                                </button>
                              </div>
                            </td>

                            <td className="px-4 py-3 text-right relative">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setOpenMenuId(isMenuOpen ? null : student._id);
                                }}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[#64748B] transition hover:border-[#DBEAFE] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
                                aria-label={`Actions for ${student.regNo}`}
                              >
                                <MoreVertical className="h-4 w-4" />
                              </button>

                              {isMenuOpen && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute right-4 top-11 z-20 w-44 rounded-xl border border-[#DBEAFE] bg-white p-1.5 shadow-card text-left"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setEditingStudent(student);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-[#1E293B] transition hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
                                  >
                                    <PencilLine className="h-3.5 w-3.5 text-[#2563EB]" />
                                    Edit Student
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setDeletingStudent(student);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-[#991B1B] transition hover:bg-[#FEF2F2]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Remove Student
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Stacked Cards (< md) */}
                <div className="divide-y divide-[#EFF6FF] md:hidden">
                  {sec.filteredStudents.map((student) => {
                    const status = statusMap[student._id] || 'Unmarked';
                    const isPresent = status === 'Present';
                    const isAbsent = status === 'Absent';
                    const hasName = Boolean(student.name && student.name.trim());
                    const isMenuOpen = openMenuId === student._id;

                    return (
                      <div
                        key={student._id}
                        className={`p-3.5 transition-colors ${
                          isPresent
                            ? 'bg-[#ECFDF5]/40'
                            : isAbsent
                            ? 'bg-[#FEF2F2]/40'
                            : 'bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 mb-2.5">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex h-5 min-w-[24px] items-center justify-center rounded-md bg-[#EFF6FF] px-1.5 text-[11px] font-bold text-[#1D4ED8]">
                                #{serialNumberMap[student._id]}
                              </span>
                              <span className="font-mono text-sm font-bold text-[#1E293B]">
                                {student.regNo}
                              </span>
                            </div>
                            <p
                              className={`mt-1 text-sm truncate ${
                                hasName ? 'font-medium text-[#1E293B]' : 'italic text-[#94A3B8]'
                              }`}
                            >
                              {hasName ? student.name : 'Name not provided'}
                            </p>
                          </div>
                        </div>

                        {/* Touch-friendly min-h-[44px] Present / Absent + 3-dot menu */}
                        <div className="flex items-center gap-2 relative">
                          <button
                            type="button"
                            onClick={() => toggleStudentStatus(student._id, 'Present')}
                            aria-pressed={isPresent}
                            className={`flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold border transition active:scale-[0.98] ${
                              isPresent
                                ? 'border-[#6EE7B7] bg-[#D1FAE5] text-[#065F46] ring-2 ring-[#D1FAE5]'
                                : 'border-[#E2E8F0] bg-white text-[#64748B]'
                            }`}
                          >
                            <Check className="h-4 w-4" />
                            Present
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleStudentStatus(student._id, 'Absent')}
                            aria-pressed={isAbsent}
                            className={`flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold border transition active:scale-[0.98] ${
                              isAbsent
                                ? 'border-[#FCA5A5] bg-[#FEE2E2] text-[#991B1B] ring-2 ring-[#FEE2E2]'
                                : 'border-[#E2E8F0] bg-white text-[#64748B]'
                            }`}
                          >
                            <X className="h-4 w-4" />
                            Absent
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuId(isMenuOpen ? null : student._id);
                            }}
                            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#DBEAFE] bg-[#F8FBFF] text-[#475569] transition hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
                            aria-label={`Actions for ${student.regNo}`}
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>

                          {isMenuOpen && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 bottom-12 z-20 w-44 rounded-xl border border-[#DBEAFE] bg-white p-1.5 shadow-card text-left"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setEditingStudent(student);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[#1E293B] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
                              >
                                <PencilLine className="h-3.5 w-3.5 text-[#2563EB]" />
                                Edit Student
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setDeletingStudent(student);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold text-[#991B1B] hover:bg-[#FEF2F2]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Remove Student
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        {/* ================= BOTTOM SUBMIT CARD ================= */}
        <section className="club-card p-5 sm:p-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-base font-extrabold text-[#1E293B]">
              Ready to submit {dayInfo.dayLabel} Attendance?
            </h3>
            <p className="mt-1 text-sm text-[#64748B]">
              Date: <strong className="text-[#1E293B]">{formatDisplayDate(date)}</strong> •{' '}
              <span className="font-bold text-[#065F46]">{stats.present} Present</span> •{' '}
              <span className="font-bold text-[#991B1B]">{stats.absent} Absent</span> •{' '}
              <span className="font-bold text-[#3730A3]">{stats.unmarked} Unmarked</span>
            </p>
          </div>

          <button
            type="button"
            onClick={handleSubmitAttendance}
            disabled={saving || loadingAttendance}
            className="btn-primary min-h-[44px] px-7 py-3 text-sm w-full sm:w-auto"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {saving ? 'Submitting...' : 'Submit Attendance'}
          </button>
        </section>
      </main>

      {/* ================= STICKY MOBILE BOTTOM BAR ================= */}
      <div className="fixed bottom-0 inset-x-0 z-30 border-t border-[#DBEAFE] bg-white/95 backdrop-blur-md px-3.5 py-2.5 shadow-card md:hidden">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold">
            <span className="rounded-lg bg-[#D1FAE5] px-2 py-1 text-[#065F46]">
              {stats.present}P
            </span>
            <span className="rounded-lg bg-[#FEE2E2] px-2 py-1 text-[#991B1B]">
              {stats.absent}A
            </span>
            <span className="rounded-lg bg-[#E0E7FF] px-2 py-1 text-[#3730A3]">
              {stats.unmarked}U
            </span>
          </div>

          <button
            type="button"
            onClick={handleSubmitAttendance}
            disabled={saving || loadingAttendance}
            className="btn-primary min-h-[44px] px-4 text-xs flex-1 max-w-[210px]"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {saving ? 'Submitting...' : 'Submit Attendance'}
          </button>
        </div>
      </div>

      {/* ================= EDIT & DELETE MODALS ================= */}
      <StudentFormModal
        isOpen={Boolean(editingStudent)}
        onClose={() => setEditingStudent(null)}
        mode="edit"
        initialStudent={editingStudent}
        onSubmit={handleEditStudent}
        submitting={studentSubmitting}
      />

      <ConfirmDeleteModal
        isOpen={Boolean(deletingStudent)}
        onClose={() => setDeletingStudent(null)}
        student={deletingStudent}
        onConfirm={handleConfirmDelete}
        deleting={deletingBusy}
      />

      {/* Centered Success Popup */}
      <Modal
        isOpen={Boolean(successSummary)}
        onClose={() => setSuccessSummary(null)}
        title="Attendance Submitted Successfully!"
        maxWidth="max-w-md"
      >
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#D1FAE5] text-[#065F46]">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <p className="text-sm text-[#64748B]">
            {successSummary?.dayLabel} attendance for{' '}
            <strong className="text-[#1E293B]">
              {formatDisplayDate(successSummary?.date)}
            </strong>{' '}
            has been saved to MongoDB Atlas.
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3">
              <p className="text-[11px] font-bold uppercase text-[#065F46]">Present</p>
              <p className="mt-0.5 text-2xl font-extrabold text-[#065F46]">
                {successSummary?.present ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3">
              <p className="text-[11px] font-bold uppercase text-[#991B1B]">Absent</p>
              <p className="mt-0.5 text-2xl font-extrabold text-[#991B1B]">
                {successSummary?.absent ?? 0}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="btn-primary mt-6 w-full min-h-[44px]"
          >
            Return to Main Dashboard
          </button>
        </div>
      </Modal>
    </div>
  );
}
