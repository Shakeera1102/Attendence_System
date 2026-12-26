const express = require('express');
const multer = require('multer');
const XLSX = require('xlsx');
const Batch = require('../models/Batch');
const Student = require('../models/Student');
const AttendanceRecord = require('../models/AttendanceRecord');
const { authMiddleware } = require('../middleware/auth');
const { getISTDateString } = require('../utils/timezone');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function parseBatchId(raw) {
  const id = Number(raw);
  if (![1, 2, 3].includes(id)) {
    return null;
  }
  return id;
}

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function sortSections(sections, canonicalOrder) {
  const orderMap = new Map(canonicalOrder.map((sec, idx) => [sec, idx]));
  return [...sections].sort((a, b) => {
    const ai = orderMap.has(a) ? orderMap.get(a) : 9999;
    const bi = orderMap.has(b) ? orderMap.get(b) : 9999;
    if (ai !== bi) return ai - bi;
    return a.localeCompare(b, undefined, { numeric: true });
  });
}

// GET /api/batches — summary counts & schedules for Batch 1, 2, 3
router.get('/', authMiddleware, async (req, res, next) => {
  try {
    const batches = await Batch.find().sort({ batchId: 1 }).lean();
    const today = req.query.date || getISTDateString();

    const [studentCounts, sectionCounts, attendanceRecords, sessionCounts] = await Promise.all([
      Student.aggregate([
        {
          $group: {
            _id: '$batchId',
            totalStudents: { $sum: 1 },
            blankNames: {
              $sum: {
                $cond: [{ $eq: [{ $trim: { input: { $ifNull: ['$name', ''] } } }, ''] }, 1, 0],
              },
            },
          },
        },
      ]),
      Student.aggregate([
        {
          $group: {
            _id: { batchId: '$batchId', section: '$section' },
            count: { $sum: 1 },
          },
        },
      ]),
      AttendanceRecord.find({ date: today }).lean(),
      AttendanceRecord.aggregate([
        {
          $group: {
            _id: '$batchId',
            totalSessions: { $sum: 1 },
            lastDate: { $max: '$date' },
          },
        },
      ]),
    ]);

    const countMap = new Map(studentCounts.map((c) => [c._id, c]));
    const todayMap = new Map(attendanceRecords.map((a) => [a.batchId, a]));
    const sessionMap = new Map(sessionCounts.map((s) => [s._id, s]));

    const sectionCountMap = new Map();
    for (const item of sectionCounts) {
      const bId = item._id.batchId;
      if (!sectionCountMap.has(bId)) sectionCountMap.set(bId, {});
      sectionCountMap.get(bId)[item._id.section] = item.count;
    }

    const result = batches.map((b) => {
      const stats = countMap.get(b.batchId) || { totalStudents: 0, blankNames: 0 };
      const todayRec = todayMap.get(b.batchId);
      const sess = sessionMap.get(b.batchId) || { totalSessions: 0, lastDate: null };
      const perSection = sectionCountMap.get(b.batchId) || {};

      let todaySummary = null;
      if (todayRec) {
        const present = todayRec.records.filter((r) => r.status === 'Present').length;
        const absent = todayRec.records.filter((r) => r.status === 'Absent').length;
        const unmarked = Math.max(0, stats.totalStudents - present - absent);
        todaySummary = {
          date: todayRec.date,
          topic: todayRec.topic,
          present,
          absent,
          unmarked,
        };
      }

      return {
        batchId: b.batchId,
        name: b.name,
        sections: b.sections,
        sectionCounts: perSection,
        schedule: b.schedule,
        days: b.days,
        time: b.time,
        description: b.description,
        accent: b.accent,
        totalStudents: stats.totalStudents,
        blankNames: stats.blankNames,
        totalSessions: sess.totalSessions,
        lastSessionDate: sess.lastDate,
        todaySummary,
      };
    });

    return res.json({ batches: result, date: today });
  } catch (err) {
    return next(err);
  }
});

