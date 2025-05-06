const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const Volunteer = require("../models/Volunteer");
const authMiddleware = require("../middleware/authMiddleware");
const router = express.Router();

// Configure multer for profile image uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../uploads/profiles');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname}`);
  }
});

const upload = multer({ storage });

// Register routes
router.post("/register", handleRegistration);
router.post("/volunteer", handleRegistration);

// Connect with an NGO
router.post("/connect/:ngoId", authMiddleware, async (req, res) => {
  try {
    const volunteer = await Volunteer.findById(req.user.id);
    if (!volunteer) {
      return res.status(404).json({ error: "Volunteer not found" });
    }

    const ngoId = req.params.ngoId;
    if (!volunteer.connectedNGOs.includes(ngoId)) {
      volunteer.connectedNGOs.push(ngoId);
      await volunteer.save();
    }

    res.json({ message: "Successfully connected with NGO" });
  } catch (error) {
    console.error("❌ Error connecting with NGO:", error.message);
    res.status(500).json({ error: "Server Error" });
  }
});

// Disconnect from an NGO
router.post("/disconnect/:ngoId", authMiddleware, async (req, res) => {
  try {
    const volunteer = await Volunteer.findById(req.user.id);
    if (!volunteer) {
      return res.status(404).json({ error: "Volunteer not found" });
    }

    const ngoId = req.params.ngoId;
    volunteer.connectedNGOs = volunteer.connectedNGOs.filter(id => id.toString() !== ngoId);
    await volunteer.save();

    res.json({ message: "Successfully disconnected from NGO" });
  } catch (error) {
    console.error("❌ Error disconnecting from NGO:", error.message);
    res.status(500).json({ error: "Server Error" });
  }
});

// Upload profile image
router.post("/profile-image", authMiddleware, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No image uploaded" });
    }

    const volunteer = await Volunteer.findById(req.user.id);
    if (!volunteer) {
      return res.status(404).json({ error: "Volunteer not found" });
    }

    // Delete old profile image if exists
    if (volunteer.profileImage && volunteer.profileImage.path) {
      try {
        fs.unlinkSync(volunteer.profileImage.path);
      } catch (err) {
        console.error("Error deleting old profile image:", err);
      }
    }

    volunteer.profileImage = {
      filename: req.file.originalname,
      path: req.file.path,
      uploadedAt: new Date()
    };

    await volunteer.save();
    res.json({ 
      message: "Profile image updated successfully",
      imageUrl: `/uploads/profiles/${req.file.filename}`
    });
  } catch (error) {
    console.error("❌ Error uploading profile image:", error.message);
    res.status(500).json({ error: "Server Error" });
  }
});

// Get connected NGOs
router.get("/connected-ngos", authMiddleware, async (req, res) => {
  try {
    const volunteer = await Volunteer.findById(req.user.id)
      .populate('connectedNGOs', '-password');
    
    if (!volunteer) {
      return res.status(404).json({ error: "Volunteer not found" });
    }

    res.json(volunteer.connectedNGOs);
  } catch (error) {
    console.error("❌ Error fetching connected NGOs:", error.message);
    res.status(500).json({ error: "Server Error" });
  }
});

// Quick Action Routes
router.post("/upload-files", authMiddleware, upload.array('files', 5), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: "No files uploaded" });
    }

    const uploadedFiles = req.files.map(file => ({
      filename: file.filename,
      originalname: file.originalname,
      path: file.path,
      size: file.size,
      uploadedAt: new Date(),
      url: `/uploads/profiles/${file.filename}`
    }));

    res.json({ 
      message: "Files uploaded successfully",
      files: uploadedFiles
    });
  } catch (error) {
    console.error("❌ Error uploading files:", error.message);
    res.status(500).json({ error: "Server Error" });
  }
});

// Connect with NGO quick action
router.post("/connect-ngo/:ngoId", authMiddleware, async (req, res) => {
  try {
    const volunteer = await Volunteer.findById(req.user.id);
    if (!volunteer) {
      return res.status(404).json({ error: "Volunteer not found" });
    }

    const ngoId = req.params.ngoId;
    if (!volunteer.connectedNGOs.includes(ngoId)) {
      volunteer.connectedNGOs.push(ngoId);
      await volunteer.save();
    }

    const updatedVolunteer = await Volunteer.findById(req.user.id)
      .populate('connectedNGOs', '-password');

    res.json({
      message: "Successfully connected with NGO",
      connectedNGOs: updatedVolunteer.connectedNGOs
    });
  } catch (error) {
    console.error("❌ Error connecting with NGO:", error.message);
    res.status(500).json({ error: "Server Error" });
  }
});

