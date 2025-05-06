const express = require('express');
const router = express.Router();
const Schedule = require('../models/Schedule');
const Volunteer = require('../models/Volunteer');
const Ngo = require('../models/Ngo');
const authMiddleware = require('../middleware/authMiddleware');

// Get volunteer's schedule and NGO events
router.get('/', authMiddleware, async (req, res) => {
  try {
    // Get volunteer's own schedules
    const volunteerSchedules = await Schedule.find({ volunteerId: req.user.id })
      .populate('ngoId', 'organizationName')
      .sort({ date: 1, startTime: 1 });

    // Get volunteer's connected NGOs
    const volunteer = await Volunteer.findById(req.user.id);
    const connectedNGOIds = volunteer.connectedNGOs || [];

    // Get events from connected NGOs
    const ngoEvents = await Schedule.find({
      ngoId: { $in: connectedNGOIds },
      isNgoEvent: true,
      eventType: 'ngo_event',
      status: 'scheduled',
      date: { $gte: new Date() } // Only future events
    }).populate('ngoId', 'organizationName')
      .populate('registeredVolunteers', 'fullName')
      .sort({ date: 1, startTime: 1 });

    res.json({
      volunteerSchedules,
      ngoEvents
    });
  } catch (error) {
    console.error('Error fetching schedules:', error);
    res.status(500).json({ error: 'Error fetching schedules' });
  }
});

// Create new volunteer schedule
router.post('/', authMiddleware, async (req, res) => {
  try {
    const { ngoId, title, description, date, startTime, endTime } = req.body;
    
    const schedule = new Schedule({
      volunteerId: req.user.id,
      ngoId,
      title,
      description,
      date,
      startTime,
      endTime,
      eventType: 'volunteer_schedule'
    });

    await schedule.save();
    res.status(201).json({
      message: 'Schedule created successfully',
      schedule: await schedule.populate('ngoId', 'organizationName')
    });
  } catch (error) {
    res.status(500).json({ error: 'Error creating schedule' });
  }
});

// Create NGO event (only for NGOs)
router.post('/ngo-event', authMiddleware, async (req, res) => {
  try {
    if (req.user.userType !== 'ngo') {
      return res.status(403).json({ error: 'Only NGOs can create events' });
    }

    const { title, description, date, startTime, endTime, maxVolunteers } = req.body;
    
    const event = new Schedule({
      ngoId: req.user.id,
      title,
      description,
      date,
      startTime,
      endTime,
      maxVolunteers,
      isNgoEvent: true,
      eventType: 'ngo_event'
    });

    await event.save();
    res.status(201).json({
      message: 'NGO event created successfully',
      event
    });
  } catch (error) {
    res.status(500).json({ error: 'Error creating NGO event' });
  }
});

// Register for NGO event
router.post('/register/:eventId', authMiddleware, async (req, res) => {
  try {
    const event = await Schedule.findById(req.params.eventId);
    if (!event || !event.isNgoEvent) {
      return res.status(404).json({ error: 'Event not found' });
    }

    if (event.status !== 'scheduled') {
      return res.status(400).json({ error: 'Event is not open for registration' });
    }

    // Check if volunteer is already registered
    if (event.registeredVolunteers.includes(req.user.id)) {
      return res.status(400).json({ error: 'Already registered for this event' });
    }

    // Check if event is full
    if (event.maxVolunteers && event.registeredVolunteers.length >= event.maxVolunteers) {
      return res.status(400).json({ error: 'Event is full' });
    }

    event.registeredVolunteers.push(req.user.id);
    await event.save();

    const updatedEvent = await event.populate([
      { path: 'ngoId', select: 'organizationName' },
      { path: 'registeredVolunteers', select: 'fullName' }
    ]);

    res.json({
      message: 'Successfully registered for event',
      event: updatedEvent
    });
  } catch (error) {
    res.status(500).json({ error: 'Error registering for event' });
  }
});

// Unregister from NGO event
router.post('/unregister/:eventId', authMiddleware, async (req, res) => {
  try {
    const event = await Schedule.findById(req.params.eventId);
    if (!event || !event.isNgoEvent) {
      return res.status(404).json({ error: 'Event not found' });
    }

    event.registeredVolunteers = event.registeredVolunteers.filter(
      id => id.toString() !== req.user.id
    );
    await event.save();

    res.json({ message: 'Successfully unregistered from event' });
  } catch (error) {
    res.status(500).json({ error: 'Error unregistering from event' });
  }
});

// Update schedule status
router.patch('/:id/status', authMiddleware, async (req, res) => {
  try {
    const { status } = req.body;
    const schedule = await Schedule.findOneAndUpdate(
      { _id: req.params.id, volunteerId: req.user.id },
      { status },
      { new: true }
    ).populate('ngoId', 'organizationName');

    if (!schedule) {
      return res.status(404).json({ error: 'Schedule not found' });
    }

    res.json(schedule);
  } catch (error) {
    res.status(500).json({ error: 'Error updating schedule' });
  }
});

// Delete schedule
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    const schedule = await Schedule.findOneAndDelete({
      _id: req.params.id,
      volunteerId: req.user.id,
      status: 'scheduled'
    });

    if (!schedule) {
      return res.status(404).json({ error: 'Schedule not found or cannot be deleted' });
    }

    res.json({ message: 'Schedule deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Error deleting schedule' });
  }
});

module.exports = router;