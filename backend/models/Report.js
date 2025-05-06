const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema({
  volunteerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Volunteer',
    required: true
  },
  ngoId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Ngo',
    required: true
  },
  title: {
    type: String,
    required: true
  },
  description: {
    type: String,
    required: true
  },
  hours: {
    type: Number,
    required: true
  },
  date: {
    type: Date,
    default: Date.now
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending'
  },
  attachments: [{
    filename: String,
    path: String,
    uploadedAt: Date
  }],
  isNgoReport: {
    type: Boolean,
    default: false
  },
  reportType: {
    type: String,
    enum: ['volunteer_report', 'ngo_report'],
    default: 'volunteer_report'
  },
  visibility: {
    type: String,
    enum: ['private', 'ngo_only', 'all_volunteers'],
    default: 'ngo_only'
  }
}, { timestamps: true });

module.exports = mongoose.model('Report', reportSchema);