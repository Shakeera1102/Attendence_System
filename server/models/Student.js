const mongoose = require('mongoose');

const studentSchema = new mongoose.Schema(
  {
    batchId: {
      type: Number,
      required: true,
      enum: [1, 2, 3],
      index: true,
    },
    section: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    regNo: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    name: {
      type: String,
      trim: true,
      default: '',
    },
    order: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

// Compound unique index allows a regNo that appears in separate PDF sheets
// while preventing accidental duplicates inside the same batch & section.
studentSchema.index({ batchId: 1, section: 1, regNo: 1 }, { unique: true });

module.exports = mongoose.model('Student', studentSchema);
