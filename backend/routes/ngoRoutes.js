const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const Ngo = require('../models/Ngo');
const Volunteer = require('../models/Volunteer');
const Report = require('../models/Report');
const authMiddleware = require('../middleware/authMiddleware');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.resolve(__dirname, '../uploads/volunteer-files');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, uniqueSuffix + ext);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
});

// Register a new NGO
router.post('/register', async (req, res) => {
  try {
    const {
      organizationName,
      email,
      password,
      phone,
      address,
      registrationNumber,
      website,
      description,
      areasOfFocus
    } = req.body;

    // Check if NGO already exists
    const existingNgo = await Ngo.findOne({
      $or: [
        { email },
        { registrationNumber }
      ]
    });

    if (existingNgo) {
      return res.status(400).json({
        error: 'An NGO with this email or registration number already exists'
      });
    }

    // Create new NGO
    const newNgo = new Ngo({
      organizationName,
      email,
      password,
      phone,
      address,
      registrationNumber,
      website,
      description,
      areasOfFocus: areasOfFocus || []
    });

    const savedNgo = await newNgo.save();
    
    // Return response without password
    const ngoResponse = savedNgo.toObject();
    delete ngoResponse.password;

    res.status(201).json({
      message: 'NGO registered successfully',
      ngo: ngoResponse
    });
  } catch (error) {
    console.error('Error registering NGO:', error);
    res.status(500).json({ error: 'Server error while registering NGO' });
  }
});

// Get all NGOs
router.get('/', async (req, res) => {
  try {
    const ngos = await Ngo.find().select('-password');
    res.json(ngos);
  } catch (error) {
    res.status(500).json({ error: 'Error fetching NGOs' });
  }
});

// Get a single NGO
router.get('/:id', async (req, res) => {
  try {
    const ngo = await Ngo.findById(req.params.id).select('-password');
    if (!ngo) {
      return res.status(404).json({ error: 'NGO not found' });
    }
    res.json(ngo);
  } catch (error) {
    res.status(500).json({ error: 'Error fetching NGO' });
  }
});

// Create report for volunteers
router.post('/reports', authMiddleware, upload.array('attachments', 5), async (req, res) => {
  try {
    if (req.user.userType !== 'ngo') {
      return res.status(403).json({ error: 'Only NGOs can create NGO reports' });
    }

    const { title, description, hours, volunteerId, visibility } = req.body;
    
    const attachments = req.files ? req.files.map(file => ({
      filename: file.filename,
      path: `/uploads/volunteer-files/${file.filename}`,
      uploadedAt: new Date()
    })) : [];

    // Set proper visibility based on input or default to appropriate value
    let reportVisibility = visibility || 'all_volunteers';
    if (volunteerId && !visibility) {
      reportVisibility = 'ngo_only'; // Default for volunteer-specific reports
    }

    const report = new Report({
      volunteerId: volunteerId || null, // Allow null for general NGO reports
      ngoId: req.user.id,
      title,
      description,
      hours: Number(hours) || 0,
      attachments,
      isNgoReport: true,
      reportType: 'ngo_report',
      visibility: reportVisibility
    });

    await report.save();
    
    const populatedReport = await Report.findById(report._id)
      .populate('volunteerId', 'fullName')
      .populate('ngoId', 'organizationName');

    res.status(201).json({
      message: 'Report created successfully',
      report: populatedReport
    });
  } catch (error) {
    console.error('Error creating NGO report:', error);
    res.status(500).json({ error: 'Error creating report' });
  }
});

// Get all NGO reports
router.get('/reports', authMiddleware, async (req, res) => {
  try {
    if (req.user.userType !== 'ngo') {
      return res.status(403).json({ error: 'Only NGOs can access their reports' });
    }

    const reports = await Report.find({
      ngoId: req.user.id,
      isNgoReport: true
    })
    .populate('volunteerId', 'fullName email')
    .sort({ createdAt: -1 });

    res.json(reports);
  } catch (error) {
    console.error('Error fetching NGO reports:', error);
    res.status(500).json({ error: 'Error fetching reports' });
  }
});

