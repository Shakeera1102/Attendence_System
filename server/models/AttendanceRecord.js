const mongoose = require('mongoose');

const attendanceEntrySchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
    },
    regNo: {
      type: String,
      required: true,
      trim: true,
    },
    name: {
      type: String,
      trim: true,
      default: '',
    },
    section: {
      type: String,
      required: true,
      trim: true,
    },
    batchId: {
      type: Number,
      enum: [1, 2, 3],
    },
    batchName: {
      type: String,
      trim: true,
      default: '',
    },
    room: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['Present', 'Absent', 'Unmarked'],
      default: 'Unmarked',
    },
  },
  { _id: false }
);

const attendanceRecordSchema = new mongoose.Schema(
  {
    dayKey: {
      type: String,
      enum: ['monday', 'thursday', 'saturday'],
      index: true,
    },
    batchId: {
      type: Number,
      enum: [1, 2, 3],
      index: true,
    },
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      index: true,
    },
    day: {
      type: String,
      trim: true,
      default: '',
    },
    topic: {
      type: String,
      trim: true,
      default: '',
    },
    records: {
      type: [attendanceEntrySchema],
      default: [],
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
  },
  { timestamps: true }
);

attendanceRecordSchema.index(
  { dayKey: 1, date: 1 },
  { unique: true, partialFilterExpression: { dayKey: { $type: 'string' } } }
);
attendanceRecordSchema.index(
  { batchId: 1, date: 1 },
  { unique: true, partialFilterExpression: { batchId: { $type: 'number' } } }
);

module.exports = mongoose.model('AttendanceRecord', attendanceRecordSchema);