// GET /api/batches/:batchId/students — students grouped by section
router.get('/:batchId/students', authMiddleware, async (req, res, next) => {
  try {
    const batchId = parseBatchId(req.params.batchId);
    if (!batchId) {
      return res.status(400).json({ message: 'Invalid batchId. Must be 1, 2, or 3.' });
    }

    const [batch, students] = await Promise.all([
      Batch.findOne({ batchId }).lean(),
      Student.find({ batchId }).sort({ regNo: 1 }).lean(),
    ]);

    if (!batch) {
      return res.status(404).json({ message: `Batch ${batchId} not found. Run seed script first.` });
    }

    const compareByRegNo = (a, b) =>
      String(a.regNo || '').localeCompare(String(b.regNo || ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      });

    const sectionBuckets = new Map();
    for (const sec of batch.sections) {
      sectionBuckets.set(sec, []);
    }

    for (const student of students) {
      if (!sectionBuckets.has(student.section)) {
        sectionBuckets.set(student.section, []);
      }
      sectionBuckets.get(student.section).push({
        _id: student._id,
        batchId: student.batchId,
        section: student.section,
        regNo: student.regNo,
        name: student.name || '',
        order: student.order,
      });
    }

    const orderedSectionNames = sortSections(Array.from(sectionBuckets.keys()), batch.sections);
    const sections = orderedSectionNames.map((name) => {
      const list = (sectionBuckets.get(name) || []).sort(compareByRegNo);
      return {
        section: name,
        count: list.length,
        students: list,
      };
    });

    return res.json({
      batch: {
        batchId: batch.batchId,
        name: batch.name,
        sections: batch.sections,
        schedule: batch.schedule,
        days: batch.days,
        time: batch.time,
        description: batch.description,
        accent: batch.accent,
      },
      totalStudents: students.length,
      sections,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/batches/:batchId/import — bulk CSV/Excel upload
router.post('/:batchId/import', authMiddleware, upload.single('file'), async (req, res, next) => {
  try {
    const batchId = parseBatchId(req.params.batchId);
    if (!batchId) {
      return res.status(400).json({ message: 'Invalid batchId. Must be 1, 2, or 3.' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'Please upload a CSV or Excel (.xlsx/.xls) file.' });
    }

    const batch = await Batch.findOne({ batchId }).lean();
    if (!batch) {
      return res.status(404).json({ message: `Batch ${batchId} not found.` });
    }

    const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return res.status(400).json({ message: 'Uploaded workbook contains no sheets.' });
    }

    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });

    if (!rows.length) {
      return res.status(400).json({ message: 'Uploaded file has no student rows.' });
    }

    const defaultSection = String(req.body.section || batch.sections[0] || '').trim();
    const ops = [];
    let skipped = 0;

    // Normalize keys case-insensitively
    const pick = (obj, candidates) => {
      const keys = Object.keys(obj);
      for (const candidate of candidates) {
        const found = keys.find((k) => k.trim().toLowerCase().replace(/[^a-z0-9]/g, '') === candidate);
        if (found !== undefined) {
          return String(obj[found] ?? '').trim();
        }
      }
      return '';
    };

    const existingCount = await Student.countDocuments({ batchId });
    let nextOrder = existingCount + 1;

    for (const row of rows) {
      const regNo = pick(row, ['regno', 'registrationnumber', 'regnumber', 'rollno', 'id']).toUpperCase();
      const name = pick(row, ['name', 'studentname', 'fullname']);
      let section = pick(row, ['section', 'sec']) || defaultSection;

      if (!regNo || !section) {
        skipped += 1;
        continue;
      }

      if (!section.toUpperCase().startsWith('II-')) {
        section = `II-${section}`;
      } else {
        section = `II-${section.slice(3).trim()}`;
      }

      ops.push({
        updateOne: {
          filter: { batchId, section, regNo },
          update: {
            $set: { name },
            $setOnInsert: { batchId, section, regNo, order: nextOrder++ },
          },
          upsert: true,
        },
      });
    }

    if (!ops.length) {
      return res.status(400).json({
        message:
          'No valid rows found. Include columns for Registration Number (regNo) and Student Name (name), plus optional Section (section).',
      });
    }

    const writeResult = await Student.bulkWrite(ops, { ordered: false });

    return res.json({
      message: 'Import completed successfully.',
      inserted: writeResult.upsertedCount || 0,
      updated: writeResult.modifiedCount || 0,
      matched: writeResult.matchedCount || 0,
      skipped,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
