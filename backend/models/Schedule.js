const mongoose = require('mongoose');

const scheduleSchema = new mongoose.Schema({
  volunteerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Volunteer',
    required: function() { return !this.isNgoEvent; } // Only required for volunteer schedules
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
  description: String,
  date: {
    type: Date,
    required: true
  },
  startTime: {
    type: String,
    required: true
  },
  endTime: {
    type: String,
    required: true
  },
  status: {
    type: String,
    enum: ['scheduled', 'completed', 'cancelled'],
    default: 'scheduled'
  },
  isNgoEvent: {
    type: Boolean,
    default: false
  },
  eventType: {
    type: String,
    enum: ['volunteer_schedule', 'ngo_event'],
    default: 'volunteer_schedule'
  },
  maxVolunteers: {
    type: Number,
    default: null
  },
  registeredVolunteers: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Volunteer'
  }]
}, { timestamps: true });

module.exports = mongoose.model('Schedule', scheduleSchema);