// Add a new volunteer (main endpoint)
router.post('/add-volunteer', authMiddleware, async (req, res) => {
  try {
    // Verify that the requester is an NGO
    if (req.user.userType !== 'ngo') {
      return res.status(403).json({ error: 'Only NGOs can add volunteers' });
    }

    const {
      fullName,
      email,
      phone,
      address,
      organization,
      skills,
      availability,
      interests
    } = req.body;

    console.log('Received volunteer data:', { ...req.body, ngoId: req.user.id });

    // Validate required fields
    if (!fullName || !email || !phone || !address) {
      return res.status(400).json({
        error: 'Required fields missing',
        details: {
          fullName: !fullName ? 'Full name is required' : null,
          email: !email ? 'Email is required' : null,
          phone: !phone ? 'Phone number is required' : null,
          address: !address ? 'Address is required' : null
        }
      });
    }

    // Validate email format
    const emailRegex = /^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: 'Invalid email format' });
    }

    // Check if volunteer exists
    const existingVolunteer = await Volunteer.findOne({ email });
    if (existingVolunteer) {
      return res.status(400).json({ error: 'A volunteer with this email already exists' });
    }

    // Generate username and password
    const username = email.split('@')[0] + Math.floor(Math.random() * 1000);
    const defaultPassword = Math.random().toString(36).slice(-10) + '!A1';

    // Create new volunteer with all required fields
    const volunteer = new Volunteer({
      fullName,
      email,
      phone,
      address,
      residence: address, // Using address as residence since it's required
      username, // Generated username
      password: defaultPassword, // Generated secure password
      organization: organization || '',
      skills: skills || '',
      availability: availability || '',
      interests: interests || '',
      addedByNGO: req.user.id,
      connectedNGOs: [req.user.id]
    });

    console.log('Attempting to save volunteer:', {
      ...volunteer.toObject(),
      password: '[REDACTED]'
    });

    const savedVolunteer = await volunteer.save();
    console.log('Volunteer saved successfully:', savedVolunteer._id);

    res.status(201).json({
      message: 'Volunteer added successfully',
      volunteer: {
        id: savedVolunteer._id,
        fullName: savedVolunteer.fullName,
        email: savedVolunteer.email,
        phone: savedVolunteer.phone,
        username: savedVolunteer.username,
        organization: savedVolunteer.organization,
        status: savedVolunteer.status,
        temporaryPassword: defaultPassword // Include for first-time setup
      }
    });
  } catch (error) {
    console.error('Error adding volunteer:', error);
    if (error.name === 'ValidationError') {
      return res.status(400).json({ 
        error: 'Validation error', 
        details: Object.values(error.errors).map(err => ({
          field: err.path,
          message: err.message
        }))
      });
    }
    res.status(500).json({ error: 'Error adding volunteer' });
  }
});

