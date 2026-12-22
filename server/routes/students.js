const express = require('express');
const Student = require('../models/Student');
const Batch = require('../models/Batch');
const AttendanceRecord = require('../models/AttendanceRecord');
const { authMiddleware } = require('../middleware/auth');
const {
  BATCH_SECTIONS,
  getBatchIdForSection,
  getBatchName,
  getRoomMapForDay,
} = require('../data/dayAllocations');

const router = express.Router();

// POST /api/students — add a new student (supports { regNo, name, batchId, section })
router.post('/', authMiddleware, async (req, res, next) => {
  try {
    const regNo = String(req.body.regNo || '').trim().toUpperCase();
    const name = String(req.body.name || '').trim();
    const rawBatchId = Number(req.body.batchId);
    let section = String(req.body.section || '').trim();

    if (!regNo) {
      return res.status(400).json({ message: 'Registration Number is required.' });
    }

    const batchId = [1, 2, 3].includes(rawBatchId)
      ? rawBatchId
      : getBatchIdForSection(section);

    if (![1, 2, 3].includes(batchId)) {
      return res.status(400).json({
        message: 'Please select a valid Batch (Batch 1, Batch 2, or Batch 3).',
      });
    }

    // Default to first section of the selected batch if omitted
    const validBatchSections = BATCH_SECTIONS[batchId] || [];
    if (!section) {
      section = validBatchSections[0] || '';
    }

    if (!section) {
      return res.status(400).json({ message: 'Section is required.' });
    }

    const batch = await Batch.findOne({ batchId }).lean();
    const allowedSections = batch?.sections?.length ? batch.sections : validBatchSections;
    if (!allowedSections.includes(section)) {
      return res.status(400).json({
        message: `Section "${section}" does not belong to Batch ${batchId}.`,
      });
    }

    const duplicate = await Student.findOne({ batchId, section, regNo }).lean();
    if (duplicate) {
      return res.status(409).json({
        message: `Student with registration number ${regNo} already exists in Section ${section}.`,
      });
    }

    const lastInSection = await Student.findOne({ batchId, section })
      .sort({ order: -1 })
      .select('order')
      .lean();
    const order = lastInSection ? (lastInSection.order || 0) + 1 : 1;

    const student = await Student.create({
      batchId,
      section,
      regNo,
      name,
      order,
    });

    const roomMap = req.body.dayKey ? getRoomMapForDay(req.body.dayKey) : new Map();
    const room = roomMap.get(student.section) || String(req.body.room || '').trim();

    return res.status(201).json({
      message: 'Student added successfully.',
      student: {
        _id: student._id,
        batchId: student.batchId,
        batchName: getBatchName(student.batchId, student.section),
        section: student.section,
        room,
        regNo: student.regNo,
        name: student.name,
        order: student.order,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/students/:id — edit registration number or name (and optional section)
router.put('/:id', authMiddleware, async (req, res, next) => {
  try {
    const { id } = req.params;
    const student = await Student.findById(id);

    if (!student) {
      return res.status(404).json({ message: 'Student not found.' });
    }

    const regNo =
      req.body.regNo !== undefined
        ? String(req.body.regNo || '').trim().toUpperCase()
        : student.regNo;
    const name =
      req.body.name !== undefined ? String(req.body.name || '').trim() : student.name;
    const section =
      req.body.section !== undefined ? String(req.body.section || '').trim() : student.section;
    const nextBatchId = getBatchIdForSection(section) || student.batchId;

    if (!regNo) {
      return res.status(400).json({ message: 'Registration Number cannot be empty.' });
    }
    if (!section) {
      return res.status(400).json({ message: 'Section cannot be empty.' });
    }

    const duplicate = await Student.findOne({
      _id: { $ne: student._id },
      batchId: nextBatchId,
      section,
      regNo,
    }).lean();

    if (duplicate) {
      return res.status(409).json({
        message: `Another student with registration number ${regNo} already exists in Section ${section}.`,
      });
    }

    student.regNo = regNo;
    student.name = name;
    student.section = section;
    student.batchId = nextBatchId;
    await student.save();

    const batchName = getBatchName(student.batchId, student.section);

    // Keep embedded snapshots in saved attendance records in sync
    await AttendanceRecord.updateMany(
      { 'records.studentId': student._id },
      {
        $set: {
          'records.$[elem].regNo': student.regNo,
          'records.$[elem].name': student.name,
          'records.$[elem].section': student.section,
          'records.$[elem].batchId': student.batchId,
          'records.$[elem].batchName': batchName,
        },
      },
      { arrayFilters: [{ 'elem.studentId': student._id }] }
    );

    return res.json({
      message: 'Student updated successfully.',
      student: {
        _id: student._id,
        batchId: student.batchId,
        batchName,
        section: student.section,
        regNo: student.regNo,
        name: student.name,
        order: student.order,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/students/:id — remove student from MongoDB Atlas
router.delete('/:id', authMiddleware, async (req, res, next) => {
  try {
    const { id } = req.params;
    const student = await Student.findByIdAndDelete(id);

    if (!student) {
      return res.status(404).json({ message: 'Student not found.' });
    }

    return res.json({
      message: 'Student removed successfully.',
      deletedId: id,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
