const mongoose = require('mongoose');

const batchSchema = new mongoose.Schema(
  {
    batchId: {
      type: Number,
      required: true,
      unique: true,
      enum: [1, 2, 3],
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    sections: {
      type: [String],
      required: true,
    },
    schedule: {
      type: String,
      required: true,
    },
    days: {
      type: [String],
      default: [],
    },
    time: {
      type: String,
      default: '03:00 PM - 03:45 PM',
    },
    description: {
      type: String,
      default: '',
    },
    accent: {
      type: String,
      enum: ['blue', 'indigo', 'sky'],
      default: 'blue',
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Batch', batchSchema);
