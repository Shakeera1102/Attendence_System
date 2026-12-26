import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Calendar,
  CalendarClock,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Loader2,
  Lock,
  LockOpen,
  MoreVertical,
  PencilLine,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Trash2,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import Modal from '../components/Modal';
import BulkConfirmModal from '../components/BulkConfirmModal';
import SectionConfirmModal from '../components/SectionConfirmModal';
import SubmitAttendanceModal from '../components/SubmitAttendanceModal';
import StudentFormModal from '../components/StudentFormModal';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  DAY_THEMES,
  formatDDMMYYYY,
  getDateWeekdayInfo,
  getDayAccessWarningMessage,
  getISTWeekdayInfo,
  getMostRecentDateForDay,
} from '../utils/dateUtils';
import {
  clearLocalDraft,
  entriesToStatusMap,
  loadLocalDraft,
  mergeDraftEntries,
  saveLocalDraft,
} from '../utils/attendanceDraftStore';

const VALID_DAY_KEYS = ['monday', 'thursday', 'saturday'];

function sortStudentsByRegNo(list = []) {
  return [...list].sort((a, b) =>
    String(a.regNo || '').localeCompare(String(b.regNo || ''), undefined, {
      numeric: true,
      sensitivity: 'base',
    })
  );
}

export default function DayAttendancePage() {
  const { day: rawDay } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const dayKey = String(rawDay || '').trim().toLowerCase();
  const theme = DAY_THEMES[dayKey] || DAY_THEMES.monday;
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const canEditSubmitted = Boolean(
    user && ['coordinator', 'admin'].includes(String(user.role || '').toLowerCase())
  );

  // Strict weekday check based on selected Attendance Date (?date=YYYY-MM-DD)
  const [istInfo, setIstInfo] = useState(() => getISTWeekdayInfo());
  const rawQueryDate = String(searchParams.get('date') || '').trim();
  const parsedQueryDate = getDateWeekdayInfo(rawQueryDate);
  const sessionDate = parsedQueryDate ? parsedQueryDate.date : istInfo.date;
  const selectedDateInfo = parsedQueryDate || istInfo;
  const isWrongDay =
    VALID_DAY_KEYS.includes(dayKey) && selectedDateInfo.dayKey !== dayKey;

  // Roster & session state
  const [dayInfo, setDayInfo] = useState(null);
  const [sections, setSections] = useState([]);
  const [loadingRoster, setLoadingRoster] = useState(true);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [rosterError, setRosterError] = useState('');

  // Attendance draft & confirmation state
  const [topic, setTopic] = useState('');
  const [entriesMap, setEntriesMap] = useState({});
  const [sectionConfirmations, setSectionConfirmations] = useState([]);
  const [sessionStatus, setSessionStatus] = useState('draft'); // 'draft' | 'submitted'
  const [submittedAt, setSubmittedAt] = useState(null);
  const [lastEditedAt, setLastEditedAt] = useState(null);
  const [lastEditedByName, setLastEditedByName] = useState('');
  const [editCount, setEditCount] = useState(0);
  const [isEditingSubmitted, setIsEditingSubmitted] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editSnapshot, setEditSnapshot] = useState(null);
  const [syncState, setSyncState] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'offline' | 'error'
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Filters (Section filter is now primary!)
  const [sectionFilter, setSectionFilter] = useState('all');
  const [batchFilter, setBatchFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Menus & Modals
  const [openMenuId, setOpenMenuId] = useState(null);
  const [addStudentSection, setAddStudentSection] = useState(null); // section metadata object
  const [editingStudent, setEditingStudent] = useState(null);
  const [studentSubmitting, setStudentSubmitting] = useState(false);
  const [deletingStudent, setDeletingStudent] = useState(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const [pendingBulkAction, setPendingBulkAction] = useState(null);
  const [sectionModalAction, setSectionModalAction] = useState(null);
  const [sectionBusy, setSectionBusy] = useState(false);
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [savingFinal, setSavingFinal] = useState(false);
  const [successSummary, setSuccessSummary] = useState(null);

  const [unmarkedListOpen, setUnmarkedListOpen] = useState(false);
  const [highlightedStudentId, setHighlightedStudentId] = useState(null);
  const [pendingJumpStudentId, setPendingJumpStudentId] = useState(null);
  const [submitError, setSubmitError] = useState('');

  // Refs for race-free persistence & scrolling
  const entriesRef = useRef({});
  const topicRef = useRef('');
  const syncTimerRef = useRef(null);
  const syncInFlightRef = useRef(false);
  const submitInFlightRef = useRef(false);
  const lastClientTsRef = useRef(0);
  const cardRefs = useRef({});
  const scrollContainerRef = useRef(null);
  const validationBannerRef = useRef(null);
  const highlightTimerRef = useRef(null);
  const sessionStatusRef = useRef('draft');
  const isEditingSubmittedRef = useRef(false);
  const lockedSectionsRef = useRef(new Set());
  const attendanceReqIdRef = useRef(0);

  const statusMap = useMemo(() => entriesToStatusMap(entriesMap), [entriesMap]);

  const confirmedSectionMap = useMemo(() => {
    const map = {};
    for (const sc of sectionConfirmations) {
      if (sc && sc.section) map[sc.section] = sc;
    }
    return map;
  }, [sectionConfirmations]);

  const lockedSectionsSet = useMemo(() => {
    const set = new Set();
    for (const sc of sectionConfirmations) {
      if (sc && sc.section && sc.status === 'confirmed') set.add(sc.section);
    }
    return set;
  }, [sectionConfirmations]);

  useEffect(() => {
    entriesRef.current = entriesMap;
  }, [entriesMap]);

  useEffect(() => {
    topicRef.current = topic;
  }, [topic]);

  useEffect(() => {
    sessionStatusRef.current = sessionStatus;
  }, [sessionStatus]);

  useEffect(() => {
    isEditingSubmittedRef.current = isEditingSubmitted;
  }, [isEditingSubmitted]);

  useEffect(() => {
    lockedSectionsRef.current = lockedSectionsSet;
  }, [lockedSectionsSet]);

  const nextClientTimestamp = () => {
    const now = Date.now();
    const next = now > lastClientTsRef.current ? now : lastClientTsRef.current + 1;
    lastClientTsRef.current = next;
    return next;
  };

  const countUnsynced = (mapObj) => {
    let count = 0;
    for (const entry of Object.values(mapObj || {})) {
      if (entry && entry.synced === false) count += 1;
    }
    return count;
  };

  // Close 3-dot dropdown when clicking outside
  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [openMenuId]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    };
  }, []);

  // Persist local draft immediately (synchronously) to protect against refresh/reload
  const persistLocalSnapshot = useCallback(
    (nextEntries, nextTopic = topicRef.current) => {
      if (sessionStatusRef.current === 'submitted' || isEditingSubmittedRef.current) return;
      saveLocalDraft(dayKey, sessionDate, {
        topic: nextTopic,
        entries: nextEntries,
        updatedAt: Date.now(),
      });
      setPendingSyncCount(countUnsynced(nextEntries));
    },
    [dayKey, sessionDate]
  );

  // Flush unsynced draft updates to backend idempotently
  const flushDraftSync = useCallback(
    async ({ silent = false, forceTopic = false } = {}) => {
      if (!VALID_DAY_KEYS.includes(dayKey) || isWrongDay) return true;
      if (sessionStatusRef.current === 'submitted' || isEditingSubmittedRef.current) return true;
      if (syncInFlightRef.current) return false;

      const currentEntries = entriesRef.current;
      const locked = lockedSectionsRef.current;
      const pendingUpdates = Object.values(currentEntries).filter(
        (entry) => entry && entry.synced === false && !locked.has(entry.section)
      );

      if (pendingUpdates.length === 0 && !forceTopic) {
        setPendingSyncCount(0);
        return true;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsOnline(false);
        setSyncState('offline');
        setPendingSyncCount(pendingUpdates.length);
        return false;
      }

      syncInFlightRef.current = true;
      setSyncState('saving');

      try {
        const res = await api.post(`/attendance/${dayKey}/draft`, {
          date: sessionDate,
          day: dayInfo?.dayLabel,
          topic: topicRef.current.trim(),
          updates: pendingUpdates.map((u) => ({
            studentId: u.studentId,
            regNo: u.regNo,
            name: u.name,
            section: u.section,
            batchId: u.batchId,
            batchName: u.batchName,
            room: u.room,
            status: u.status,
            clientUpdatedAt: u.clientUpdatedAt,
          })),
        });

        const sentTimestamps = new Map(
          pendingUpdates.map((u) => [u.studentId, u.clientUpdatedAt])
        );

        // Mark only entries that were NOT modified again while the request was in flight
        setEntriesMap((prev) => {
          const next = { ...prev };
          for (const [sid, sentTs] of sentTimestamps.entries()) {
            const curr = next[sid];
            if (curr && curr.clientUpdatedAt === sentTs) {
              next[sid] = { ...curr, synced: true };
            }
          }
          // Also adopt any newer server confirmation metadata without clobbering newer local edits
          if (Array.isArray(res.data?.records)) {
            for (const rec of res.data.records) {
              const sid = String(rec.studentId);
              const serverTs = Number(rec.clientUpdatedAt || 0);
              const curr = next[sid];
              if (!curr || (curr.synced && serverTs > Number(curr.clientUpdatedAt || 0))) {
                next[sid] = {
                  studentId: sid,
                  regNo: rec.regNo,
                  name: rec.name || '',
                  section: rec.section,
                  batchId: rec.batchId,
                  batchName: rec.batchName || '',
                  room: rec.room || '',
                  status: rec.status || 'Unmarked',
                  clientUpdatedAt: serverTs,
                  synced: true,
                };
              }
            }
          }
          persistLocalSnapshot(next, topicRef.current);
          return next;
        });

        if (Array.isArray(res.data?.sectionConfirmations)) {
          setSectionConfirmations(res.data.sectionConfirmations);
        }

        const remaining = Object.values(entriesRef.current).filter(
          (e) => e && e.synced === false && !sentTimestamps.has(e.studentId)
        ).length;

        setSyncState(remaining > 0 ? 'saving' : 'saved');
        return true;
      } catch (err) {
        const status = err.response?.status;
        if (!err.response) {
          setIsOnline(false);
          setSyncState('offline');
        } else if (status === 403 || status === 409) {
          setSyncState('error');
          if (!silent) {
            showToast(err.response?.data?.message || 'Unable to sync attendance draft.', 'error');
          }
          if (err.response?.data?.code === 'SESSION_ALREADY_SUBMITTED') {
            setSessionStatus('submitted');
            clearLocalDraft(dayKey, sessionDate);
          }
        } else {
          setSyncState('error');
        }
        return false;
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [dayKey, sessionDate, dayInfo?.dayLabel, isWrongDay, persistLocalSnapshot, showToast]
  );

  const scheduleDraftSync = useCallback(
    (delayMs = 250, options = {}) => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
      syncTimerRef.current = setTimeout(() => {
        flushDraftSync({ silent: true, ...options });
      }, delayMs);
    },
    [flushDraftSync]
  );

  // Network reconnection & periodic retry for unsynced drafts
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      flushDraftSync({ silent: true });
    };
    const handleOffline = () => {
      setIsOnline(false);
      if (countUnsynced(entriesRef.current) > 0) {
        setSyncState('offline');
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const retryInterval = setInterval(() => {
      if (
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        sessionStatusRef.current !== 'submitted' &&
        countUnsynced(entriesRef.current) > 0
      ) {
        flushDraftSync({ silent: true });
      }
    }, 10000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(retryInterval);
    };
  }, [flushDraftSync]);

  // Warn browser before closing tab if there are unsynced draft changes or unsaved submitted edits
  useEffect(() => {
    const onBeforeUnload = (e) => {
      const unsyncedDraft =
        sessionStatusRef.current === 'draft' && countUnsynced(entriesRef.current) > 0;
      const unsavedEdit = isEditingSubmittedRef.current && hasEditChangesRef.current;
      if (unsyncedDraft || unsavedEdit) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  // Load day roster
  const loadRoster = useCallback(async () => {
    if (!VALID_DAY_KEYS.includes(dayKey)) {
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
      setSections(
        (res.data.sections || []).map((sec) => ({
          ...sec,
          students: sortStudentsByRegNo(sec.students || []),
        }))
      );
      if (res.data.todayIST) {
        setIstInfo(res.data.todayIST);
      }
      setSectionFilter('all');
      setBatchFilter('all');
    } catch (err) {
      setRosterError(err.response?.data?.message || 'Failed to load day roster.');
    } finally {
      setLoadingRoster(false);
    }
  }, [dayKey]);

  // Hydrate draft synchronously from localStorage, then merge with server state safely
  const loadAttendanceForDate = useCallback(
    async (targetDate) => {
      if (!VALID_DAY_KEYS.includes(dayKey)) return;

      // Cancel any pending debounced draft sync from the previous date
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }

      const reqId = ++attendanceReqIdRef.current;

      // Step 1: instant local recovery for THIS exact (dayKey, targetDate) only;
      // reset state immediately when no local draft exists so previous date's marks never leak.
      const localDraft = loadLocalDraft(dayKey, targetDate);
      if (localDraft) {
        setEntriesMap(localDraft.entries);
        entriesRef.current = localDraft.entries;
        setTopic(localDraft.topic || '');
        topicRef.current = localDraft.topic || '';
        const unsynced = countUnsynced(localDraft.entries);
        setPendingSyncCount(unsynced);
        setSyncState(unsynced > 0 ? (navigator.onLine ? 'saving' : 'offline') : 'idle');
      } else {
        setEntriesMap({});
        entriesRef.current = {};
        setTopic('');
        topicRef.current = '';
        setPendingSyncCount(0);
        setSyncState('idle');
      }
      setSectionConfirmations([]);
      setSessionStatus('draft');
      sessionStatusRef.current = 'draft';
      setIsEditingSubmitted(false);
      isEditingSubmittedRef.current = false;
      setEditSnapshot(null);
      setSubmittedAt(null);
      setLastEditedAt(null);
      setLastEditedByName('');
      setEditCount(0);
      setSubmitError('');

      setLoadingAttendance(true);
      try {
        const res = await api.get(`/attendance/${dayKey}`, {
          params: { date: targetDate },
        });
        // Ignore stale responses if the user switched dates/days while this request was in flight
        if (attendanceReqIdRef.current !== reqId) return;

        const data = res.data;
        if (data.todayIST) {
          setIstInfo(data.todayIST);
        }

        const serverStatus = data.exists ? data.status || 'submitted' : 'draft';
        const serverConfirmations = Array.isArray(data.sectionConfirmations)
          ? data.sectionConfirmations
          : [];
        const lockedSet = new Set(
          serverConfirmations
            .filter((sc) => sc && sc.status === 'confirmed')
            .map((sc) => sc.section)
        );

        setSectionConfirmations(serverConfirmations);
        setSessionStatus(serverStatus);
        sessionStatusRef.current = serverStatus;
        setSubmittedAt(data.submittedAt || null);
        setLastEditedAt(data.lastEditedAt || null);
        setLastEditedByName(data.lastEditedByName || '');
        setEditCount(Number(data.editCount || 0));

        if (serverStatus === 'submitted') {
          const submittedEntries = {};
          for (const rec of data.records || []) {
            if (!rec.studentId) continue;
            submittedEntries[String(rec.studentId)] = {
              ...rec,
              studentId: String(rec.studentId),
              synced: true,
            };
          }
          setEntriesMap(submittedEntries);
          entriesRef.current = submittedEntries;
          setTopic(data.topic || '');
          topicRef.current = data.topic || '';
          setPendingSyncCount(0);
          setSyncState('saved');
          clearLocalDraft(dayKey, targetDate);
        } else {
          const { merged, pendingToSync } = mergeDraftEntries(
            data.records || [],
            localDraft?.entries || {},
            lockedSet
          );
          setEntriesMap(merged);
          entriesRef.current = merged;

          // Keep whichever topic is populated
          const nextTopic = localDraft?.topic && !data.topic
            ? localDraft.topic
            : data.topic || localDraft?.topic || '';
          setTopic(nextTopic);
          topicRef.current = nextTopic;

          saveLocalDraft(dayKey, targetDate, {
            topic: nextTopic,
            entries: merged,
            updatedAt: Date.now(),
          });
          setPendingSyncCount(pendingToSync.length);

          if (pendingToSync.length > 0) {
            setSyncState(navigator.onLine ? 'saving' : 'offline');
            scheduleDraftSync(150);
          } else {
            setSyncState(data.exists ? 'saved' : 'idle');
          }
        }
        setSubmitError('');
      } catch (err) {
        if (attendanceReqIdRef.current !== reqId) return;
        if (!err.response) {
          setIsOnline(false);
          setSyncState('offline');
        } else {
          showToast(err.response?.data?.message || 'Failed to load saved attendance.', 'error');
        }
      } finally {
        if (attendanceReqIdRef.current === reqId) {
          setLoadingAttendance(false);
        }
      }
    },
    [dayKey, scheduleDraftSync, showToast]
  );

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  useEffect(() => {
    if (!isWrongDay) {
      loadAttendanceForDate(sessionDate);
    }
  }, [sessionDate, isWrongDay, loadAttendanceForDate]);

  // Batch filter chips
  const batchChips = useMemo(() => {
    const ids = dayInfo?.batchIds || [];
    return [
      { key: 'all', label: 'All Batches' },
      ...ids.map((id) => ({ key: String(id), label: `Batch ${id}` })),
    ];
  }, [dayInfo]);

  // Global flat student list & serial numbers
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

  // Per-section stats & confirmation status
  const sectionStatsMap = useMemo(() => {
    const map = {};
    for (const sec of sections) {
      let present = 0;
      let absent = 0;
      let unmarked = 0;
      for (const st of sec.students) {
        const status = statusMap[st._id] || 'Unmarked';
        if (status === 'Present') present += 1;
        else if (status === 'Absent') absent += 1;
        else unmarked += 1;
      }
      const confirmInfo = confirmedSectionMap[sec.section];
      const serverConfirmed = confirmInfo?.status === 'confirmed';
      const needsReconfirm =
        sessionStatus !== 'submitted' && serverConfirmed && unmarked > 0;
      const isConfirmed =
        sessionStatus === 'submitted' || (serverConfirmed && unmarked === 0);
      map[sec.section] = {
        total: sec.students.length,
        present,
        absent,
        unmarked,
        isConfirmed,
        serverConfirmed,
        needsReconfirm,
        confirmInfo,
      };
    }
    return map;
  }, [sections, statusMap, confirmedSectionMap, sessionStatus]);

  // Session-wide totals & section completion counts
  const sessionTotals = useMemo(() => {
    let present = 0;
    let absent = 0;
    const unmarked = [];
    for (const st of allStudents) {
      const s = statusMap[st._id] || 'Unmarked';
      if (s === 'Present') present += 1;
      else if (s === 'Absent') absent += 1;
      else unmarked.push(st);
    }

    const nonEmptySections = sections.filter((sec) => sec.students.length > 0);
    const completedSections = nonEmptySections.filter(
      (sec) => sectionStatsMap[sec.section]?.isConfirmed
    );
    const pendingSections = nonEmptySections.filter(
      (sec) => !sectionStatsMap[sec.section]?.isConfirmed
    );

    return {
      total: allStudents.length,
      present,
      absent,
      unmarkedCount: unmarked.length,
      unmarkedStudents: unmarked,
      totalSections: nonEmptySections.length,
      completedSectionsCount: completedSections.length,
      pendingSectionsCount: pendingSections.length,
      pendingSections,
    };
  }, [allStudents, sections, statusMap, sectionStatsMap]);

  // Section-filtered sections (primary filter!)
  const visibleSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sections
      .filter((sec) => batchFilter === 'all' || String(sec.batchId) === batchFilter)
      .filter((sec) => sectionFilter === 'all' || sec.section === sectionFilter)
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
        return { ...sec, filteredStudents: filtered };
      })
      .filter((sec) => (q ? sec.filteredStudents.length > 0 : true));
  }, [sections, batchFilter, sectionFilter, searchQuery]);

  // Summary card metrics reflect selected scope (All Sections vs individual section)
  const displayStats = useMemo(() => {
    if (sectionFilter !== 'all' && sectionStatsMap[sectionFilter]) {
      const s = sectionStatsMap[sectionFilter];
      return {
        scopeLabel: `Section ${sectionFilter}`,
        total: s.total,
        present: s.present,
        absent: s.absent,
        unmarked: s.unmarked,
      };
    }
    return {
      scopeLabel: 'All Sections',
      total: sessionTotals.total,
      present: sessionTotals.present,
      absent: sessionTotals.absent,
      unmarked: sessionTotals.unmarkedCount,
    };
  }, [sectionFilter, sectionStatsMap, sessionTotals]);

  // Available section pills (respects batch chip)
  const sectionPills = useMemo(() => {
    return sections.filter(
      (sec) => batchFilter === 'all' || String(sec.batchId) === batchFilter
    );
  }, [sections, batchFilter]);

  const isSessionSubmitted = sessionStatus === 'submitted';
  const changedCount = useMemo(() => {
    if (!isEditingSubmitted || !editSnapshot) return 0;
    let count = 0;
    for (const st of allStudents) {
      const prev = editSnapshot.entriesMap[st._id]?.status || 'Unmarked';
      const curr = entriesMap[st._id]?.status || 'Unmarked';
      if (prev !== curr) count += 1;
    }
    return count;
  }, [isEditingSubmitted, editSnapshot, allStudents, entriesMap]);

  const hasEditChanges = useMemo(() => {
    if (!isEditingSubmitted || !editSnapshot) return false;
    return changedCount > 0 || topic.trim() !== (editSnapshot.topic || '').trim();
  }, [isEditingSubmitted, editSnapshot, changedCount, topic]);

  const hasEditChangesRef = useRef(false);
  useEffect(() => {
    hasEditChangesRef.current = hasEditChanges;
  }, [hasEditChanges]);

  const canFinalSubmit =
    !isSessionSubmitted &&
    sessionTotals.total > 0 &&
    sessionTotals.unmarkedCount === 0 &&
    sessionTotals.pendingSectionsCount === 0;

  // Scroll & highlight target student card inside independent scroll container
  useEffect(() => {
    if (!pendingJumpStudentId) return;
    const studentId = pendingJumpStudentId;

    const frame = requestAnimationFrame(() => {
      const targetEl = cardRefs.current[studentId];
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const focusBtn = targetEl.querySelector('button[data-present-btn="true"]');
        if (focusBtn && typeof focusBtn.focus === 'function') {
          focusBtn.focus({ preventScroll: true });
        }
      }
      setHighlightedStudentId(studentId);
      setPendingJumpStudentId(null);

      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = setTimeout(() => {
        setHighlightedStudentId((curr) => (curr === studentId ? null : curr));
      }, 2800);
    });

    return () => cancelAnimationFrame(frame);
  }, [pendingJumpStudentId, sectionFilter, batchFilter, searchQuery, visibleSections]);

  const jumpToStudent = (student) => {
    if (!student) return;
    if (sectionFilter !== 'all' && student.section !== sectionFilter) {
      setSectionFilter(student.section);
    }
    if (batchFilter !== 'all' && String(student.batchId) !== batchFilter) {
      setBatchFilter('all');
    }
    if (searchQuery.trim()) {
      setSearchQuery('');
    }
    setPendingJumpStudentId(student._id);
  };

  // Mark individual student immediately + persist local draft + schedule backend draft save
  const setStudentStatus = (student, nextStatus) => {
    if (isSessionSubmitted && !isEditingSubmitted) {
      showToast('Attendance has already been submitted and is locked. Click "Edit Attendance" to modify.', 'info');
      return;
    }
    if (!isEditingSubmitted && lockedSectionsSet.has(student.section)) {
      showToast(
        `Section ${student.section} is confirmed. Click "Edit / Reopen Section" to make changes.`,
        'info'
      );
      return;
    }

    setSubmitError('');
    const current = statusMap[student._id] || 'Unmarked';
    const resolvedStatus = current === nextStatus ? 'Unmarked' : nextStatus;
    const ts = nextClientTimestamp();

    setEntriesMap((prev) => {
      const next = {
        ...prev,
        [student._id]: {
          studentId: student._id,
          regNo: student.regNo,
          name: student.name || '',
          section: student.section,
          batchId: student.batchId,
          batchName: student.batchName,
          room: student.room || '',
          status: resolvedStatus,
          clientUpdatedAt: ts,
          synced: isEditingSubmitted ? true : false,
        },
      };
      entriesRef.current = next;
      if (!isEditingSubmitted) {
        persistLocalSnapshot(next, topicRef.current);
      }
      return next;
    });

    if (!isEditingSubmitted) {
      setSyncState(navigator.onLine ? 'saving' : 'offline');
      scheduleDraftSync(250);
    }
  };

  // Bulk status apply (skips locked/confirmed sections unless editing a submitted session)
  const applyBulkStatus = (students, targetStatus, scopeLabel) => {
    if (isSessionSubmitted && !isEditingSubmitted) return;
    const unlocked = isEditingSubmitted
      ? students || []
      : (students || []).filter((st) => !lockedSectionsSet.has(st.section));
    if (unlocked.length === 0) {
      showToast('All students in this scope belong to confirmed sections.', 'info');
      return;
    }

    setSubmitError('');
    const tsBase = nextClientTimestamp();
    setEntriesMap((prev) => {
      const next = { ...prev };
      unlocked.forEach((st, idx) => {
        next[st._id] = {
          studentId: st._id,
          regNo: st.regNo,
          name: st.name || '',
          section: st.section,
          batchId: st.batchId,
          batchName: st.batchName,
          room: st.room || '',
          status: targetStatus,
          clientUpdatedAt: tsBase + idx,
          synced: isEditingSubmitted ? true : false,
        };
      });
      lastClientTsRef.current = tsBase + unlocked.length;
      entriesRef.current = next;
      if (!isEditingSubmitted) {
        persistLocalSnapshot(next, topicRef.current);
      }
      return next;
    });

    if (!isEditingSubmitted) {
      setSyncState(navigator.onLine ? 'saving' : 'offline');
      scheduleDraftSync(200);
    }

    const skippedCount = (students || []).length - unlocked.length;
    const suffix = skippedCount > 0 ? ` (${skippedCount} in confirmed sections skipped)` : '';
    if (targetStatus === 'Unmarked') {
      showToast(`Cleared marks for ${unlocked.length} students in ${scopeLabel}${suffix}.`, 'info');
    } else {
      showToast(
        `Marked ${unlocked.length} students as ${targetStatus} in ${scopeLabel}${suffix}.`,
        'info'
      );
    }
  };

  const requestBulkAction = ({ students, targetStatus, scopeLabel, isGlobal = false }) => {
    if (isSessionSubmitted && !isEditingSubmitted) return;
    const unlocked = isEditingSubmitted
      ? students || []
      : (students || []).filter((st) => !lockedSectionsSet.has(st.section));
    if (unlocked.length === 0) {
      showToast('All targeted sections are already confirmed. Reopen a section to edit.', 'info');
      return;
    }

    let presentCount = 0;
    let absentCount = 0;
    let unmarkedCount = 0;

    for (const st of unlocked) {
      const s = statusMap[st._id] || 'Unmarked';
      if (s === 'Present') presentCount += 1;
      else if (s === 'Absent') absentCount += 1;
      else unmarkedCount += 1;
    }

    const overwriteCount =
      targetStatus === 'Unmarked'
        ? presentCount + absentCount
        : targetStatus === 'Present'
        ? absentCount
        : presentCount;

    if (overwriteCount > 0) {
      setPendingBulkAction({
        students: unlocked,
        targetStatus,
        scopeLabel,
        isGlobal,
        totalCount: unlocked.length,
        overwriteCount,
        presentCount,
        absentCount,
        unmarkedCount,
      });
      return;
    }

    applyBulkStatus(unlocked, targetStatus, scopeLabel);
  };

  const handleConfirmBulkAction = () => {
    if (!pendingBulkAction) return;
    const { students, targetStatus, scopeLabel } = pendingBulkAction;
    setPendingBulkAction(null);
    applyBulkStatus(students, targetStatus, scopeLabel);
  };

  // Stage 2: Open Confirm Section modal (after validating completeness)
  const handleRequestSectionConfirm = (sec) => {
    const s = sectionStatsMap[sec.section];
    if (!s || sec.students.length === 0) {
      showToast(`Section ${sec.section} has no students to confirm.`, 'error');
      return;
    }
    if (s.unmarked > 0) {
      const msg = `Attendance incomplete. Please mark all students Present or Absent before confirming this section. (${s.unmarked} unmarked)`;
      showToast(msg, 'error', 4500);
      const firstUnmarked = sec.students.find((st) => !statusMap[st._id]);
      if (firstUnmarked) {
        jumpToStudent(firstUnmarked);
      }
      return;
    }
    setSectionModalAction({
      mode: 'confirm',
      section: sec.section,
      batchName: sec.batchName,
      room: sec.room,
      students: sec.students,
      total: s.total,
      present: s.present,
      absent: s.absent,
    });
  };

  const handleRequestSectionReopen = (sec) => {
    const s = sectionStatsMap[sec.section];
    setSectionModalAction({
      mode: 'reopen',
      section: sec.section,
      batchName: sec.batchName,
      room: sec.room,
      students: sec.students,
      total: s?.total ?? sec.students.length,
      present: s?.present ?? 0,
      absent: s?.absent ?? 0,
    });
  };

  const handleExecuteSectionAction = async (reason) => {
    if (!sectionModalAction || sectionBusy) return;
    setSectionBusy(true);
    try {
      const { mode, section, students } = sectionModalAction;
      if (mode === 'confirm') {
        const sectionRecords = students.map((st) => {
          const entry = entriesRef.current[st._id];
          return {
            studentId: st._id,
            regNo: st.regNo,
            name: st.name || '',
            section: st.section,
            batchId: st.batchId,
            batchName: st.batchName,
            room: st.room || '',
            status: entry?.status || 'Unmarked',
            clientUpdatedAt: entry?.clientUpdatedAt || Date.now(),
          };
        });

        const res = await api.post(
          `/attendance/${dayKey}/sections/${encodeURIComponent(section)}/confirm`,
          {
            date: sessionDate,
            day: dayInfo?.dayLabel,
            topic: topicRef.current.trim(),
            records: sectionRecords,
          }
        );

        if (Array.isArray(res.data.sectionConfirmations)) {
          setSectionConfirmations(res.data.sectionConfirmations);
        }

        // Mark this section's entries as synced in local state & storage
        setEntriesMap((prev) => {
          const next = { ...prev };
          for (const st of students) {
            if (next[st._id]) {
              next[st._id] = { ...next[st._id], synced: true };
            }
          }
          entriesRef.current = next;
          persistLocalSnapshot(next, topicRef.current);
          return next;
        });

        setSyncState('saved');
        setSectionModalAction(null);
        showToast(res.data.message || `Section ${section} confirmed.`, 'success');
      } else {
        const res = await api.post(
          `/attendance/${dayKey}/sections/${encodeURIComponent(section)}/reopen`,
          {
            date: sessionDate,
            reason: reason || '',
          }
        );
        if (Array.isArray(res.data.sectionConfirmations)) {
          setSectionConfirmations(res.data.sectionConfirmations);
        }
        setSectionModalAction(null);
        showToast(res.data.message || `Section ${section} reopened for editing.`, 'info');
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Section action failed. Please try again.';
      showToast(msg, 'error', 4500);
      if (err.response?.data?.code === 'SECTION_INCOMPLETE') {
        setSectionModalAction(null);
      }
    } finally {
      setSectionBusy(false);
    }
  };

  // Stage 3: Final Submit Attendance (after confirmation popup)
  const handleFinalSubmit = async () => {
    if (submitInFlightRef.current || savingFinal || isSessionSubmitted) return;

    if (sessionTotals.unmarkedCount > 0) {
      const msg = `Attendance incomplete: ${sessionTotals.unmarkedCount} students are not marked.`;
      setSubmitError(msg);
      showToast(msg, 'error');
      setSubmitConfirmOpen(false);
      return;
    }

    if (sessionTotals.pendingSectionsCount > 0) {
      const names = sessionTotals.pendingSections.map((s) => s.section).join(', ');
      const msg = `Please confirm all sections before final submission. Pending: ${names}`;
      setSubmitError(msg);
      showToast(msg, 'error');
      setSubmitConfirmOpen(false);
      return;
    }

    submitInFlightRef.current = true;
    setSavingFinal(true);
    setSubmitError('');

    try {
      // Flush any last-second unsynced draft edits before finalizing
      await flushDraftSync({ silent: true });

      const seenIds = new Set();
      const records = [];
      for (const st of allStudents) {
        if (seenIds.has(st._id)) continue;
        seenIds.add(st._id);
        const entry = entriesRef.current[st._id];
        records.push({
          studentId: st._id,
          regNo: st.regNo,
          name: st.name || '',
          section: st.section,
          batchId: st.batchId,
          batchName: st.batchName,
          room: st.room || '',
          status: entry?.status || statusMap[st._id],
          clientUpdatedAt: entry?.clientUpdatedAt || Date.now(),
        });
      }

      const res = await api.post(`/attendance/${dayKey}`, {
        date: sessionDate,
        day: dayInfo?.dayLabel,
        topic: topicRef.current.trim(),
        records,
      });

      const summary = res.data.summary || {
        total: records.length,
        present: sessionTotals.present,
        absent: sessionTotals.absent,
      };

      setSessionStatus('submitted');
      sessionStatusRef.current = 'submitted';
      setSubmittedAt(res.data.attendance?.submittedAt || new Date().toISOString());
      setSyncState('saved');
      setPendingSyncCount(0);
      clearLocalDraft(dayKey, sessionDate);
      setSubmitConfirmOpen(false);

      setSuccessSummary({
        dayLabel: dayInfo?.dayLabel || dayKey,
        date: sessionDate,
        present: summary.present,
        absent: summary.absent,
      });
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to submit attendance.';
      setSubmitError(msg);
      showToast(msg, 'error', 5000);
      setSubmitConfirmOpen(false);
      if (err.response?.data?.code === 'ALREADY_SUBMITTED') {
        setSessionStatus('submitted');
        clearLocalDraft(dayKey, sessionDate);
      }
    } finally {
      submitInFlightRef.current = false;
      setSavingFinal(false);
    }
  };

  // Post-Submission Edit Workflow: unlock temporarily, edit in memory, save via PUT, re-lock
  const handleStartEditSubmitted = () => {
    if (!isSessionSubmitted || !canEditSubmitted) return;
    const clonedEntries = {};
    for (const [sid, entry] of Object.entries(entriesRef.current || {})) {
      if (entry) clonedEntries[sid] = { ...entry };
    }
    setEditSnapshot({
      entriesMap: clonedEntries,
      topic: topicRef.current || '',
    });
    setSubmitError('');
    setIsEditingSubmitted(true);
    isEditingSubmittedRef.current = true;
    showToast('Edit mode enabled. Make your changes and click Save Changes to re-lock.', 'info', 4000);
  };

  const handleCancelEditSubmitted = () => {
    if (savingEdit) return;
    if (editSnapshot) {
      setEntriesMap(editSnapshot.entriesMap);
      entriesRef.current = editSnapshot.entriesMap;
      setTopic(editSnapshot.topic);
      topicRef.current = editSnapshot.topic;
    }
    setEditSnapshot(null);
    setSubmitError('');
    setIsEditingSubmitted(false);
    isEditingSubmittedRef.current = false;
    showToast('Edit cancelled. Original submitted attendance was preserved.', 'info');
  };

  const handleSaveEditedAttendance = async () => {
    if (savingEdit || !isSessionSubmitted || !isEditingSubmitted) return;

    if (sessionTotals.unmarkedCount > 0) {
      const msg = `Attendance incomplete: ${sessionTotals.unmarkedCount} ${
        sessionTotals.unmarkedCount === 1 ? 'student is' : 'students are'
      } unmarked. Please mark every student Present or Absent before saving changes.`;
      setSubmitError(msg);
      showToast(msg, 'error', 4500);
      const firstUnmarked = sessionTotals.unmarkedStudents[0];
      if (firstUnmarked) jumpToStudent(firstUnmarked);
      return;
    }

    setSavingEdit(true);
    setSubmitError('');
    try {
      const seenIds = new Set();
      const records = [];
      for (const st of allStudents) {
        if (seenIds.has(st._id)) continue;
        seenIds.add(st._id);
        const entry = entriesRef.current[st._id];
        records.push({
          studentId: st._id,
          regNo: st.regNo,
          name: st.name || '',
          section: st.section,
          batchId: st.batchId,
          batchName: st.batchName,
          room: st.room || '',
          status: entry?.status || statusMap[st._id],
          clientUpdatedAt: entry?.clientUpdatedAt || Date.now(),
        });
      }

      const res = await api.put(`/attendance/${dayKey}`, {
        date: sessionDate,
        day: dayInfo?.dayLabel,
        topic: topicRef.current.trim(),
        records,
      });

      const savedDoc = res.data.attendance || {};
      const nextEntries = {};
      for (const rec of savedDoc.records || []) {
        if (!rec.studentId) continue;
        nextEntries[String(rec.studentId)] = {
          ...rec,
          studentId: String(rec.studentId),
          synced: true,
        };
      }

      setEntriesMap(nextEntries);
      entriesRef.current = nextEntries;
      setTopic(savedDoc.topic ?? topicRef.current);
      topicRef.current = savedDoc.topic ?? topicRef.current;
      if (Array.isArray(savedDoc.sectionConfirmations)) {
        setSectionConfirmations(savedDoc.sectionConfirmations);
      }
      if (savedDoc.submittedAt) setSubmittedAt(savedDoc.submittedAt);
      setLastEditedAt(savedDoc.lastEditedAt || new Date().toISOString());
      setLastEditedByName(savedDoc.lastEditedByName || user?.name || user?.email || 'Coordinator');
      setEditCount(Number(savedDoc.editCount || editCount + 1));

      setSessionStatus('submitted');
      sessionStatusRef.current = 'submitted';
      setIsEditingSubmitted(false);
      isEditingSubmittedRef.current = false;
      setEditSnapshot(null);
      setSyncState('saved');
      clearLocalDraft(dayKey, sessionDate);
      showToast(res.data.message || 'Attendance updated successfully.', 'success', 4500);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to update attendance. Please try again.';
      setSubmitError(msg);
      showToast(msg, 'error', 5000);
    } finally {
      setSavingEdit(false);
    }
  };

  // Add Student inside a specific section
  const handleAddStudentToSection = async ({ regNo, name, batchId, section }) => {
    setStudentSubmitting(true);
    try {
      const res = await api.post('/students', {
        regNo,
        name,
        batchId,
        section,
        dayKey,
        room: addStudentSection?.room || '',
      });
      const created = {
        ...res.data.student,
        room: res.data.student.room || addStudentSection?.room || '',
      };

      setSections((prev) =>
        prev.map((sec) => {
          if (sec.section !== created.section) return sec;
          const nextStudents = sortStudentsByRegNo([...sec.students, created]);
          return { ...sec, count: nextStudents.length, students: nextStudents };
        })
      );

      const wasConfirmed = lockedSectionsSet.has(created.section);
      setAddStudentSection(null);
      if (wasConfirmed) {
        showToast(
          `Added ${created.regNo} to Section ${created.section}. Reopen this section to mark and confirm the new student.`,
          'info',
          5000
        );
      } else {
        showToast(
          `Added ${created.regNo} to Section ${created.section}.`,
          'success'
        );
      }
    } finally {
      setStudentSubmitting(false);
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
          const nextStudents = sortStudentsByRegNo(
            sec.students.map((st) =>
              st._id === updated._id ? { ...st, ...updated } : st
            )
          );
          return { ...sec, students: nextStudents };
        })
      );
      setEntriesMap((prev) => {
        if (!prev[updated._id]) return prev;
        const next = {
          ...prev,
          [updated._id]: {
            ...prev[updated._id],
            regNo: updated.regNo,
            name: updated.name || '',
          },
        };
        entriesRef.current = next;
        persistLocalSnapshot(next, topicRef.current);
        return next;
      });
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
      setEntriesMap((prev) => {
        const next = { ...prev };
        delete next[deletedId];
        entriesRef.current = next;
        persistLocalSnapshot(next, topicRef.current);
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

  // Loading & Error Views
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

  // Strict Date-Weekday Access Block Screen
  if (isWrongDay) {
    const warningMsg = getDayAccessWarningMessage(dayKey, selectedDateInfo);
    const latestMatchingDate = getMostRecentDateForDay(dayKey, istInfo.date);
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar showBack />
        <main className="mx-auto flex w-full max-w-xl flex-1 items-center px-4 py-12">
          <div className="club-card w-full p-7 sm:p-8 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] text-[#B45309]">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#1E293B]">
              {dayInfo.dayLabel} Attendance — Invalid Date
            </h1>
            <p className="text-sm sm:text-base font-semibold text-[#92400E] leading-relaxed">
              {warningMsg}
            </p>
            <div className="inline-flex items-center gap-2 rounded-full border border-[#DBEAFE] bg-[#EFF6FF] px-4 py-1.5 text-xs font-bold text-[#1D4ED8]">
              <CalendarClock className="h-4 w-4" />
              Selected Date: {selectedDateInfo.dayLabel}, {formatDDMMYYYY(selectedDateInfo.date)}
            </div>
            <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-2.5 pt-2">
              <Link to="/dashboard" className="btn-secondary min-h-[44px] w-full sm:w-auto">
                Return to Dashboard
              </Link>
              <button
                type="button"
                onClick={() => setSearchParams({ date: latestMatchingDate })}
                className="btn-indigo min-h-[44px] w-full sm:w-auto"
              >
                Open {dayInfo.dayLabel} ({formatDDMMYYYY(latestMatchingDate)})
              </button>
              {selectedDateInfo.isScheduledDay && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      `/day/${selectedDateInfo.dayKey}?date=${encodeURIComponent(
                        selectedDateInfo.date
                      )}`
                    )
                  }
                  className="btn-primary min-h-[44px] w-full sm:w-auto"
                >
                  Go to {selectedDateInfo.dayLabel} Attendance
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Sync status pill helper
  const renderSyncBadge = () => {
    if (isSessionSubmitted && isEditingSubmitted) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FCD34D] bg-[#FFFBEB] px-3 py-1 text-xs font-bold text-[#92400E]">
          <LockOpen className="h-3.5 w-3.5" />
          Editing Submitted Session
        </span>
      );
    }
    if (isSessionSubmitted) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6EE7B7] bg-[#D1FAE5] px-3 py-1 text-xs font-bold text-[#065F46]">
          <Lock className="h-3.5 w-3.5" />
          Submitted &amp; Locked
        </span>
      );
    }
    if (!isOnline || syncState === 'offline') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FCD34D] bg-[#FFFBEB] px-3 py-1 text-xs font-bold text-[#92400E]">
          <CloudOff className="h-3.5 w-3.5" />
          Offline{pendingSyncCount > 0 ? ` • ${pendingSyncCount} pending` : ' (saved locally)'}
        </span>
      );
    }
    if (syncState === 'saving') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-xs font-bold text-[#1D4ED8]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Saving draft{pendingSyncCount > 0 ? ` (${pendingSyncCount})` : '...'}
        </span>
      );
    }
    if (syncState === 'error') {
      return (
        <button
          type="button"
          onClick={() => flushDraftSync({ silent: false })}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-1 text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Sync failed • Retry
        </button>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1 text-xs font-bold text-[#065F46]">
        <Cloud className="h-3.5 w-3.5" />
        Draft Saved
      </span>
    );
  };

  return (
    <div className="min-h-screen flex flex-col pb-24 md:pb-10">
      <Navbar showBack />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-4 sm:px-5 lg:px-7 space-y-4">
        {/* ================= HEADER, SUMMARY & CONTROLS ================= */}
        <section className="club-card overflow-hidden">
          <div className={`${theme.headerBg} border-b border-[#E0ECFF] px-4 py-4 sm:px-6`}>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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
                  <label
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#BFDBFE] bg-white px-2.5 py-0.5 text-xs font-bold text-[#1E293B]"
                    title={`Select another ${dayInfo.dayLabel} date`}
                  >
                    <Calendar className="h-3.5 w-3.5 text-[#2563EB] shrink-0" />
                    <input
                      type="date"
                      value={sessionDate}
                      onChange={async (e) => {
                        const nextDate = e.target.value;
                        const info = getDateWeekdayInfo(nextDate);
                        if (!info) return;
                        if (info.dayKey !== dayKey) {
                          showToast(
                            `Only ${dayInfo.dayLabel} dates can be opened here. Selected date (${formatDDMMYYYY(
                              nextDate
                            )}) is ${info.dayLabel}.`,
                            'error',
                            4500
                          );
                          return;
                        }
                        if (nextDate === sessionDate) return;
                        if (isEditingSubmittedRef.current && hasEditChangesRef.current) {
                          const discard = window.confirm(
                            'You have unsaved attendance changes. Discard changes and switch date?'
                          );
                          if (!discard) return;
                        }
                        if (sessionStatusRef.current === 'draft' && countUnsynced(entriesRef.current) > 0) {
                          if (syncTimerRef.current) {
                            clearTimeout(syncTimerRef.current);
                            syncTimerRef.current = null;
                          }
                          await flushDraftSync({ silent: true });
                        }
                        setSearchParams({ date: nextDate });
                      }}
                      aria-label={`Change ${dayInfo.dayLabel} attendance date`}
                      className="bg-transparent text-xs font-bold text-[#1E293B] focus:outline-none cursor-pointer"
                    />
                  </label>
                  {renderSyncBadge()}
                </div>
                <h1 className="mt-2 text-xl sm:text-2xl font-extrabold tracking-tight text-[#1E293B]">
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
                      onClick={() => {
                        setBatchFilter(chip.key);
                        setSectionFilter('all');
                      }}
                      className={`min-h-[36px] rounded-full border px-3.5 py-1 text-xs font-bold transition ${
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

          <div className="p-3.5 sm:p-5 space-y-3.5">
            {/* Global 6-Card Summary */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6 sm:gap-2.5">
              <div className="rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Total ({displayStats.scopeLabel === 'All Sections' ? 'All' : displayStats.scopeLabel.replace('Section ', '')})
                </p>
                <p className="mt-0.5 text-xl font-extrabold text-[#1E293B]">{displayStats.total}</p>
              </div>

              <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#065F46] flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                  Present
                </p>
                <p className="mt-0.5 text-xl font-extrabold text-[#065F46]">{displayStats.present}</p>
              </div>

              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#991B1B] flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-[#EF4444]" />
                  Absent
                </p>
                <p className="mt-0.5 text-xl font-extrabold text-[#991B1B]">{displayStats.absent}</p>
              </div>

              <div
                className={`rounded-xl border px-3 py-2.5 ${
                  displayStats.unmarked > 0
                    ? 'border-[#FCD34D] bg-[#FFFBEB]'
                    : 'border-[#A7F3D0] bg-[#ECFDF5]/60'
                }`}
              >
                <p
                  className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${
                    displayStats.unmarked > 0 ? 'text-[#B45309]' : 'text-[#065F46]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      displayStats.unmarked > 0 ? 'bg-[#F59E0B]' : 'bg-[#10B981]'
                    }`}
                  />
                  Unmarked
                </p>
                <p
                  className={`mt-0.5 text-xl font-extrabold ${
                    displayStats.unmarked > 0 ? 'text-[#92400E]' : 'text-[#065F46]'
                  }`}
                >
                  {displayStats.unmarked}
                </p>
              </div>

              <div className="rounded-xl border border-[#A7F3D0] bg-white px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#065F46]">
                  Completed Sec.
                </p>
                <p className="mt-0.5 text-xl font-extrabold text-[#065F46]">
                  {sessionTotals.completedSectionsCount}
                  <span className="text-xs font-bold text-[#64748B]">
                    /{sessionTotals.totalSections}
                  </span>
                </p>
              </div>

              <div
                className={`rounded-xl border px-3 py-2.5 ${
                  sessionTotals.pendingSectionsCount > 0
                    ? 'border-[#FCD34D] bg-white'
                    : 'border-[#A7F3D0] bg-[#ECFDF5]/50'
                }`}
              >
                <p
                  className={`text-[10px] font-bold uppercase tracking-wider ${
                    sessionTotals.pendingSectionsCount > 0 ? 'text-[#B45309]' : 'text-[#065F46]'
                  }`}
                >
                  Pending Sec.
                </p>
                <p
                  className={`mt-0.5 text-xl font-extrabold ${
                    sessionTotals.pendingSectionsCount > 0 ? 'text-[#92400E]' : 'text-[#065F46]'
                  }`}
                >
                  {sessionTotals.pendingSectionsCount}
                </p>
              </div>
            </div>

            {/* Section-Wise Primary Filter Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                  Filter by Section
                </span>
                {sectionFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSectionFilter('all')}
                    className="text-xs font-bold text-[#2563EB] hover:underline"
                  >
                    Show All Sections
                  </button>
                )}
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => setSectionFilter('all')}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                    sectionFilter === 'all'
                      ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                      : 'border-[#DBEAFE] bg-[#F8FBFF] text-[#1E293B] hover:bg-[#EFF6FF]'
                  }`}
                >
                  All Sections
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                      sectionFilter === 'all'
                        ? 'bg-white/25 text-white'
                        : 'bg-white border border-[#DBEAFE] text-[#475569]'
                    }`}
                  >
                    {sessionTotals.total}
                  </span>
                </button>

                {sectionPills.map((sec) => {
                  const active = sectionFilter === sec.section;
                  const s = sectionStatsMap[sec.section];
                  const isConfirmed = s?.isConfirmed;
                  return (
                    <button
                      key={sec.section}
                      type="button"
                      onClick={() => setSectionFilter(sec.section)}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        active
                          ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-sm'
                          : isConfirmed
                          ? 'border-[#6EE7B7] bg-[#ECFDF5] text-[#065F46] hover:bg-[#D1FAE5]'
                          : 'border-[#DBEAFE] bg-white text-[#1E293B] hover:bg-[#EFF6FF]'
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          active
                            ? 'bg-white'
                            : isConfirmed
                            ? 'bg-[#10B981]'
                            : s?.unmarked > 0
                            ? 'bg-[#F59E0B]'
                            : 'bg-[#3B82F6]'
                        }`}
                      />
                      <span>{sec.section}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                          active
                            ? 'bg-white/25 text-white'
                            : 'bg-[#F1F5F9] text-[#475569]'
                        }`}
                      >
                        {sec.count}
                      </span>
                      {isConfirmed && (
                        <Check className={`h-3 w-3 ${active ? 'text-white' : 'text-[#059669]'}`} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Topic, Search & Global Bulk Controls */}
            <div className="grid gap-2.5 lg:grid-cols-12 items-end border-t border-[#E0ECFF] pt-3">
              <div className="lg:col-span-3">
                <label
                  htmlFor="session-topic"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#64748B]"
                >
                  Session Topic <span className="font-normal text-[#94A3B8]">(Optional)</span>
                </label>
                <input
                  id="session-topic"
                  type="text"
                  value={topic}
                  disabled={isSessionSubmitted && !isEditingSubmitted}
                  onChange={(e) => {
                    const nextTopic = e.target.value;
                    setTopic(nextTopic);
                    topicRef.current = nextTopic;
                    if (!isEditingSubmittedRef.current) {
                      persistLocalSnapshot(entriesRef.current, nextTopic);
                      scheduleDraftSync(700, { forceTopic: true });
                    }
                  }}
                  placeholder="e.g., Arrays & Hashing"
                  className="input-light min-h-[40px] py-2 disabled:bg-[#F1F5F9]"
                />
              </div>

              <div className="lg:col-span-3">
                <label
                  htmlFor="student-search"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#64748B]"
                >
                  Search Student
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#3B82F6]" />
                  <input
                    id="student-search"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Reg No or Name..."
                    className="input-light pl-9 pr-8 min-h-[40px] py-2"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#94A3B8] hover:text-[#2563EB]"
                      aria-label="Clear search"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="lg:col-span-6 flex flex-wrap items-center gap-2 lg:justify-end">
                <span className="inline-flex items-center rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Global Actions
                </span>
                <button
                  type="button"
                  disabled={loadingAttendance || (isSessionSubmitted && !isEditingSubmitted) || allStudents.length === 0}
                  onClick={() =>
                    requestBulkAction({
                      students: allStudents,
                      targetStatus: 'Present',
                      scopeLabel: isEditingSubmitted
                        ? `all sections (${dayInfo.dayLabel} session)`
                        : `all unconfirmed sections (${dayInfo.dayLabel} session)`,
                      isGlobal: true,
                    })
                  }
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#059669] px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#047857] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark All Present
                </button>
                <button
                  type="button"
                  disabled={loadingAttendance || (isSessionSubmitted && !isEditingSubmitted) || allStudents.length === 0}
                  onClick={() =>
                    requestBulkAction({
                      students: allStudents,
                      targetStatus: 'Absent',
                      scopeLabel: isEditingSubmitted
                        ? `all sections (${dayInfo.dayLabel} session)`
                        : `all unconfirmed sections (${dayInfo.dayLabel} session)`,
                      isGlobal: true,
                    })
                  }
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#DC2626] px-3 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#B91C1C] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Mark All Absent
                </button>
                <button
                  type="button"
                  disabled={loadingAttendance || (isSessionSubmitted && !isEditingSubmitted) || allStudents.length === 0}
                  onClick={() =>
                    requestBulkAction({
                      students: allStudents,
                      targetStatus: 'Unmarked',
                      scopeLabel: isEditingSubmitted
                        ? `all sections (${dayInfo.dayLabel} session)`
                        : `all unconfirmed sections (${dayInfo.dayLabel} session)`,
                      isGlobal: true,
                    })
                  }
                  className="btn-secondary min-h-[40px] py-2 px-3 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* ================= STATUS / VALIDATION BANNERS ================= */}
        {isSessionSubmitted && (
          <section
            className={`rounded-2xl border p-4 space-y-3 ${
              isEditingSubmitted
                ? 'border-[#FCD34D] bg-[#FFFBEB]'
                : 'border-[#6EE7B7] bg-[#ECFDF5]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border bg-white ${
                    isEditingSubmitted
                      ? 'border-[#FCD34D] text-[#B45309]'
                      : 'border-[#A7F3D0] text-[#065F46]'
                  }`}
                >
                  {isEditingSubmitted ? (
                    <LockOpen className="h-5 w-5" />
                  ) : (
                    <CheckCircle2 className="h-5 w-5" />
                  )}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className={`text-sm font-extrabold ${
                        isEditingSubmitted ? 'text-[#92400E]' : 'text-[#065F46]'
                      }`}
                    >
                      Attendance submitted for {dayInfo.dayLabel}, {formatDDMMYYYY(sessionDate)}.
                    </p>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        isEditingSubmitted
                          ? 'border-[#FCD34D] bg-white text-[#92400E]'
                          : 'border-[#6EE7B7] bg-[#D1FAE5] text-[#065F46]'
                      }`}
                    >
                      {isEditingSubmitted ? (
                        <>
                          <LockOpen className="h-3 w-3" />
                          Unlocked for Editing
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" />
                          Locked
                        </>
                      )}
                    </span>
                  </div>
                  <p
                    className={`text-xs ${
                      isEditingSubmitted ? 'text-[#92400E]/90' : 'text-[#047857]'
                    }`}
                  >
                    {isEditingSubmitted
                      ? `Update any student status below and click Save Changes to re-lock. ${
                          changedCount > 0
                            ? `${changedCount} ${changedCount === 1 ? 'student' : 'students'} modified.`
                            : 'No status changes yet.'
                        }`
                      : 'Finalized records are locked and preserved in reports.'}
                    {submittedAt
                      ? ` Submitted at ${new Date(submittedAt).toLocaleTimeString('en-IN')}.`
                      : ''}
                    {lastEditedAt
                      ? ` Last edited at ${new Date(lastEditedAt).toLocaleString('en-IN')}${
                          lastEditedByName ? ` by ${lastEditedByName}` : ''
                        }.`
                      : ''}
                  </p>
                </div>
              </div>
              <Link to="/attendance-overview" className="btn-mint min-h-[38px] text-xs px-3.5 py-2">
                View Reports
              </Link>
            </div>

            {canEditSubmitted && (
              <div
                className={`flex flex-wrap items-center gap-2 border-t pt-3 ${
                  isEditingSubmitted ? 'border-[#FDE68A]' : 'border-[#A7F3D0]'
                }`}
              >
                {!isEditingSubmitted ? (
                  <button
                    type="button"
                    onClick={handleStartEditSubmitted}
                    disabled={loadingAttendance}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#2563EB] bg-white px-4 py-1.5 text-xs font-bold text-[#1D4ED8] shadow-sm transition hover:bg-[#EFF6FF] disabled:opacity-50"
                  >
                    <PencilLine className="h-3.5 w-3.5" />
                    Edit Attendance
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleSaveEditedAttendance}
                      disabled={savingEdit || loadingAttendance}
                      className="btn-primary min-h-[38px] px-4 py-1.5 text-xs"
                    >
                      {savingEdit ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Save className="h-3.5 w-3.5" />
                      )}
                      {savingEdit ? 'Saving Changes...' : 'Save Changes'}
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelEditSubmitted}
                      disabled={savingEdit}
                      className="btn-secondary min-h-[38px] px-4 py-1.5 text-xs"
                    >
                      Cancel
                    </button>
                    {sessionTotals.unmarkedCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#991B1B]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {sessionTotals.unmarkedCount} unmarked — mark all before saving
                      </span>
                    )}
                  </>
                )}
              </div>
            )}
          </section>
        )}

        {!isSessionSubmitted && !loadingAttendance && sessionTotals.unmarkedCount > 0 && (
          <section
            ref={validationBannerRef}
            role="status"
            className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 sm:px-5 shadow-soft"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" />
                <p className="text-xs sm:text-sm font-bold text-[#92400E]">
                  {sessionTotals.unmarkedCount}{' '}
                  {sessionTotals.unmarkedCount === 1 ? 'student is' : 'students are'} unmarked
                  across the session ({sessionTotals.pendingSectionsCount} pending{' '}
                  {sessionTotals.pendingSectionsCount === 1 ? 'section' : 'sections'}). Confirm
                  each section once every student is marked.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setUnmarkedListOpen((open) => !open)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#FCD34D] bg-white px-2.5 py-1 text-xs font-bold text-[#92400E] hover:bg-[#FEF3C7]"
              >
                {unmarkedListOpen ? 'Hide Unmarked' : `View Unmarked (${sessionTotals.unmarkedCount})`}
                {unmarkedListOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {unmarkedListOpen && (
              <div className="mt-3 max-h-44 overflow-y-auto rounded-xl border border-[#FDE68A] bg-white/95 p-2">
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                  {sessionTotals.unmarkedStudents.map((st) => (
                    <button
                      key={st._id}
                      type="button"
                      onClick={() => jumpToStudent(st)}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB]/60 px-2.5 py-1.5 text-left transition hover:border-[#F59E0B] hover:bg-[#FEF3C7]"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] font-bold text-[#92400E]">
                          {st.regNo}
                        </p>
                        <p className="truncate text-[11px] text-[#78350F]">
                          {st.name && st.name.trim() ? st.name : 'Name not provided'}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full border border-[#FCD34D] bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#B45309]">
                        {st.section}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {submitError && (
          <section
            role="alert"
            className="rounded-2xl border border-[#FCA5A5] bg-[#FEF2F2] p-3.5 flex items-center gap-2.5"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#991B1B]" />
            <p className="text-xs sm:text-sm font-semibold text-[#991B1B]">{submitError}</p>
          </section>
        )}

        {/* ================= INDEPENDENT SCROLLING STUDENT SECTIONS ================= */}
        <div
          ref={scrollContainerRef}
          className="max-h-[65vh] min-h-[340px] overflow-y-auto pr-1 space-y-4 rounded-2xl"
          aria-label="Student attendance sections"
        >
          {visibleSections.length === 0 ? (
            <div className="club-card p-10 text-center">
              <p className="text-base font-bold text-[#1E293B]">No matching students found.</p>
              <p className="mt-1 text-sm text-[#64748B]">
                Try clearing your search or switching back to All Sections.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSectionFilter('all');
                  setBatchFilter('all');
                }}
                className="btn-secondary mt-4 min-h-[42px]"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            visibleSections.map((sec) => {
              const secInfo = sectionStatsMap[sec.section] || {
                total: sec.students.length,
                present: 0,
                absent: 0,
                unmarked: sec.students.length,
                isConfirmed: false,
              };
              const isLocked = isSessionSubmitted
                ? !isEditingSubmitted
                : secInfo.serverConfirmed;

              return (
                <section key={sec.section} className="club-card overflow-hidden">
                  {/* Section Header */}
                  <div
                    className={`${
                      secInfo.isConfirmed
                        ? 'bg-[#ECFDF5] border-[#A7F3D0]'
                        : theme.sectionHeaderBg
                    } border-b px-3.5 py-3 sm:px-5 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <h2 className="text-sm sm:text-base font-extrabold text-[#1E293B]">
                        Section {sec.section}
                      </h2>
                      {sec.room && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#BFDBFE] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                          <Building2 className="h-3 w-3" />
                          {sec.room}
                        </span>
                      )}
                      <span className="inline-flex items-center rounded-full border border-[#DBEAFE] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#1D4ED8]">
                        {sec.batchName}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#475569]">
                        {sec.count} Students
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[11px] font-bold">
                        <span className="inline-flex items-center gap-1 text-[#065F46]">
                          <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                          {secInfo.present}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#991B1B]">
                          <span className="h-2 w-2 rounded-full bg-[#EF4444]" />
                          {secInfo.absent}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 ${
                            secInfo.unmarked > 0 ? 'text-[#B45309]' : 'text-[#065F46]'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              secInfo.unmarked > 0 ? 'bg-[#F59E0B]' : 'bg-[#10B981]'
                            }`}
                          />
                          {secInfo.unmarked}
                        </span>
                      </span>
                      {secInfo.isConfirmed ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#6EE7B7] bg-[#D1FAE5] px-2.5 py-0.5 text-[11px] font-bold text-[#065F46]">
                          <Lock className="h-3 w-3" />
                          Confirmed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#FCD34D] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-bold text-[#92400E]">
                          Pending
                        </span>
                      )}
                    </div>

                    {/* Section Bulk Buttons + Add Student */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isLocked && (
                        <>
                          <button
                            type="button"
                            disabled={loadingAttendance || sec.students.length === 0}
                            onClick={() =>
                              requestBulkAction({
                                students: sec.students,
                                targetStatus: 'Present',
                                scopeLabel: `Section ${sec.section} (${sec.batchName})`,
                              })
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#6EE7B7] bg-white px-2.5 py-1 text-[11px] font-bold text-[#065F46] transition hover:bg-[#ECFDF5] disabled:opacity-50"
                          >
                            <CheckCheck className="h-3.5 w-3.5" />
                            All Present
                          </button>
                          <button
                            type="button"
                            disabled={loadingAttendance || sec.students.length === 0}
                            onClick={() =>
                              requestBulkAction({
                                students: sec.students,
                                targetStatus: 'Absent',
                                scopeLabel: `Section ${sec.section} (${sec.batchName})`,
                              })
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#FCA5A5] bg-white px-2.5 py-1 text-[11px] font-bold text-[#991B1B] transition hover:bg-[#FEF2F2] disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            All Absent
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => setAddStudentSection(sec)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#2563EB] bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-bold text-[#1D4ED8] transition hover:bg-[#DBEAFE]"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Add Student
                      </button>
                    </div>
                  </div>

                  {/* Multi-Column Compact Student Card Grid */}
                  <div className="p-3 sm:p-4">
                    {sec.filteredStudents.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#DBEAFE] bg-[#F8FBFF] p-6 text-center text-xs text-[#64748B]">
                        No students in Section {sec.section}. Use <strong>Add Student</strong> above to add one.
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-2.5">
                        {sec.filteredStudents.map((student) => {
                          const status = statusMap[student._id] || 'Unmarked';
                          const isPresent = status === 'Present';
                          const isAbsent = status === 'Absent';
                          const isHighlighted = highlightedStudentId === student._id;
                          const hasName = Boolean(student.name && student.name.trim());
                          const isMenuOpen = openMenuId === student._id;

                          const cardClasses = isHighlighted
                            ? 'border-[#F59E0B] bg-[#FEF3C7] ring-2 ring-[#F59E0B]'
                            : isPresent
                            ? 'border-[#6EE7B7] bg-[#ECFDF5]/70'
                            : isAbsent
                            ? 'border-[#FCA5A5] bg-[#FEF2F2]/75'
                            : 'border-[#FDE68A] bg-[#FFFBEB]/40 hover:border-[#FCD34D]';

                          const statusDotColor = isPresent
                            ? 'bg-[#10B981]'
                            : isAbsent
                            ? 'bg-[#EF4444]'
                            : 'bg-[#F59E0B]';

                          const statusTextColor = isPresent
                            ? 'text-[#065F46]'
                            : isAbsent
                            ? 'text-[#991B1B]'
                            : 'text-[#B45309]';

                          return (
                            <article
                              key={student._id}
                              ref={(el) => {
                                if (el) cardRefs.current[student._id] = el;
                                else delete cardRefs.current[student._id];
                              }}
                              className={`relative rounded-xl border p-2.5 transition-all duration-150 flex flex-col justify-between gap-2 min-w-0 ${cardClasses}`}
                            >
                              {/* Card Top Row: S.No + RegNo + Menu */}
                              <div className="flex items-start justify-between gap-1">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1">
                                    <span className="text-[10px] font-bold text-[#64748B]">
                                      #{serialNumberMap[student._id]}
                                    </span>
                                    <span
                                      className="font-mono text-[11px] sm:text-xs font-extrabold text-[#1E293B] truncate"
                                      title={student.regNo}
                                    >
                                      {student.regNo}
                                    </span>
                                  </div>
                                  <p
                                    className={`mt-0.5 text-[11px] truncate ${
                                      hasName ? 'font-medium text-[#334155]' : 'italic text-[#94A3B8]'
                                    }`}
                                    title={hasName ? student.name : 'Name not provided'}
                                  >
                                    {hasName ? student.name : 'No name'}
                                  </p>
                                </div>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenMenuId(isMenuOpen ? null : student._id);
                                  }}
                                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#64748B] hover:bg-white/80 hover:text-[#1D4ED8]"
                                  aria-label={`Actions for ${student.regNo}`}
                                >
                                  <MoreVertical className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              {/* Status Indicator Row with Colored Dots */}
                              <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-black/5">
                                <span
                                  className={`inline-flex items-center gap-1 text-[10px] font-bold truncate ${statusTextColor}`}
                                >
                                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${statusDotColor}`} />
                                  {status}
                                </span>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    data-present-btn="true"
                                    disabled={isLocked}
                                    onClick={() => setStudentStatus(student, 'Present')}
                                    aria-label={`Mark ${student.regNo} Present`}
                                    aria-pressed={isPresent}
                                    title="Mark Present"
                                    className={`inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full border-2 transition-all active:scale-90 disabled:cursor-not-allowed disabled:opacity-60 ${
                                      isPresent
                                        ? 'border-[#059669] bg-[#10B981] text-white shadow-sm ring-2 ring-[#A7F3D0]'
                                        : 'border-[#6EE7B7] bg-white text-[#059669] hover:bg-[#D1FAE5]'
                                    }`}
                                  >
                                    <span
                                      className={`h-2.5 w-2.5 rounded-full ${
                                        isPresent ? 'bg-white' : 'bg-[#10B981]'
                                      }`}
                                    />
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isLocked}
                                    onClick={() => setStudentStatus(student, 'Absent')}
                                    aria-label={`Mark ${student.regNo} Absent`}
                                    aria-pressed={isAbsent}
                                    title="Mark Absent"
                                    className={`inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full border-2 transition-all active:scale-90 disabled:cursor-not-allowed disabled:opacity-60 ${
                                      isAbsent
                                        ? 'border-[#DC2626] bg-[#EF4444] text-white shadow-sm ring-2 ring-[#FECACA]'
                                        : 'border-[#FCA5A5] bg-white text-[#DC2626] hover:bg-[#FEE2E2]'
                                    }`}
                                  >
                                    <span
                                      className={`h-2.5 w-2.5 rounded-full ${
                                        isAbsent ? 'bg-white' : 'bg-[#EF4444]'
                                      }`}
                                    />
                                  </button>
                                </div>
                              </div>

                              {/* 3-dot Student Action Menu */}
                              {isMenuOpen && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute right-2 top-8 z-20 w-40 rounded-xl border border-[#DBEAFE] bg-white p-1 shadow-card text-left"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setEditingStudent(student);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#1E293B] hover:bg-[#EFF6FF] hover:text-[#1D4ED8]"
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
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#991B1B] hover:bg-[#FEF2F2]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Remove Student
                                  </button>
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Section Footer: Confirm Section Attendance / Reopen */}
                  <div
                    className={`border-t px-4 py-3 sm:px-5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between ${
                      secInfo.isConfirmed
                        ? 'border-[#A7F3D0] bg-[#ECFDF5]/60'
                        : secInfo.unmarked > 0
                        ? 'border-[#FDE68A] bg-[#FFFBEB]/60'
                        : 'border-[#E0ECFF] bg-[#F8FBFF]'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[#475569]">
                      {secInfo.isConfirmed ? (
                        <span className="inline-flex items-center gap-1.5 text-[#065F46] font-bold">
                          <CheckCircle2 className="h-4 w-4" />
                          Section {sec.section} Confirmed ({secInfo.present} Present, {secInfo.absent} Absent)
                        </span>
                      ) : secInfo.needsReconfirm ? (
                        <span className="inline-flex items-center gap-1.5 text-[#92400E] font-bold">
                          <AlertTriangle className="h-4 w-4" />
                          {secInfo.unmarked} newly added{' '}
                          {secInfo.unmarked === 1 ? 'student is' : 'students are'} unmarked —
                          click Edit / Reopen Section to mark and re-confirm.
                        </span>
                      ) : secInfo.unmarked > 0 ? (
                        <span className="inline-flex items-center gap-1.5 text-[#92400E] font-bold">
                          <AlertTriangle className="h-4 w-4" />
                          Attendance incomplete: {secInfo.unmarked}{' '}
                          {secInfo.unmarked === 1 ? 'student' : 'students'} unmarked in Section{' '}
                          {sec.section}.
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[#065F46] font-bold">
                          <CheckCircle2 className="h-4 w-4" />
                          All {secInfo.total} students marked — ready to confirm Section {sec.section}.
                        </span>
                      )}
                    </div>

                    {!isSessionSubmitted && !isEditingSubmitted && (
                      secInfo.isConfirmed || secInfo.needsReconfirm ? (
                        <button
                          type="button"
                          onClick={() => handleRequestSectionReopen(sec)}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-[#F59E0B] bg-white px-4 py-1.5 text-xs font-bold text-[#92400E] transition hover:bg-[#FEF3C7]"
                        >
                          <LockOpen className="h-3.5 w-3.5" />
                          Edit / Reopen Section
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleRequestSectionConfirm(sec)}
                          disabled={sec.students.length === 0 || loadingAttendance}
                          className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition active:scale-[0.98] disabled:opacity-50 ${
                            secInfo.unmarked === 0 && sec.students.length > 0
                              ? 'bg-[#059669] text-white shadow-sm hover:bg-[#047857]'
                              : 'border border-[#F59E0B] bg-white text-[#92400E] hover:bg-[#FEF3C7]'
                          }`}
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          Confirm Section Attendance
                        </button>
                      )
                    )}
                  </div>
                </section>
              );
            })
          )}
        </div>

        {/* ================= EDIT SUBMITTED ATTENDANCE ACTION CARD ================= */}
        {isSessionSubmitted && isEditingSubmitted && (
          <section className="club-card border-[#FCD34D] bg-[#FFFBEB]/60 p-4 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-extrabold text-[#92400E]">
                Editing Submitted Attendance — {dayInfo.dayLabel}, {formatDDMMYYYY(sessionDate)}
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-[#78350F]">
                <span className="font-bold text-[#065F46]">{sessionTotals.present} Present</span> •{' '}
                <span className="font-bold text-[#991B1B]">{sessionTotals.absent} Absent</span> •{' '}
                <span
                  className={`font-bold ${
                    sessionTotals.unmarkedCount > 0 ? 'text-[#991B1B]' : 'text-[#065F46]'
                  }`}
                >
                  {sessionTotals.unmarkedCount} Unmarked
                </span>{' '}
                • Changes:{' '}
                <strong className="text-[#92400E]">{changedCount}</strong>
              </p>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center w-full sm:w-auto">
              <button
                type="button"
                onClick={handleCancelEditSubmitted}
                disabled={savingEdit}
                className="btn-secondary min-h-[44px] px-5 text-sm w-full sm:w-auto"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEditedAttendance}
                disabled={savingEdit || loadingAttendance}
                className="btn-primary min-h-[44px] px-6 text-sm w-full sm:w-auto"
              >
                {savingEdit ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {savingEdit ? 'Saving Changes...' : 'Save Changes'}
              </button>
            </div>
          </section>
        )}

        {/* ================= FINAL SUBMISSION CARD ================= */}
        {!isSessionSubmitted && (
          <section
            className={`club-card p-4 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between ${
              canFinalSubmit ? 'border-[#6EE7B7] bg-[#ECFDF5]/40' : 'border-[#FCD34D] bg-[#FFFBEB]/40'
            }`}
          >
            <div>
              <h3 className="text-base font-extrabold text-[#1E293B]">
                {canFinalSubmit
                  ? `All ${sessionTotals.totalSections} sections confirmed — ready to submit!`
                  : `Complete & confirm all sections before final submission`}
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-[#64748B]">
                {dayInfo.dayLabel}, <strong className="text-[#1E293B]">{formatDDMMYYYY(sessionDate)}</strong> •{' '}
                <span className="font-bold text-[#065F46]">{sessionTotals.present} Present</span> •{' '}
                <span className="font-bold text-[#991B1B]">{sessionTotals.absent} Absent</span> •{' '}
                <span
                  className={`font-bold ${
                    sessionTotals.unmarkedCount > 0 ? 'text-[#B45309]' : 'text-[#065F46]'
                  }`}
                >
                  {sessionTotals.unmarkedCount} Unmarked
                </span>{' '}
                • Confirmed:{' '}
                <strong className="text-[#1E293B]">
                  {sessionTotals.completedSectionsCount}/{sessionTotals.totalSections}
                </strong>
              </p>
            </div>

            {canFinalSubmit ? (
              <button
                type="button"
                onClick={() => setSubmitConfirmOpen(true)}
                disabled={savingFinal || loadingAttendance}
                className="btn-primary min-h-[44px] px-7 py-3 text-sm w-full sm:w-auto"
              >
                <Send className="h-4 w-4" />
                Submit Attendance
              </button>
            ) : (
              <span className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[#FCD34D] bg-white px-4 py-2 text-xs font-bold text-[#92400E]">
                <AlertTriangle className="h-4 w-4" />
                {sessionTotals.pendingSectionsCount} Pending{' '}
                {sessionTotals.pendingSectionsCount === 1 ? 'Section' : 'Sections'}
              </span>
            )}
          </section>
        )}
      </main>

      {/* ================= STICKY MOBILE BOTTOM BAR ================= */}
      <div className="fixed bottom-0 inset-x-0 z-30 border-t border-[#DBEAFE] bg-white/95 backdrop-blur-md px-3.5 py-2.5 shadow-card md:hidden">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2">
          <div className="flex items-center gap-1 text-[11px] font-bold">
            <span className="rounded-md bg-[#D1FAE5] px-1.5 py-1 text-[#065F46]">
              {sessionTotals.present}P
            </span>
            <span className="rounded-md bg-[#FEE2E2] px-1.5 py-1 text-[#991B1B]">
              {sessionTotals.absent}A
            </span>
            <span
              className={`rounded-md px-1.5 py-1 ${
                sessionTotals.unmarkedCount > 0
                  ? 'bg-[#FEF3C7] text-[#92400E]'
                  : 'bg-[#D1FAE5] text-[#065F46]'
              }`}
            >
              {sessionTotals.unmarkedCount}U
            </span>
          </div>

          {isSessionSubmitted && isEditingSubmitted ? (
            <div className="flex items-center gap-1.5 flex-1 justify-end">
              <button
                type="button"
                onClick={handleCancelEditSubmitted}
                disabled={savingEdit}
                className="btn-secondary min-h-[40px] px-3 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEditedAttendance}
                disabled={savingEdit}
                className="btn-primary min-h-[40px] px-3.5 text-xs"
              >
                {savingEdit ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save Changes
              </button>
            </div>
          ) : canFinalSubmit ? (
            <button
              type="button"
              onClick={() => setSubmitConfirmOpen(true)}
              disabled={savingFinal}
              className="btn-primary min-h-[42px] px-4 text-xs flex-1 max-w-[200px]"
            >
              <Send className="h-3.5 w-3.5" />
              Submit Attendance
            </button>
          ) : isSessionSubmitted && canEditSubmitted ? (
            <button
              type="button"
              onClick={handleStartEditSubmitted}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#2563EB] bg-white px-3.5 text-xs font-bold text-[#1D4ED8] hover:bg-[#EFF6FF]"
            >
              <PencilLine className="h-3.5 w-3.5" />
              Edit Attendance
            </button>
          ) : (
            <span className="text-[11px] font-bold text-[#64748B]">
              {isSessionSubmitted
                ? 'Session Submitted'
                : `${sessionTotals.completedSectionsCount}/${sessionTotals.totalSections} confirmed`}
            </span>
          )}
        </div>
      </div>

      {/* ================= MODALS ================= */}
      <StudentFormModal
        isOpen={Boolean(addStudentSection)}
        onClose={() => setAddStudentSection(null)}
        mode="add"
        lockedBatchId={addStudentSection?.batchId}
        lockedSection={addStudentSection?.section}
        roomLabel={addStudentSection?.room || ''}
        onSubmit={handleAddStudentToSection}
        submitting={studentSubmitting}
      />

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

      <BulkConfirmModal
        pendingAction={pendingBulkAction}
        onClose={() => setPendingBulkAction(null)}
        onConfirm={handleConfirmBulkAction}
      />

      <SectionConfirmModal
        action={sectionModalAction}
        onClose={() => setSectionModalAction(null)}
        onConfirm={handleExecuteSectionAction}
        busy={sectionBusy}
      />

      <SubmitAttendanceModal
        isOpen={submitConfirmOpen}
        onClose={() => setSubmitConfirmOpen(false)}
        onConfirm={handleFinalSubmit}
        submitting={savingFinal}
        dayLabel={dayInfo.dayLabel}
        date={sessionDate}
        totalStudents={sessionTotals.total}
        presentCount={sessionTotals.present}
        absentCount={sessionTotals.absent}
        confirmedSectionsCount={sessionTotals.completedSectionsCount}
        pendingSectionsCount={sessionTotals.pendingSectionsCount}
      />

      {/* Success Popup */}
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
              {formatDDMMYYYY(successSummary?.date)}
            </strong>{' '}
            has been permanently saved.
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