// Send connection request to an NGO
router.post("/request-connection", authMiddleware, async (req, res) => {
  try {
    const { ngoId, volunteerId, volunteerData } = req.body;
    
    if (!ngoId || !volunteerId) {
      return res.status(400).json({ error: "NGO ID and Volunteer ID are required" });
    }
    
    // Check if the volunteer exists
    const volunteer = await Volunteer.findById(volunteerId);
    if (!volunteer) {
      return res.status(404).json({ error: "Volunteer not found" });
    }
    
    // Convert ngoId to ObjectId if it's a string
    const mongoose = require('mongoose');
    const ngoObjectId = mongoose.Types.ObjectId.isValid(ngoId) ? 
                        new mongoose.Types.ObjectId(ngoId) : ngoId;
    
    // Check if this request is already pending
    if (volunteer.connectionRequests && volunteer.connectionRequests.some(
      req => req.ngoId.toString() === ngoObjectId.toString() && req.status === 'pending'
    )) {
      return res.status(400).json({ error: "Connection request already sent" });
    }
    
    // Check if already connected
    if (volunteer.connectedNGOs && volunteer.connectedNGOs.some(id => id.toString() === ngoObjectId.toString())) {
      return res.status(400).json({ error: "Already connected to this NGO" });
    }
    
    // Add connection request to volunteer's record
    if (!volunteer.connectionRequests) {
      volunteer.connectionRequests = [];
    }
    
    // Store the volunteer data along with the request
    volunteer.connectionRequests.push({
      ngoId: ngoObjectId,
      status: 'pending',
      requestDate: new Date(),
      volunteerData: {
        name: volunteerData?.name || volunteer.fullName,
        email: volunteerData?.email || volunteer.email,
        phone: volunteerData?.phone || volunteer.phone,
        skills: volunteerData?.skills || volunteer.skills,
        interests: volunteer.interests || ''
      }
    });
    
    console.log('Saving connection request with data:', volunteer.connectionRequests[volunteer.connectionRequests.length - 1]);
    
    await volunteer.save();
    
    // Return success response
    res.status(201).json({
      message: "Connection request sent successfully",
      status: 'pending'
    });
    
  } catch (error) {
    console.error("❌ Error sending connection request:", error.message);
    res.status(500).json({ error: "Server Error" });
  }
});

// Registration handler function
async function handleRegistration(req, res) {
  console.log("📥 Incoming Registration:", req.body);

  try {
    const { fullName, email, password, phone, residence, username } = req.body;

    // Basic Validation
    if (!fullName || !email || !password || !phone || !residence || !username) {
      return res.status(400).json({ 
        error: "All fields are required",
        details: {
          fullName: !fullName ? 'Full name is required' : null,
          email: !email ? 'Email is required' : null,
          password: !password ? 'Password is required' : null,
          phone: !phone ? 'Phone number is required' : null,
          residence: !residence ? 'Residence is required' : null,
          username: !username ? 'Username is required' : null
        }
      });
    }

    // Password complexity check
    if (password.length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters" });
    }

    // Check if email or username already exists
    const existingVolunteer = await Volunteer.findOne({ 
      $or: [ { email }, { username } ]
    });

    if (existingVolunteer) {
      return res.status(400).json({ error: "Email or Username already exists" });
    }

    // Save new volunteer (password will be hashed by the model's pre-save hook)
    const newVolunteer = new Volunteer({ 
      fullName, 
      email, 
      password,
      phone, 
      residence, 
      username 
    });

    const savedVolunteer = await newVolunteer.save();
    console.log("✅ Volunteer Saved:", savedVolunteer._id);
    
    res.status(201).json({ 
      message: "Volunteer registered successfully!", 
      success: true 
    });

  } catch (error) {
    console.error("❌ Error Saving Volunteer:", error);
    
    // Handle validation errors
    if (error.name === 'ValidationError') {
      const validationErrors = Object.values(error.errors).map(err => err.message);
      return res.status(400).json({ 
        error: "Validation error", 
        details: validationErrors 
      });
    }
    
    res.status(500).json({ error: "Server Error. Please try again later." });
  }
}

module.exports = router;
