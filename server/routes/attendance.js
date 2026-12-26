const express = require('express');
const AttendanceRecord = require('../models/AttendanceRecord');
const Student = require('../models/Student');
const { authMiddleware, requireCoordinator } = require('../middleware/auth');
const {
  getDayAllocation,
  getRoomMapForDay,
  getSectionsForDay,
  getBatchIdForSection,
  getBatchName,
} = require('../data/dayAllocations');
const {
  getISTDateString,
  getISTWeekdayInfo,
  getDayFromDateString,
  validateDayAccess,
} = require('../utils/timezone');

const router = express.Router();

const VALID_DAYS = new Set(['monday', 'thursday', 'saturday']);
const VALID_SUBMIT_STATUSES = new Set(['Present', 'Absent']);
const VALID_DRAFT_STATUSES = new Set(['Present', 'Absent', 'Unmarked']);

function resolveScope(rawParam) {
  const str = String(rawParam || '').trim().toLowerCase();
  if (VALID_DAYS.has(str)) {
    return { type: 'day', dayKey: str };
  }
  const num = Number(str);
  if ([1, 2, 3].includes(num)) {
    return { type: 'batch', batchId: num };
  }
  return null;
}

function buildScopeFilter(scope, date) {
  return scope.type === 'day'
    ? { dayKey: scope.dayKey, date }
    : { batchId: scope.batchId, date };
}

function buildNormalizedEntry(raw, fallbackMeta = {}) {
  const section = String(raw.section || fallbackMeta.section || '').trim();
  const bId =
    Number(raw.batchId) ||
    fallbackMeta.batchId ||
    getBatchIdForSection(section);
  const rawStatus = typeof raw.status === 'string' ? raw.status.trim() : '';
  const status = VALID_DRAFT_STATUSES.has(rawStatus) ? rawStatus : 'Unmarked';
  const clientUpdatedAt = Number.isFinite(Number(raw.clientUpdatedAt))
    ? Number(raw.clientUpdatedAt)
    : Date.now();

  return {
    studentId: fallbackMeta.studentId || raw.studentId,
    regNo: String(fallbackMeta.regNo || raw.regNo || '').trim().toUpperCase(),
    name: String(
      fallbackMeta.name !== undefined ? fallbackMeta.name : raw.name || ''
    ).trim(),
    section,
    batchId: [1, 2, 3].includes(bId) ? bId : undefined,
    batchName: raw.batchName || fallbackMeta.batchName || getBatchName(bId, section),
    room: String(raw.room || fallbackMeta.room || '').trim(),
    status,
    clientUpdatedAt,
    updatedAt: new Date(),
  };
}

function buildConfirmedSectionSet(sectionConfirmations = []) {
  const set = new Set();
  for (const sc of sectionConfirmations) {
    if (sc && sc.section && sc.status === 'confirmed') {
      set.add(sc.section);
    }
  }
  return set;
}

function isLegacySubmitted(doc) {
  if (!doc) return false;
  if (doc.status === 'draft') return false;
  if (doc.status === 'submitted') return true;
  // Historical documents created before the `status` field existed are considered submitted
  return true;
}

function mergeRecordsByTimestamp(existingRecords = [], incomingUpdates = [], options = {}) {
  const {
    lockedSections = new Set(),
    rosterById = new Map(),
    roomMap = new Map(),
  } = options;

  const map = new Map();
  for (const rec of existingRecords) {
    if (!rec || !rec.studentId) continue;
    const sid = rec.studentId.toString();
    map.set(sid, {
      ...rec,
      studentId: rec.studentId,
      clientUpdatedAt: Number(rec.clientUpdatedAt || 0),
    });
  }

  let appliedCount = 0;
  let ignoredStaleCount = 0;
  const blockedSections = new Set();

  for (const raw of incomingUpdates) {
    if (!raw || !raw.studentId) continue;
    const sid = String(raw.studentId).trim();
    if (!sid) continue;

    const rosterStudent = rosterById.get(sid);
    const existing = map.get(sid);
    const section = String(
      rosterStudent?.section || raw.section || existing?.section || ''
    ).trim();

    if (lockedSections.has(section)) {
      blockedSections.add(section);
      continue;
    }

    const rawStatus = typeof raw.status === 'string' ? raw.status.trim() : '';
    if (!VALID_DRAFT_STATUSES.has(rawStatus)) continue;

    const incomingTs = Number.isFinite(Number(raw.clientUpdatedAt))
      ? Number(raw.clientUpdatedAt)
      : Date.now();
    const existingTs = Number(existing?.clientUpdatedAt || 0);

    // Prevent stale/out-of-order writes from overwriting newer selections
    if (existing && incomingTs < existingTs) {
      ignoredStaleCount += 1;
      continue;
    }
    // If timestamps are equal and status matches, skip no-op
    if (existing && incomingTs === existingTs && existing.status === rawStatus) {
      continue;
    }

    const batchId =
      rosterStudent?.batchId ||
      Number(raw.batchId) ||
      existing?.batchId ||
      getBatchIdForSection(section);

    const entry = buildNormalizedEntry(
      {
        ...raw,
        status: rawStatus,
        clientUpdatedAt: incomingTs,
        room: String(raw.room || existing?.room || roomMap.get(section) || '').trim(),
      },
      {
        studentId: rosterStudent?._id || existing?.studentId || raw.studentId,
        regNo: rosterStudent?.regNo || raw.regNo || existing?.regNo,
        name: rosterStudent ? rosterStudent.name || '' : raw.name ?? existing?.name ?? '',
        section,
        batchId,
        batchName: getBatchName(batchId, section),
        room: roomMap.get(section) || raw.room || existing?.room || '',
      }
    );

    if (!entry.regNo || !entry.section) continue;
    map.set(sid, entry);
    appliedCount += 1;
  }

  return {
    records: Array.from(map.values()),
    recordMap: map,
    appliedCount,
    ignoredStaleCount,
    blockedSections: Array.from(blockedSections),
  };
}

