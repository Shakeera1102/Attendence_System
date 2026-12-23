const express = require('express');
const Student = require('../models/Student');
const { authMiddleware } = require('../middleware/auth');
const {
  BATCH_SECTIONS,
  BATCH_NAMES,
  DAY_ALLOCATIONS,
  getDayAllocation,
  getSectionsForDay,
  getBatchIdForSection,
  getBatchName,
} = require('../data/dayAllocations');
const { getISTWeekdayInfo } = require('../utils/timezone');

const router = express.Router();

async function buildScheduleSummary() {
  const [batchCountsAgg, sectionCountsAgg] = await Promise.all([
    Student.aggregate([{ $group: { _id: '$batchId', count: { $sum: 1 } } }]),
    Student.aggregate([{ $group: { _id: '$section', count: { $sum: 1 } } }]),
  ]);

  const batchCountMap = new Map(batchCountsAgg.map((b) => [b._id, b.count]));
  const sectionCountMap = new Map(sectionCountsAgg.map((s) => [s._id, s.count]));

  const batches = [1, 2, 3].map((bId) => ({
    batchId: bId,
    batchName: BATCH_NAMES[bId],
    sections: BATCH_SECTIONS[bId] || [],
    studentCount: batchCountMap.get(bId) || 0,
  }));

  const totalStudents = batches.reduce((sum, b) => sum + b.studentCount, 0);
  const totalSections = new Set(batches.flatMap((b) => b.sections)).size;

  const days = ['monday', 'thursday', 'saturday'].map((key) => {
    const alloc = DAY_ALLOCATIONS[key];
    const dayBatches = alloc.batchIds.map((bId) => ({
      batchId: bId,
      batchName: BATCH_NAMES[bId],
      sections: BATCH_SECTIONS[bId] || [],
      studentCount: batchCountMap.get(bId) || 0,
    }));

    const dayTotal = dayBatches.reduce((sum, b) => sum + b.studentCount, 0);
    const allSections = dayBatches.flatMap((b) => b.sections);

    const sectionCounts = {};
    for (const sec of allSections) {
      sectionCounts[sec] = sectionCountMap.get(sec) || 0;
    }

    return {
      dayKey: alloc.dayKey,
      dayLabel: alloc.dayLabel,
      batchIds: alloc.batchIds,
      batchLabel: alloc.batchLabel,
      time: alloc.time,
      subtitle: alloc.subtitle,
      batches: dayBatches,
      rooms: alloc.rooms,
      sections: allSections,
      sectionCounts,
      totalStudents: dayTotal,
    };
  });

  return { totalStudents, totalSections, batches, days };
}

// GET /api/days/public-summary — aggregate live counts only (no student PII) for Home page
router.get('/public-summary', async (req, res, next) => {
  try {
    const summary = await buildScheduleSummary();
    return res.json({
      totalStudents: summary.totalStudents,
      totalSections: summary.totalSections,
      batches: summary.batches,
      days: summary.days.map((d) => ({
        dayKey: d.dayKey,
        dayLabel: d.dayLabel,
        batchLabel: d.batchLabel,
        time: d.time,
        totalStudents: d.totalStudents,
        batches: d.batches.map((b) => ({
          batchId: b.batchId,
          batchName: b.batchName,
          sections: b.sections,
          studentCount: b.studentCount,
        })),
      })),
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/days — strict Day-to-Batch mapping with live MongoDB Atlas counts
router.get('/', authMiddleware, async (req, res, next) => {
  try {
    const { days } = await buildScheduleSummary();
    return res.json({ days, todayIST: getISTWeekdayInfo() });
  } catch (err) {
    return next(err);
  }
});

// GET /api/days/:day/students — students belonging strictly to that day's 2 batches
router.get('/:day/students', authMiddleware, async (req, res, next) => {
  try {
    const alloc = getDayAllocation(req.params.day);
    if (!alloc) {
      return res.status(400).json({
        message: 'Invalid day. Must be monday, thursday, or saturday.',
      });
    }

    const sectionEntries = getSectionsForDay(alloc.dayKey);
    const sectionNames = sectionEntries.map((s) => s.section);
    const metaBySection = new Map(sectionEntries.map((s) => [s.section, s]));

    // Sort strictly by Registration Number so newly added students always appear in sorted order
    const students = await Student.find({ batchId: { $in: alloc.batchIds } })
      .sort({ batchId: 1, regNo: 1 })
      .lean();

    const compareByRegNo = (a, b) =>
      String(a.regNo || '').localeCompare(String(b.regNo || ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      });

    const buckets = new Map();
    for (const sec of sectionNames) {
      buckets.set(sec, []);
    }

    for (const st of students) {
      if (!buckets.has(st.section)) {
        buckets.set(st.section, []);
      }
      const batchId = st.batchId || getBatchIdForSection(st.section);
      const secMeta = metaBySection.get(st.section);
      buckets.get(st.section).push({
        _id: st._id,
        batchId,
        batchName: getBatchName(batchId, st.section),
        section: st.section,
        room: secMeta?.room || '',
        regNo: st.regNo,
        name: st.name || '',
        order: st.order,
      });
    }

    const orderedSections = Array.from(buckets.keys());
    const sections = orderedSections.map((secName) => {
      const list = (buckets.get(secName) || []).sort(compareByRegNo);
      const secMeta = metaBySection.get(secName);
      const batchId = secMeta?.batchId || getBatchIdForSection(secName);
      return {
        section: secName,
        room: secMeta?.room || '',
        batchId,
        batchName: getBatchName(batchId, secName),
        count: list.length,
        students: list,
      };
    });

    return res.json({
      day: {
        dayKey: alloc.dayKey,
        dayLabel: alloc.dayLabel,
        batchIds: alloc.batchIds,
        batchLabel: alloc.batchLabel,
        time: alloc.time,
        subtitle: alloc.subtitle,
        rooms: alloc.rooms,
        sections: orderedSections,
      },
      todayIST: getISTWeekdayInfo(),
      totalStudents: students.length,
      sections,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