// Add volunteer from NGO
router.post('/:id/volunteers', async (req, res) => {
  try {
    const ngoId = req.params.id;
    console.log('Adding volunteer for NGO:', ngoId);
    console.log('Request body:', req.body);

    const {
      fullName,
      email,
      phone,
      address,
      organization,
      skills,
      availability,
      interests
    } = req.body;

    // Verify NGO exists
    const ngo = await Ngo.findById(ngoId);
    if (!ngo) {
      console.error('NGO not found:', ngoId);
      return res.status(404).json({ error: 'NGO not found' });
    }

    // Validate required fields
    if (!fullName || !email || !phone || !address) {
      return res.status(400).json({
        error: 'Required fields missing',
        details: {
          fullName: !fullName ? 'Full name is required' : null,
          email: !email ? 'Email is required' : null,
          phone: !phone ? 'Phone number is required' : null,
          address: !address ? 'Address is required' : null
        }
      });
    }

    // Check if volunteer exists
    const existingVolunteer = await Volunteer.findOne({ email });
    if (existingVolunteer) {
      return res.status(400).json({ error: 'A volunteer with this email already exists' });
    }

    // Generate username and password
    const username = email.split('@')[0] + Math.floor(Math.random() * 1000);
    const defaultPassword = Math.random().toString(36).slice(-8) + '!A1';

    // Create volunteer
    const volunteer = new Volunteer({
      fullName,
      email,
      phone,
      address,
      residence: address, // Using address as residence since it's required
      username,
      password: defaultPassword,
      organization: organization || '',
      skills: skills || '',
      availability: availability || '',
      interests: interests || '',
      addedByNGO: ngoId,
      connectedNGOs: [ngoId],
      status: 'pending'
    });

    console.log('Attempting to save volunteer:', {
      ...volunteer.toObject(),
      password: '[REDACTED]'
    });

    const savedVolunteer = await volunteer.save();
    console.log('Volunteer saved successfully:', savedVolunteer._id);

    // Update NGO's volunteer list if needed
    await Ngo.findByIdAndUpdate(ngoId, {
      $addToSet: { volunteers: savedVolunteer._id }
    });

    res.status(201).json({
      message: 'Volunteer added successfully',
      volunteer: {
        id: savedVolunteer._id,
        fullName: savedVolunteer.fullName,
        email: savedVolunteer.email,
        phone: savedVolunteer.phone,
        username: savedVolunteer.username,
        temporaryPassword: defaultPassword // Include for first-time setup
      }
    });

  } catch (error) {
    console.error('Error adding volunteer:', error);
    
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        error: 'Validation error',
        details: Object.values(error.errors).map(err => ({
          field: err.path,
          message: err.message
        }))
      });
    }

    if (error.code === 11000) {
      return res.status(400).json({
        error: 'Duplicate entry',
        details: 'Email or username already exists'
      });
    }

    res.status(500).json({ 
      error: 'Error adding volunteer',
      details: error.message
    });
  }
});

// Get all volunteers for an NGO
router.get('/volunteers', authMiddleware, async (req, res) => {
  try {
    if (req.user.userType !== 'ngo') {
      return res.status(403).json({ error: 'Only NGOs can view their volunteers' });
    }

    const volunteers = await Volunteer.find({
      connectedNGOs: req.user.id
    }).select('-password');

    res.json(volunteers);
  } catch (error) {
    console.error('Error fetching volunteers:', error);
    res.status(500).json({ error: 'Error fetching volunteers' });
  }
});