function summarizeRecords(records = []) {
  let present = 0;
  let absent = 0;
  let unmarked = 0;
  for (const r of records) {
    if (r.status === 'Present') present += 1;
    else if (r.status === 'Absent') absent += 1;
    else unmarked += 1;
  }
  return { total: records.length, present, absent, unmarked };
}

function buildSectionConfirmationList(existingConfirmations = [], updatedEntry) {
  const bySection = new Map();
  for (const sc of existingConfirmations) {
    if (sc && sc.section) {
      bySection.set(sc.section, { ...sc });
    }
  }
  bySection.set(updatedEntry.section, updatedEntry);
  return Array.from(bySection.values());
}

// GET /api/attendance/report?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&day=all|monday|thursday|saturday&batchId=all|1|2|3
router.get('/report', authMiddleware, async (req, res, next) => {
  try {
    const today = getISTDateString();
    const startDate = String(req.query.startDate || today).trim();
    const endDate = String(req.query.endDate || today).trim();
    const dayFilter = String(req.query.day || 'all').trim().toLowerCase();
    const batchFilterRaw = String(req.query.batchId || 'all').trim().toLowerCase();

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(endDate) ||
      !getDayFromDateString(startDate) ||
      !getDayFromDateString(endDate)
    ) {
      return res.status(400).json({ message: 'startDate and endDate must be valid dates formatted as YYYY-MM-DD.' });
    }
    if (startDate > endDate) {
      return res.status(400).json({ message: 'Start Date cannot be after End Date.' });
    }
    if (dayFilter !== 'all' && !VALID_DAYS.has(dayFilter)) {
      return res.status(400).json({ message: 'Invalid day filter. Use all, monday, thursday, or saturday.' });
    }

    let batchIdNum = null;
    if (batchFilterRaw !== 'all') {
      batchIdNum = Number(batchFilterRaw);
      if (![1, 2, 3].includes(batchIdNum)) {
        return res.status(400).json({ message: 'Invalid batchId filter. Use all, 1, 2, or 3.' });
      }
    }

    const studentQuery = {};
    if (batchIdNum) {
      studentQuery.batchId = batchIdNum;
    }
    if (dayFilter !== 'all') {
      const daySections = getSectionsForDay(dayFilter).map((s) => s.section);
      studentQuery.section = { $in: daySections };
    }

    // Include ONLY submitted/historical sessions within [startDate, min(endDate, today)] inclusive.
    // Exclude future dates and unsubmitted draft sessions.
    const effectiveEndDate = endDate > today ? today : endDate;
    const hasSearchableRange = startDate <= effectiveEndDate;
    const attendanceQuery = {
      date: { $gte: startDate, $lte: effectiveEndDate },
      status: { $ne: 'draft' },
    };
    if (dayFilter !== 'all') {
      attendanceQuery.dayKey = dayFilter;
    }

    const [students, attendanceDocs] = await Promise.all([
      Student.find(studentQuery).lean(),
      hasSearchableRange ? AttendanceRecord.find(attendanceQuery).lean() : Promise.resolve([]),
    ]);

    const filteredStudentIds = new Set(students.map((st) => st._id.toString()));

    // Deduplicate per (studentId, date): day-scoped records supersede legacy batch records,
    // and newer updatedAt wins ties on the same date.
    const statusByStudentDate = new Map();
    const matchedDates = new Set();

    for (const doc of attendanceDocs) {
      if (!doc.date) continue;
      if (doc.date < startDate || doc.date > effectiveEndDate) continue;
      if (doc.status === 'draft') continue;
      if (dayFilter !== 'all' && doc.dayKey && doc.dayKey !== dayFilter) continue;

      const isDayRecord = doc.batchId === undefined || doc.batchId === null;
      const updatedAt = new Date(doc.updatedAt || 0).getTime();

      for (const rec of doc.records || []) {
        if (!rec.studentId) continue;
        // Only explicit Present/Absent statuses affect the attendance percentage
        if (rec.status !== 'Present' && rec.status !== 'Absent') continue;

        const sid = rec.studentId.toString();
        if (!filteredStudentIds.has(sid)) continue;

        matchedDates.add(doc.date);
        const key = `${sid}|${doc.date}`;
        const prev = statusByStudentDate.get(key);

        if (
          !prev ||
          (isDayRecord && !prev.isDayRecord) ||
          (isDayRecord === prev.isDayRecord && updatedAt >= prev.updatedAt)
        ) {
          statusByStudentDate.set(key, {
            studentId: sid,
            status: rec.status,
            isDayRecord,
            updatedAt,
          });
        }
      }
    }

    const statsByStudentId = new Map();
    for (const entry of statusByStudentDate.values()) {
      if (!statsByStudentId.has(entry.studentId)) {
        statsByStudentId.set(entry.studentId, { present: 0, absent: 0, totalSessions: 0 });
      }
      const counts = statsByStudentId.get(entry.studentId);
      counts.totalSessions += 1;
      if (entry.status === 'Present') {
        counts.present += 1;
      } else if (entry.status === 'Absent') {
        counts.absent += 1;
      }
    }

    const rows = students.map((st) => {
      const sid = st._id.toString();
      const batchId = st.batchId || getBatchIdForSection(st.section);
      const batchName = getBatchName(batchId, st.section);
      const counts = statsByStudentId.get(sid) || { present: 0, absent: 0, totalSessions: 0 };
      // Attendance Percentage = (Total Attended in Range / Total Conducted in Range) * 100.
      // Defaults safely to 0.00% when no finalized classes were conducted in the selected range.
      const rawPct =
        counts.totalSessions > 0 ? (counts.present / counts.totalSessions) * 100 : 0;
      const pctNum = Number.isFinite(rawPct) ? rawPct : 0;

      return {
        studentId: sid,
        regNo: st.regNo,
        name: st.name || '',
        batchId,
        batchName,
        present: counts.present,
        absent: counts.absent,
        totalSessions: counts.totalSessions,
        percentageValue: Number(pctNum.toFixed(2)),
        attendancePercentage: `${pctNum.toFixed(2)}%`,
      };
    });

    rows.sort((a, b) => {
      const batchCmp = a.batchName.localeCompare(b.batchName, undefined, { numeric: true });
      if (batchCmp !== 0) return batchCmp;
      return a.regNo.localeCompare(b.regNo, undefined, { numeric: true });
    });

    const sortedDates = Array.from(matchedDates).sort();

    return res.json({
      startDate,
      endDate,
      effectiveEndDate,
      baselineDate: sortedDates[0] || null,
      calculationScope: 'date_range_inclusive',
      day: dayFilter,
      batchId: batchFilterRaw,
      totalStudents: rows.length,
      sessionsMatched: sortedDates.length,
      conductedDates: sortedDates,
      rows,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/attendance/:target/history — recent submitted sessions
router.get('/:target/history', authMiddleware, async (req, res, next) => {
  try {
    const scope = resolveScope(req.params.target);
    if (!scope) {
      return res.status(400).json({ message: 'Invalid target. Use monday, thursday, saturday, or batch 1-3.' });
    }

    const query =
      scope.type === 'day'
        ? { dayKey: scope.dayKey, status: { $ne: 'draft' } }
        : { batchId: scope.batchId, status: { $ne: 'draft' } };
    const sessions = await AttendanceRecord.find(query).sort({ date: -1 }).limit(30).lean();

    const history = sessions.map((s) => {
      const counts = summarizeRecords(s.records || []);
      return {
        _id: s._id,
        date: s.date,
        day: s.day,
        dayKey: s.dayKey,
        topic: s.topic,
        status: s.status || 'submitted',
        ...counts,
        updatedAt: s.updatedAt,
      };
    });

    return res.json({ history });
  } catch (err) {
    return next(err);
  }
});

// GET /api/attendance/:target?date=YYYY-MM-DD — fetch saved draft or submitted attendance
router.get('/:target', authMiddleware, async (req, res, next) => {
  try {
    const scope = resolveScope(req.params.target);
    if (!scope) {
      return res.status(400).json({ message: 'Invalid target. Use monday, thursday, saturday, or batch 1-3.' });
    }

    const date = String(req.query.date || getISTDateString()).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ message: 'Date must be formatted as YYYY-MM-DD.' });
    }

    const record = await AttendanceRecord.findOne(buildScopeFilter(scope, date)).lean();
    const fallbackDayLabel =
      scope.type === 'day'
        ? getDayAllocation(scope.dayKey)?.dayLabel || getDayFromDateString(date)
        : getDayFromDateString(date);

    if (!record) {
      return res.json({
        exists: false,
        dayKey: scope.dayKey || null,
        batchId: scope.batchId || null,
        date,
        day: fallbackDayLabel,
        topic: '',
        status: 'draft',
        isLegacySubmitted: false,
        records: [],
        sectionConfirmations: [],
        auditLog: [],
        submittedAt: null,
        lastEditedAt: null,
        lastEditedBy: null,
        lastEditedByName: '',
        editCount: 0,
        updatedAt: null,
        todayIST: getISTWeekdayInfo(),
      });
    }

    const legacy = !record.status;
    return res.json({
      exists: true,
      _id: record._id,
      dayKey: record.dayKey || null,
      batchId: record.batchId || null,
      date: record.date,
      day: record.day || fallbackDayLabel,
      topic: record.topic || '',
      status: record.status || 'submitted',
      isLegacySubmitted: legacy,
      records: record.records || [],
      sectionConfirmations: record.sectionConfirmations || [],
      auditLog: record.auditLog || [],
      submittedAt: record.submittedAt || (legacy ? record.updatedAt : null),
      lastEditedAt: record.lastEditedAt || null,
      lastEditedBy: record.lastEditedBy || null,
      lastEditedByName: record.lastEditedByName || '',
      editCount: record.editCount || 0,
      updatedAt: record.updatedAt,
      todayIST: getISTWeekdayInfo(),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/attendance/:target/draft — save/merge unconfirmed draft updates idempotently
router.post('/:target/draft', authMiddleware, async (req, res, next) => {
  try {
    const scope = resolveScope(req.params.target);
    if (!scope || scope.type !== 'day') {
      return res.status(400).json({
        message: 'Draft saving requires a valid scheduled day (monday, thursday, or saturday).',
      });
    }

    const date = String(req.body.date || getISTDateString()).trim();
    const access = validateDayAccess(scope.dayKey, date);
    if (!access.allowed) {
      return res.status(403).json(access);
    }

    const alloc = getDayAllocation(scope.dayKey);
    const day = String(req.body.day || alloc.dayLabel).trim();
    const topic =
      req.body.topic !== undefined ? String(req.body.topic || '').trim() : undefined;
    const rawUpdates = Array.isArray(req.body.updates)
      ? req.body.updates
      : Array.isArray(req.body.records)
      ? req.body.records
      : [];

    const filter = buildScopeFilter(scope, date);
    const [existingDoc, rosterStudents] = await Promise.all([
      AttendanceRecord.findOne(filter).lean(),
      Student.find({ batchId: { $in: alloc.batchIds } }).lean(),
    ]);

    if (isLegacySubmitted(existingDoc)) {
      return res.status(409).json({
        code: 'SESSION_ALREADY_SUBMITTED',
        message: `Attendance for ${alloc.dayLabel} (${date}) has already been submitted and cannot be modified as a draft.`,
      });
    }

    const rosterById = new Map(rosterStudents.map((st) => [st._id.toString(), st]));
    const roomMap = getRoomMapForDay(scope.dayKey);
    const lockedSections = buildConfirmedSectionSet(existingDoc?.sectionConfirmations);

    const merged = mergeRecordsByTimestamp(existingDoc?.records || [], rawUpdates, {
      lockedSections,
      rosterById,
      roomMap,
    });

    const nextTopic = topic !== undefined ? topic : existingDoc?.topic || '';

    const saved = await AttendanceRecord.findOneAndUpdate(
      filter,
      {
        $set: {
          dayKey: scope.dayKey,
          date,
          day,
          topic: nextTopic,
          status: 'draft',
          records: merged.records,
          sectionConfirmations: existingDoc?.sectionConfirmations || [],
          auditLog: existingDoc?.auditLog || [],
          updatedBy: req.user.userId,
        },
      },
      { new: true, upsert: true, runValidators: true }
    ).lean();

    const responsePayload = {
      message: 'Draft saved.',
      dayKey: saved.dayKey,
      date: saved.date,
      status: saved.status,
      topic: saved.topic || '',
      appliedCount: merged.appliedCount,
      ignoredStaleCount: merged.ignoredStaleCount,
      blockedSections: merged.blockedSections,
      records: saved.records || [],
      sectionConfirmations: saved.sectionConfirmations || [],
      updatedAt: saved.updatedAt,
    };

    if (merged.blockedSections.length > 0 && merged.appliedCount === 0 && rawUpdates.length > 0) {
      return res.status(409).json({
        ...responsePayload,
        code: 'SECTION_CONFIRMED',
        message: `Section ${merged.blockedSections.join(', ')} is already confirmed. Reopen it to edit attendance.`,
      });
    }

    return res.json(responsePayload);
  } catch (err) {
    return next(err);
  }
});

// POST /api/attendance/:target/sections/:section/confirm — Stage 2: confirm one section
router.post('/:target/sections/:section/confirm', authMiddleware, async (req, res, next) => {
  try {
    const scope = resolveScope(req.params.target);
    if (!scope || scope.type !== 'day') {
      return res.status(400).json({
        message: 'Section confirmation requires a valid scheduled day (monday, thursday, or saturday).',
      });
    }

    const section = decodeURIComponent(String(req.params.section || '')).trim();
    const daySections = getSectionsForDay(scope.dayKey);
    const sectionMeta = daySections.find((s) => s.section === section);
    if (!sectionMeta) {
      return res.status(400).json({
        message: `Section "${section}" is not scheduled for ${scope.dayKey}.`,
      });
    }

    const date = String(req.body.date || getISTDateString()).trim();
    const access = validateDayAccess(scope.dayKey, date);
    if (!access.allowed) {
      return res.status(403).json(access);
    }

    const alloc = getDayAllocation(scope.dayKey);
    const filter = buildScopeFilter(scope, date);
    const [existingDoc, sectionStudents] = await Promise.all([
      AttendanceRecord.findOne(filter).lean(),
      Student.find({ batchId: { $in: alloc.batchIds }, section })
        .sort({ regNo: 1 })
        .lean(),
    ]);

    if (isLegacySubmitted(existingDoc)) {
      return res.status(409).json({
        code: 'SESSION_ALREADY_SUBMITTED',
        message: `Attendance for ${alloc.dayLabel} (${date}) has already been submitted.`,
      });
    }

    if (sectionStudents.length === 0) {
      return res.status(400).json({
        message: `Section ${section} has no students to confirm.`,
      });
    }

    const rosterById = new Map(sectionStudents.map((st) => [st._id.toString(), st]));
    const roomMap = getRoomMapForDay(scope.dayKey);
    const incomingUpdates = Array.isArray(req.body.records)
      ? req.body.records.filter((r) => r && String(r.section || section).trim() === section)
      : [];

    // Do not block this section while merging its own final updates
    const otherLocked = buildConfirmedSectionSet(existingDoc?.sectionConfirmations);
    otherLocked.delete(section);

    const merged = mergeRecordsByTimestamp(existingDoc?.records || [], incomingUpdates, {
      lockedSections: otherLocked,
      rosterById,
      roomMap,
    });

    const unmarkedStudents = [];
    let present = 0;
    let absent = 0;

    for (const st of sectionStudents) {
      const sid = st._id.toString();
      const entry = merged.recordMap.get(sid);
      if (!entry || !VALID_SUBMIT_STATUSES.has(entry.status)) {
        unmarkedStudents.push({
          studentId: sid,
          regNo: st.regNo,
          name: st.name || '',
          section: st.section,
          batchId: st.batchId,
          batchName: getBatchName(st.batchId, st.section),
          room: sectionMeta.room || '',
        });
      } else if (entry.status === 'Present') {
        present += 1;
      } else {
        absent += 1;
      }
    }

    if (unmarkedStudents.length > 0) {
      return res.status(400).json({
        code: 'SECTION_INCOMPLETE',
        message: 'Attendance incomplete. Please mark all students Present or Absent before confirming this section.',
        unmarkedCount: unmarkedStudents.length,
        unmarkedStudents,
      });
    }

    const existingConfirm = (existingDoc?.sectionConfirmations || []).find(
      (sc) => sc.section === section
    );
    const now = new Date();
    const confirmationEntry = {
      section,
      batchId: sectionMeta.batchId,
      room: sectionMeta.room || '',
      status: 'confirmed',
      confirmedAt: now,
      confirmedBy: req.user.userId,
      reopenedAt: existingConfirm?.reopenedAt,
      reopenedBy: existingConfirm?.reopenedBy,
      reopenCount: existingConfirm?.reopenCount || 0,
      reopenReason: existingConfirm?.reopenReason || '',
      total: sectionStudents.length,
      present,
      absent,
    };

    const nextConfirmations = buildSectionConfirmationList(
      existingDoc?.sectionConfirmations || [],
      confirmationEntry
    );

    const nextAuditLog = [
      ...(existingDoc?.auditLog || []),
      {
        action: 'section_confirmed',
        section,
        note: `${present} Present, ${absent} Absent (${sectionStudents.length} total)`,
        by: req.user.userId,
        at: now,
      },
    ];

    const saved = await AttendanceRecord.findOneAndUpdate(
      filter,
      {
        $set: {
          dayKey: scope.dayKey,
          date,
          day: String(req.body.day || alloc.dayLabel).trim(),
          topic:
            req.body.topic !== undefined
              ? String(req.body.topic || '').trim()
              : existingDoc?.topic || '',
          status: 'draft',
          records: merged.records,
          sectionConfirmations: nextConfirmations,
          auditLog: nextAuditLog,
          updatedBy: req.user.userId,
        },
      },
      { new: true, upsert: true, runValidators: true }
    ).lean();

    return res.json({
      message: `Section ${section} attendance confirmed (${present} Present, ${absent} Absent).`,
      section,
      confirmation: confirmationEntry,
      sectionConfirmations: saved.sectionConfirmations || [],
      records: saved.records || [],
      auditLog: saved.auditLog || [],
      updatedAt: saved.updatedAt,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/attendance/:target/sections/:section/reopen — controlled edit/reopen of confirmed section
router.post('/:target/sections/:section/reopen', authMiddleware, async (req, res, next) => {
  try {
    const scope = resolveScope(req.params.target);
    if (!scope || scope.type !== 'day') {
      return res.status(400).json({
        message: 'Section reopen requires a valid scheduled day (monday, thursday, or saturday).',
      });
    }

    const section = decodeURIComponent(String(req.params.section || '')).trim();
    const daySections = getSectionsForDay(scope.dayKey);
    const sectionMeta = daySections.find((s) => s.section === section);
    if (!sectionMeta) {
      return res.status(400).json({
        message: `Section "${section}" is not scheduled for ${scope.dayKey}.`,
      });
    }

    const date = String(req.body.date || getISTDateString()).trim();
    const access = validateDayAccess(scope.dayKey, date);
    if (!access.allowed) {
      return res.status(403).json(access);
    }

    const reason = String(req.body.reason || '').trim().slice(0, 300);
    const filter = buildScopeFilter(scope, date);
    const existingDoc = await AttendanceRecord.findOne(filter).lean();

    if (!existingDoc) {
      return res.status(404).json({ message: 'No attendance draft found for this date.' });
    }
    if (isLegacySubmitted(existingDoc)) {
      return res.status(409).json({
        code: 'SESSION_ALREADY_SUBMITTED',
        message: 'Attendance for this session has already been finally submitted and cannot be reopened.',
      });
    }

    const existingConfirm = (existingDoc.sectionConfirmations || []).find(
      (sc) => sc.section === section
    );
    if (!existingConfirm || existingConfirm.status !== 'confirmed') {
      return res.json({
        message: `Section ${section} is already open for editing.`,
        section,
        sectionConfirmations: existingDoc.sectionConfirmations || [],
      });
    }

    const now = new Date();
    const updatedConfirm = {
      ...existingConfirm,
      status: 'pending',
      reopenedAt: now,
      reopenedBy: req.user.userId,
      reopenCount: (existingConfirm.reopenCount || 0) + 1,
      reopenReason: reason,
    };

    const nextConfirmations = buildSectionConfirmationList(
      existingDoc.sectionConfirmations || [],
      updatedConfirm
    );
    const nextAuditLog = [
      ...(existingDoc.auditLog || []),
      {
        action: 'section_reopened',
        section,
        note: reason || 'Reopened for attendance correction',
        by: req.user.userId,
        at: now,
      },
    ];

    const saved = await AttendanceRecord.findOneAndUpdate(
      filter,
      {
        $set: {
          sectionConfirmations: nextConfirmations,
          auditLog: nextAuditLog,
          updatedBy: req.user.userId,
        },
      },
      { new: true, runValidators: true }
    ).lean();

    return res.json({
      message: `Section ${section} reopened for editing. Remember to confirm it again after making changes.`,
      section,
      confirmation: updatedConfirm,
      sectionConfirmations: saved.sectionConfirmations || [],
      auditLog: saved.auditLog || [],
      updatedAt: saved.updatedAt,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/attendance/:target — Stage 3: final attendance submission
router.post('/:target', authMiddleware, async (req, res, next) => {
  try {
    const scope = resolveScope(req.params.target);
    if (!scope) {
      return res.status(400).json({ message: 'Invalid target. Use monday, thursday, saturday, or batch 1-3.' });
    }

    const date = String(req.body.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !getDayFromDateString(date)) {
      return res.status(400).json({ message: 'A valid date (YYYY-MM-DD) is required.' });
    }

    // Strict IST day-wise access guard for day-scoped submissions
    if (scope.type === 'day') {
      const access = validateDayAccess(scope.dayKey, date);
      if (!access.allowed) {
        return res.status(403).json(access);
      }
    }

    const filter = buildScopeFilter(scope, date);
    const existingDoc = await AttendanceRecord.findOne(filter).lean();

    if (isLegacySubmitted(existingDoc)) {
      return res.status(409).json({
        code: 'ALREADY_SUBMITTED',
        message: `Attendance for ${existingDoc.day || scope.dayKey || `Batch ${scope.batchId}`} (${date}) has already been submitted.`,
      });
    }

    const defaultDayLabel =
      scope.type === 'day'
        ? getDayAllocation(scope.dayKey)?.dayLabel || getDayFromDateString(date)
        : getDayFromDateString(date);

    const day = String(req.body.day || defaultDayLabel).trim();
    const topic =
      req.body.topic !== undefined
        ? String(req.body.topic || '').trim()
        : existingDoc?.topic || '';
    const rawRecords = Array.isArray(req.body.records) ? req.body.records : [];

    const rosterFilter =
      scope.type === 'day'
        ? { batchId: { $in: getDayAllocation(scope.dayKey).batchIds } }
        : { batchId: scope.batchId };
    const roomMap = scope.type === 'day' ? getRoomMapForDay(scope.dayKey) : new Map();

    const rosterStudents = await Student.find(rosterFilter)
      .sort({ batchId: 1, regNo: 1 })
      .lean();
    rosterStudents.sort((a, b) => {
      if ((a.batchId || 0) !== (b.batchId || 0)) return (a.batchId || 0) - (b.batchId || 0);
      const secCmp = String(a.section || '').localeCompare(String(b.section || ''), undefined, {
        numeric: true,
      });
      if (secCmp !== 0) return secCmp;
      return String(a.regNo || '').localeCompare(String(b.regNo || ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    });

    const rosterById = new Map(rosterStudents.map((st) => [st._id.toString(), st]));
    const merged = mergeRecordsByTimestamp(existingDoc?.records || [], rawRecords, {
      rosterById,
      roomMap,
    });

    // If day-scoped, require all non-empty sections to be confirmed before final submit
    if (scope.type === 'day') {
      const confirmedSet = buildConfirmedSectionSet(existingDoc?.sectionConfirmations);
      const nonEmptySections = Array.from(new Set(rosterStudents.map((st) => st.section)));
      const pendingSections = nonEmptySections.filter((sec) => !confirmedSet.has(sec));
      if (pendingSections.length > 0 && req.body.requireSectionConfirmations !== false) {
        return res.status(400).json({
          code: 'SECTIONS_PENDING',
          message: `Cannot submit yet: ${pendingSections.length} ${
            pendingSections.length === 1 ? 'section is' : 'sections are'
          } not confirmed (${pendingSections.join(', ')}). Please confirm every section before final submission.`,
          pendingSections,
        });
      }
    }

    if (rosterStudents.length === 0 && merged.records.length === 0) {
      return res.status(400).json({
        message: 'Cannot submit attendance without any student records.',
        unmarkedCount: 0,
        unmarkedStudents: [],
      });
    }

    const unmarkedStudents = [];
    const seenUnmarkedIds = new Set();
    const records = [];
    const savedStudentIds = new Set();

    for (const st of rosterStudents) {
      const sid = st._id.toString();
      const submitted = merged.recordMap.get(sid);
      const batchId = st.batchId || getBatchIdForSection(st.section);
      const batchName = getBatchName(batchId, st.section);
      const room = submitted?.room || roomMap.get(st.section) || '';

      if (!submitted || !VALID_SUBMIT_STATUSES.has(submitted.status)) {
        if (!seenUnmarkedIds.has(sid)) {
          seenUnmarkedIds.add(sid);
          unmarkedStudents.push({
            studentId: sid,
            regNo: String(st.regNo || '').trim().toUpperCase(),
            name: String(st.name || '').trim(),
            section: String(st.section || '').trim(),
            batchId: [1, 2, 3].includes(batchId) ? batchId : undefined,
            batchName,
            room,
          });
        }
      } else {
        savedStudentIds.add(sid);
        records.push({
          studentId: st._id,
          regNo: String(st.regNo || submitted.regNo).trim().toUpperCase(),
          name: String(st.name ?? submitted.name ?? '').trim(),
          section: String(st.section || submitted.section).trim(),
          batchId: [1, 2, 3].includes(batchId) ? batchId : submitted.batchId,
          batchName,
          room,
          status: submitted.status,
          clientUpdatedAt: submitted.clientUpdatedAt || Date.now(),
          updatedAt: new Date(),
        });
      }
    }

    const invalidEntries = [];
    // Only validate leftover entries when the roster itself is empty; otherwise ignore
    // stale/orphaned entries from previously deleted or replaced students in old drafts.
    if (rosterStudents.length === 0) {
      for (const [sid, submitted] of merged.recordMap.entries()) {
        if (savedStudentIds.has(sid) || seenUnmarkedIds.has(sid)) continue;
        if (!VALID_SUBMIT_STATUSES.has(submitted.status)) {
          seenUnmarkedIds.add(sid);
          invalidEntries.push({
            studentId: sid,
            regNo: submitted.regNo,
            name: submitted.name,
            section: submitted.section,
            batchId: submitted.batchId,
            batchName: submitted.batchName,
            room: submitted.room,
          });
        } else {
          savedStudentIds.add(sid);
          records.push(submitted);
        }
      }
    }

    const allUnmarked = [...unmarkedStudents, ...invalidEntries];
    if (allUnmarked.length > 0) {
      const count = allUnmarked.length;
      return res.status(400).json({
        code: 'ATTENDANCE_INCOMPLETE',
        message: `Attendance incomplete: ${count} ${count === 1 ? 'student is' : 'students are'} not marked. Please mark every student Present or Absent before submitting.`,
        unmarkedCount: count,
        unmarkedStudents: allUnmarked,
      });
    }

    if (records.length === 0) {
      return res.status(400).json({
        message: 'Cannot submit attendance without any valid Present or Absent student records.',
        unmarkedCount: 0,
        unmarkedStudents: [],
      });
    }

    const now = new Date();
    const summaryCounts = summarizeRecords(records);
    const nextAuditLog = [
      ...(existingDoc?.auditLog || []),
      {
        action: 'session_submitted',
        section: 'ALL',
        note: `${summaryCounts.present} Present, ${summaryCounts.absent} Absent (${summaryCounts.total} total)`,
        by: req.user.userId,
        at: now,
      },
    ];

    const updateFields =
      scope.type === 'day'
        ? {
            dayKey: scope.dayKey,
            date,
            day,
            topic,
            status: 'submitted',
            records,
            sectionConfirmations: existingDoc?.sectionConfirmations || [],
            auditLog: nextAuditLog,
            submittedAt: now,
            submittedBy: req.user.userId,
            updatedBy: req.user.userId,
          }
        : {
            batchId: scope.batchId,
            date,
            day,
            topic,
            status: 'submitted',
            records,
            auditLog: nextAuditLog,
            submittedAt: now,
            submittedBy: req.user.userId,
            updatedBy: req.user.userId,
          };

    // Guard against concurrent duplicate submission atomically
    const atomicFilter = existingDoc
      ? { _id: existingDoc._id, status: 'draft' }
      : filter;

    const saved = await AttendanceRecord.findOneAndUpdate(
      atomicFilter,
      { $set: updateFields },
      { new: true, upsert: !existingDoc, runValidators: true }
    ).lean();

    if (!saved) {
      return res.status(409).json({
        code: 'ALREADY_SUBMITTED',
        message: `Attendance for ${day} (${date}) has already been submitted.`,
      });
    }

    return res.json({
      message: `Attendance submitted for ${day} (${date}).`,
      attendance: saved,
      summary: summarizeRecords(saved.records || []),
    });
  } catch (err) {
    if (err && err.code === 11000) {
      return res.status(409).json({
        code: 'ALREADY_SUBMITTED',
        message: 'Attendance for this session has already been submitted.',
      });
    }
    return next(err);
  }
});

// PUT /api/attendance/:target — Edit an already-submitted & locked attendance session in place
router.put('/:target', authMiddleware, requireCoordinator, async (req, res, next) => {
  try {
    const scope = resolveScope(req.params.target);
    if (!scope) {
      return res.status(400).json({ message: 'Invalid target. Use monday, thursday, saturday, or batch 1-3.' });
    }

    const date = String(req.body.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !getDayFromDateString(date)) {
      return res.status(400).json({ message: 'A valid date (YYYY-MM-DD) is required.' });
    }

    if (scope.type === 'day') {
      const access = validateDayAccess(scope.dayKey, date);
      if (!access.allowed) {
        return res.status(403).json(access);
      }
    }

    const filter = buildScopeFilter(scope, date);
    const existingDoc = await AttendanceRecord.findOne(filter).lean();

    if (!existingDoc) {
      return res.status(404).json({
        code: 'SESSION_NOT_FOUND',
        message: `No submitted attendance record found for ${scope.dayKey || `Batch ${scope.batchId}`} (${date}).`,
      });
    }

    if (!isLegacySubmitted(existingDoc)) {
      return res.status(409).json({
        code: 'SESSION_NOT_SUBMITTED',
        message: 'Attendance for this session has not been submitted yet. Please use Submit Attendance instead.',
      });
    }

    const incomingRecords = Array.isArray(req.body.records) ? req.body.records : null;
    if (!incomingRecords || incomingRecords.length === 0) {
      return res.status(400).json({
        message: 'Updated attendance records are required.',
      });
    }

    const rosterFilter =
      scope.type === 'day'
        ? { batchId: { $in: getDayAllocation(scope.dayKey).batchIds } }
        : { batchId: scope.batchId };
    const roomMap = scope.type === 'day' ? getRoomMapForDay(scope.dayKey) : new Map();

    const rosterStudents = await Student.find(rosterFilter)
      .sort({ batchId: 1, regNo: 1 })
      .lean();
    rosterStudents.sort((a, b) => {
      if ((a.batchId || 0) !== (b.batchId || 0)) return (a.batchId || 0) - (b.batchId || 0);
      const secCmp = String(a.section || '').localeCompare(String(b.section || ''), undefined, {
        numeric: true,
      });
      if (secCmp !== 0) return secCmp;
      return String(a.regNo || '').localeCompare(String(b.regNo || ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    });

    // Validate incoming statuses and build lookup map
    const existingByStudentId = new Map();
    for (const rec of existingDoc.records || []) {
      if (!rec || !rec.studentId) continue;
      existingByStudentId.set(rec.studentId.toString(), rec);
    }

    const incomingByStudentId = new Map();
    for (const raw of incomingRecords) {
      if (!raw || !raw.studentId) continue;
      const sid = String(raw.studentId).trim();
      if (!sid) continue;
      const status = typeof raw.status === 'string' ? raw.status.trim() : '';
      if (!VALID_SUBMIT_STATUSES.has(status)) {
        return res.status(400).json({
          code: 'INVALID_STATUS',
          message: `Invalid attendance status "${status || 'empty'}" for student ${raw.regNo || sid}. Use Present or Absent.`,
        });
      }
      incomingByStudentId.set(sid, { ...raw, status });
    }

    const now = new Date();
    const unmarkedStudents = [];
    const updatedRecords = [];
    let changedCount = 0;

    if (rosterStudents.length > 0) {
      for (const st of rosterStudents) {
        const sid = st._id.toString();
        const prev = existingByStudentId.get(sid);
        const incoming = incomingByStudentId.get(sid);
        const resolvedStatus = incoming?.status || prev?.status || '';
        const batchId = st.batchId || getBatchIdForSection(st.section);
        const batchName = getBatchName(batchId, st.section);
        const room = incoming?.room || prev?.room || roomMap.get(st.section) || '';

        if (!VALID_SUBMIT_STATUSES.has(resolvedStatus)) {
          unmarkedStudents.push({
            studentId: sid,
            regNo: String(st.regNo || '').trim().toUpperCase(),
            name: String(st.name || '').trim(),
            section: String(st.section || '').trim(),
            batchId: [1, 2, 3].includes(batchId) ? batchId : undefined,
            batchName,
            room,
          });
          continue;
        }

        if (prev && prev.status !== resolvedStatus) {
          changedCount += 1;
        } else if (!prev) {
          changedCount += 1;
        }

        updatedRecords.push({
          studentId: st._id,
          regNo: String(st.regNo || prev?.regNo || '').trim().toUpperCase(),
          name: String(st.name ?? prev?.name ?? '').trim(),
          section: String(st.section || prev?.section || '').trim(),
          batchId: [1, 2, 3].includes(batchId) ? batchId : prev?.batchId,
          batchName,
          room,
          status: resolvedStatus,
          clientUpdatedAt: Number(incoming?.clientUpdatedAt) || now.getTime(),
          updatedAt: now,
        });
      }
    } else {
      for (const [sid, incoming] of incomingByStudentId.entries()) {
        const prev = existingByStudentId.get(sid);
        if (!prev || prev.status !== incoming.status) {
          changedCount += 1;
        }
        updatedRecords.push(buildNormalizedEntry(incoming, prev || {}));
      }
    }

    if (unmarkedStudents.length > 0) {
      const count = unmarkedStudents.length;
      return res.status(400).json({
        code: 'ATTENDANCE_INCOMPLETE',
        message: `Attendance incomplete: ${count} ${count === 1 ? 'student is' : 'students are'} unmarked. Please mark every student Present or Absent before saving changes.`,
        unmarkedCount: count,
        unmarkedStudents,
      });
    }

    if (updatedRecords.length === 0) {
      return res.status(400).json({
        message: 'Cannot save empty attendance records.',
      });
    }

    // Keep section confirmation counts aligned with updated records while preserving original timestamps
    const sectionTotalsMap = new Map();
    for (const rec of updatedRecords) {
      if (!sectionTotalsMap.has(rec.section)) {
        sectionTotalsMap.set(rec.section, {
          total: 0,
          present: 0,
          absent: 0,
          batchId: rec.batchId,
          room: rec.room || '',
        });
      }
      const bucket = sectionTotalsMap.get(rec.section);
      bucket.total += 1;
      if (rec.status === 'Present') bucket.present += 1;
      else if (rec.status === 'Absent') bucket.absent += 1;
    }

    const existingConfirmBySection = new Map();
    for (const sc of existingDoc.sectionConfirmations || []) {
      if (sc && sc.section) existingConfirmBySection.set(sc.section, { ...sc });
    }

    const nextConfirmations = Array.from(sectionTotalsMap.entries()).map(([section, counts]) => {
      const prevConfirm = existingConfirmBySection.get(section);
      if (prevConfirm) {
        return {
          ...prevConfirm,
          total: counts.total,
          present: counts.present,
          absent: counts.absent,
          status: 'confirmed',
        };
      }
      return {
        section,
        batchId: counts.batchId,
        room: counts.room,
        status: 'confirmed',
        confirmedAt: existingDoc.submittedAt || existingDoc.updatedAt || now,
        confirmedBy: existingDoc.submittedBy || req.user.userId,
        reopenCount: 0,
        reopenReason: '',
        total: counts.total,
        present: counts.present,
        absent: counts.absent,
      };
    });

    const summaryCounts = summarizeRecords(updatedRecords);
    const nextTopic =
      req.body.topic !== undefined
        ? String(req.body.topic || '').trim()
        : existingDoc.topic || '';
    const editorName = String(req.user.name || req.user.email || 'Coordinator').trim();

    const nextAuditLog = [
      ...(existingDoc.auditLog || []),
      {
        action: 'session_edited',
        section: 'ALL',
        note: `Updated ${changedCount} ${changedCount === 1 ? 'student' : 'students'} by ${editorName}: ${summaryCounts.present} Present, ${summaryCounts.absent} Absent (${summaryCounts.total} total)`,
        by: req.user.userId,
        at: now,
      },
    ];

    const saved = await AttendanceRecord.findOneAndUpdate(
      { _id: existingDoc._id, status: { $ne: 'draft' } },
      {
        $set: {
          topic: nextTopic,
          status: 'submitted',
          records: updatedRecords,
          sectionConfirmations: scope.type === 'day' ? nextConfirmations : existingDoc.sectionConfirmations || [],
          auditLog: nextAuditLog,
          submittedAt: existingDoc.submittedAt || existingDoc.updatedAt || now,
          submittedBy: existingDoc.submittedBy,
          lastEditedAt: now,
          lastEditedBy: req.user.userId,
          lastEditedByName: editorName,
          editCount: (existingDoc.editCount || 0) + 1,
          updatedBy: req.user.userId,
        },
      },
      { new: true, runValidators: true }
    ).lean();

    if (!saved) {
      return res.status(409).json({
        code: 'CONCURRENT_UPDATE',
        message: 'Could not update attendance because the session state changed. Please refresh and try again.',
      });
    }

    return res.json({
      message: 'Attendance updated successfully.',
      attendance: saved,
      summary: summaryCounts,
      changedCount,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
