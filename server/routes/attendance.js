const express = require('express');
const AttendanceRecord = require('../models/AttendanceRecord');
const Student = require('../models/Student');
const { authMiddleware } = require('../middleware/auth');
const {
  getDayAllocation,
  getSectionsForDay,
  getBatchIdForSection,
  getBatchName,
} = require('../data/dayAllocations');

const router = express.Router();

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const VALID_DAYS = new Set(['monday', 'thursday', 'saturday']);

function getDayFromDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAYS[dt.getUTCDay()] || '';
}

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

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

// GET /api/attendance/report?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD&day=all|monday|thursday|saturday&batchId=all|1|2|3
router.get('/report', authMiddleware, async (req, res, next) => {
  try {
    const today = getTodayDateString();
    const startDate = String(req.query.startDate || today).trim();
    const endDate = String(req.query.endDate || today).trim();
    const dayFilter = String(req.query.day || 'all').trim().toLowerCase();
    const batchFilterRaw = String(req.query.batchId || 'all').trim().toLowerCase();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return res.status(400).json({ message: 'startDate and endDate must be formatted as YYYY-MM-DD.' });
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

    // Build student filter
    const studentQuery = {};
    if (batchIdNum) {
      studentQuery.batchId = batchIdNum;
    }
    if (dayFilter !== 'all') {
      const daySections = getSectionsForDay(dayFilter).map((s) => s.section);
      studentQuery.section = { $in: daySections };
    }

    // Build attendance query
    const attendanceQuery = {
      date: { $gte: startDate, $lte: endDate },
    };
    if (dayFilter !== 'all') {
      attendanceQuery.dayKey = dayFilter;
    }

    const [students, attendanceDocs] = await Promise.all([
      Student.find(studentQuery).lean(),
      AttendanceRecord.find(attendanceQuery).lean(),
    ]);

    // Track per-student Present & Total Sessions across matching attendance records
    const statsByStudentId = new Map();
    for (const doc of attendanceDocs) {
      const seenInDoc = new Set();
      for (const rec of doc.records || []) {
        if (!rec.studentId) continue;
        const sid = rec.studentId.toString();
        if (seenInDoc.has(sid)) continue;
        seenInDoc.add(sid);

        if (!statsByStudentId.has(sid)) {
          statsByStudentId.set(sid, { present: 0, totalSessions: 0 });
        }
        const entry = statsByStudentId.get(sid);
        if (rec.status === 'Present') {
          entry.present += 1;
          entry.totalSessions += 1;
        } else if (rec.status === 'Absent' || rec.status === 'Unmarked') {
          entry.totalSessions += 1;
        }
      }
    }

    const rows = students.map((st) => {
      const sid = st._id.toString();
      const batchId = st.batchId || getBatchIdForSection(st.section);
      const batchName = getBatchName(batchId, st.section);
      const counts = statsByStudentId.get(sid) || { present: 0, totalSessions: 0 };
      const pctNum =
        counts.totalSessions > 0 ? (counts.present / counts.totalSessions) * 100 : 0;

      return {
        studentId: sid,
        regNo: st.regNo,
        name: st.name || '',
        batchId,
        batchName,
        percentageValue: Number(pctNum.toFixed(2)),
        attendancePercentage: `${pctNum.toFixed(2)}%`,
      };
    });

    // Sort cleanly by Batch Name, then Registration Number
    rows.sort((a, b) => {
      const batchCmp = a.batchName.localeCompare(b.batchName, undefined, { numeric: true });
      if (batchCmp !== 0) return batchCmp;
      return a.regNo.localeCompare(b.regNo, undefined, { numeric: true });
    });

    return res.json({
      startDate,
      endDate,
      day: dayFilter,
      batchId: batchFilterRaw,
      totalStudents: rows.length,
      sessionsMatched: attendanceDocs.length,
      rows,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/attendance/:target/history — recent saved sessions
router.get('/:target/history', authMiddleware, async (req, res, next) => {
  try {
    const scope = resolveScope(req.params.target);
    if (!scope) {
      return res.status(400).json({ message: 'Invalid target. Use monday, thursday, saturday, or batch 1-3.' });
    }

    const query = scope.type === 'day' ? { dayKey: scope.dayKey } : { batchId: scope.batchId };
    const sessions = await AttendanceRecord.find(query).sort({ date: -1 }).limit(30).lean();

    const history = sessions.map((s) => {
      const present = s.records.filter((r) => r.status === 'Present').length;
      const absent = s.records.filter((r) => r.status === 'Absent').length;
      const unmarked = s.records.filter((r) => r.status === 'Unmarked').length;
      return {
        _id: s._id,
        date: s.date,
        day: s.day,
        dayKey: s.dayKey,
        topic: s.topic,
        total: s.records.length,
        present,
        absent,
        unmarked,
        updatedAt: s.updatedAt,
      };
    });

    return res.json({ history });
  } catch (err) {
    return next(err);
  }
});

// GET /api/attendance/:target?date=YYYY-MM-DD — fetch saved attendance for a day/batch & date
router.get('/:target', authMiddleware, async (req, res, next) => {
  try {
    const scope = resolveScope(req.params.target);
    if (!scope) {
      return res.status(400).json({ message: 'Invalid target. Use monday, thursday, saturday, or batch 1-3.' });
    }

    const date = String(req.query.date || getTodayDateString()).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ message: 'Date must be formatted as YYYY-MM-DD.' });
    }

    const query =
      scope.type === 'day'
        ? { dayKey: scope.dayKey, date }
        : { batchId: scope.batchId, date };

    const record = await AttendanceRecord.findOne(query).lean();
    const fallbackDayLabel =
      scope.type === 'day'
        ? getDayAllocation(scope.dayKey)?.dayLabel || getDayFromDate(date)
        : getDayFromDate(date);

    if (!record) {
      return res.json({
        exists: false,
        dayKey: scope.dayKey || null,
        batchId: scope.batchId || null,
        date,
        day: fallbackDayLabel,
        topic: '',
        records: [],
        updatedAt: null,
      });
    }

    return res.json({
      exists: true,
      _id: record._id,
      dayKey: record.dayKey || null,
      batchId: record.batchId || null,
      date: record.date,
      day: record.day || fallbackDayLabel,
      topic: record.topic || '',
      records: record.records || [],
      updatedAt: record.updatedAt,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/attendance/:target — save/upsert attendance records and topic
router.post('/:target', authMiddleware, async (req, res, next) => {
  try {
    const scope = resolveScope(req.params.target);
    if (!scope) {
      return res.status(400).json({ message: 'Invalid target. Use monday, thursday, saturday, or batch 1-3.' });
    }

    const date = String(req.body.date || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ message: 'A valid date (YYYY-MM-DD) is required.' });
    }
    if (date < getTodayDateString()) {
      return res.status(400).json({ message: 'Cannot submit attendance for a past date.' });
    }

    const defaultDayLabel =
      scope.type === 'day'
        ? getDayAllocation(scope.dayKey)?.dayLabel || getDayFromDate(date)
        : getDayFromDate(date);

    const day = String(req.body.day || defaultDayLabel).trim();
    const topic = String(req.body.topic || '').trim();
    const rawRecords = Array.isArray(req.body.records) ? req.body.records : [];

    const allowedStatuses = new Set(['Present', 'Absent', 'Unmarked']);
    const records = rawRecords
      .filter((r) => r && r.studentId && r.regNo && r.section)
      .map((r) => {
        const bId = Number(r.batchId) || getBatchIdForSection(r.section);
        return {
          studentId: r.studentId,
          regNo: String(r.regNo).trim().toUpperCase(),
          name: String(r.name || '').trim(),
          section: String(r.section).trim(),
          batchId: [1, 2, 3].includes(bId) ? bId : undefined,
          batchName: r.batchName || getBatchName(bId, r.section),
          room: String(r.room || '').trim(),
          status: allowedStatuses.has(r.status) ? r.status : 'Unmarked',
        };
      });

    const filter =
      scope.type === 'day'
        ? { dayKey: scope.dayKey, date }
        : { batchId: scope.batchId, date };

    const updateFields =
      scope.type === 'day'
        ? { dayKey: scope.dayKey, date, day, topic, records, updatedBy: req.user.userId }
        : { batchId: scope.batchId, date, day, topic, records, updatedBy: req.user.userId };

    const saved = await AttendanceRecord.findOneAndUpdate(
      filter,
      { $set: updateFields },
      { new: true, upsert: true, runValidators: true }
    ).lean();

    const present = saved.records.filter((r) => r.status === 'Present').length;
    const absent = saved.records.filter((r) => r.status === 'Absent').length;
    const unmarked = saved.records.filter((r) => r.status === 'Unmarked').length;

    return res.json({
      message: `Attendance submitted for ${day} (${date}).`,
      attendance: saved,
      summary: { total: saved.records.length, present, absent, unmarked },
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