// Update volunteer status
router.patch('/volunteers/:id/status', authMiddleware, async (req, res) => {
  try {
    if (req.user.userType !== 'ngo') {
      return res.status(403).json({ error: 'Only NGOs can update volunteer status' });
    }

    const { status } = req.body;
    if (!['active', 'inactive', 'pending'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const volunteer = await Volunteer.findOneAndUpdate(
      {
        _id: req.params.id,
        connectedNGOs: req.user.id
      },
      { status },
      { new: true }
    ).select('-password');

    if (!volunteer) {
      return res.status(404).json({ error: 'Volunteer not found' });
    }

    res.json(volunteer);
  } catch (error) {
    console.error('Error updating volunteer status:', error);
    res.status(500).json({ error: 'Error updating volunteer status' });
  }
});

// Get connection requests for an NGO
router.get('/:id/connection-requests', authMiddleware, async (req, res) => {
  try {
    const ngoId = req.params.id;
    
    // Make sure the NGO is the one making the request
    if (req.user.id !== ngoId && req.user.userType !== 'admin') {
      return res.status(403).json({ error: "Unauthorized to view these connection requests" });
    }
    
    console.log('Looking for connection requests for NGO:', ngoId);
    
    // Convert ngoId to ObjectId if it's a string
    const mongoose = require('mongoose');
    const ngoObjectId = mongoose.Types.ObjectId.isValid(ngoId) ? 
                        new mongoose.Types.ObjectId(ngoId) : ngoId;
    
    // Find volunteers with pending connection requests to this NGO
    const volunteersWithRequests = await Volunteer.find({
      'connectionRequests.ngoId': ngoObjectId,
      'connectionRequests.status': 'pending'
    }).select('-password');
    
    console.log('Found volunteers with requests:', volunteersWithRequests.length);
    
    if (volunteersWithRequests.length > 0) {
      console.log('Sample volunteer:', volunteersWithRequests[0].fullName);
      console.log('Their connection requests:', volunteersWithRequests[0].connectionRequests);
    }
    
    // Format the response
    const requests = [];
    for (const volunteer of volunteersWithRequests) {
      for (const request of volunteer.connectionRequests) {
        if (request.ngoId.toString() === ngoObjectId.toString() && request.status === 'pending') {
          requests.push({
            volunteerId: volunteer._id,
            volunteerData: request.volunteerData || {
              name: volunteer.fullName,
              email: volunteer.email,
              phone: volunteer.phone,
              skills: volunteer.skills,
              interests: volunteer.interests
            },
            status: request.status,
            requestDate: request.requestDate
          });
        }
      }
    }
    
    console.log('Returning formatted connection requests:', requests.length);
    
    res.json(requests);
  } catch (error) {
    console.error('❌ Error fetching connection requests:', error.message);
    res.status(500).json({ error: "Server Error" });
  }
});

// Accept connection request
router.post('/accept-connection', authMiddleware, async (req, res) => {
  try {
    const { ngoId, volunteerId } = req.body;
    
    // Make sure the NGO is the one making the request
    if (req.user.id !== ngoId && req.user.userType !== 'admin') {
      return res.status(403).json({ error: "Unauthorized to accept this connection request" });
    }
    
    // Find the volunteer
    const volunteer = await Volunteer.findById(volunteerId);
    if (!volunteer) {
      return res.status(404).json({ error: "Volunteer not found" });
    }
    
    // Find the request
    const requestIndex = volunteer.connectionRequests?.findIndex(
      req => req.ngoId.toString() === ngoId && req.status === 'pending'
    );
    
    if (requestIndex === -1 || requestIndex === undefined) {
      return res.status(404).json({ error: "No pending connection request found" });
    }
    
    // Update the request status
    volunteer.connectionRequests[requestIndex].status = 'accepted';
    volunteer.connectionRequests[requestIndex].responseDate = new Date();
    
    // Add NGO to volunteer's connections if not already connected
    if (!volunteer.connectedNGOs.includes(ngoId)) {
      volunteer.connectedNGOs.push(ngoId);
    }
    
    await volunteer.save();
    
    // Update NGO's volunteer list if needed
    await Ngo.findByIdAndUpdate(ngoId, {
      $addToSet: { volunteers: volunteerId }
    });
    
    res.json({ 
      message: "Connection request accepted successfully",
      status: 'accepted'
    });
  } catch (error) {
    console.error('❌ Error accepting connection request:', error.message);
    res.status(500).json({ error: "Server Error" });
  }
});

// Reject connection request
router.post('/reject-connection', authMiddleware, async (req, res) => {
  try {
    const { ngoId, volunteerId } = req.body;
    
    // Make sure the NGO is the one making the request
    if (req.user.id !== ngoId && req.user.userType !== 'admin') {
      return res.status(403).json({ error: "Unauthorized to reject this connection request" });
    }
    
    // Find the volunteer
    const volunteer = await Volunteer.findById(volunteerId);
    if (!volunteer) {
      return res.status(404).json({ error: "Volunteer not found" });
    }
    
    // Find the request
    const requestIndex = volunteer.connectionRequests?.findIndex(
      req => req.ngoId.toString() === ngoId && req.status === 'pending'
    );
    
    if (requestIndex === -1 || requestIndex === undefined) {
      return res.status(404).json({ error: "No pending connection request found" });
    }
    
    // Update the request status
    volunteer.connectionRequests[requestIndex].status = 'rejected';
    volunteer.connectionRequests[requestIndex].responseDate = new Date();
    
    await volunteer.save();
    
    res.json({ 
      message: "Connection request rejected successfully",
      status: 'rejected'
    });
  } catch (error) {
    console.error('❌ Error rejecting connection request:', error.message);
    res.status(500).json({ error: "Server Error" });
  }
});

module.exports = router;