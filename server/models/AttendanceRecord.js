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
    clientUpdatedAt: {
      type: Number,
      default: 0,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const sectionConfirmationSchema = new mongoose.Schema(
  {
    section: {
      type: String,
      required: true,
      trim: true,
    },
    batchId: {
      type: Number,
      enum: [1, 2, 3],
    },
    room: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed'],
      default: 'pending',
    },
    confirmedAt: {
      type: Date,
    },
    confirmedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    reopenedAt: {
      type: Date,
    },
    reopenedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    reopenCount: {
      type: Number,
      default: 0,
    },
    reopenReason: {
      type: String,
      trim: true,
      default: '',
    },
    total: {
      type: Number,
      default: 0,
    },
    present: {
      type: Number,
      default: 0,
    },
    absent: {
      type: Number,
      default: 0,
    },
  },
  { _id: false }
);

const auditLogEntrySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: ['section_confirmed', 'section_reopened', 'session_submitted', 'session_edited'],
      required: true,
    },
    section: {
      type: String,
      trim: true,
      default: '',
    },
    note: {
      type: String,
      trim: true,
      default: '',
    },
    by: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    at: {
      type: Date,
      default: Date.now,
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
    status: {
      type: String,
      enum: ['draft', 'submitted'],
      default: 'submitted',
      index: true,
    },
    records: {
      type: [attendanceEntrySchema],
      default: [],
    },
    sectionConfirmations: {
      type: [sectionConfirmationSchema],
      default: [],
    },
    auditLog: {
      type: [auditLogEntrySchema],
      default: [],
    },
    submittedAt: {
      type: Date,
    },
    submittedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    lastEditedAt: {
      type: Date,
    },
    lastEditedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    lastEditedByName: {
      type: String,
      trim: true,
      default: '',
    },
    editCount: {
      type: Number,
      default: 0,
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
