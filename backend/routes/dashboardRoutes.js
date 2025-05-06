const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const fse = require('fs-extra');
const authMiddleware = require('../middleware/authMiddleware');
const Report = require('../models/Report');
const Schedule = require('../models/Schedule');
const Volunteer = require('../models/Volunteer');
const Ngo = require('../models/Ngo');

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.resolve(__dirname, '../uploads/volunteer-files');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    console.log('Upload directory:', uploadDir);
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    // Generate a unique filename while preserving the original extension
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    const filename = uniqueSuffix + ext;
    console.log('Generated filename:', filename);
    cb(null, filename);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    // Log the incoming file
    console.log('Incoming file:', file);
    cb(null, true);
  }
});

// Quick Actions - Upload Files
router.post('/upload-files', authMiddleware, (req, res) => {
  console.log('Upload request received');
  
  upload.array('files', 5)(req, res, function(err) {
    if (err instanceof multer.MulterError) {
      console.error('Multer error:', err);
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    } else if (err) {
      console.error('Unknown error:', err);
      return res.status(500).json({ error: 'Error uploading files' });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    console.log('Files received:', req.files);

    const uploadedFiles = req.files.map(file => ({
      filename: file.filename,
      originalname: file.originalname,
      size: file.size,
      mimetype: file.mimetype,
      url: `/uploads/volunteer-files/${file.filename}`,
      path: file.path
    }));

    console.log('Processed files:', uploadedFiles);

    res.json({
      message: 'Files uploaded successfully',
      files: uploadedFiles
    });
  });
});

// Get uploaded files
router.get('/files', authMiddleware, async (req, res) => {
  try {
    const uploadDir = path.resolve(__dirname, '../uploads/volunteer-files');
    console.log('Reading files from:', uploadDir);

    if (!fs.existsSync(uploadDir)) {
      console.log('Upload directory does not exist');
      return res.json([]);
    }

    const files = await fs.promises.readdir(uploadDir);
    const fileDetails = await Promise.all(files.map(async filename => {
      const filePath = path.join(uploadDir, filename);
      const stats = await fs.promises.stat(filePath);

      return {
        filename,
        originalname: filename.substring(filename.indexOf('-') + 1),
        size: stats.size,
        uploadedAt: stats.mtime,
        url: `/uploads/volunteer-files/${filename}`
      };
    }));

    console.log('Found files:', fileDetails);
    res.json(fileDetails);
  } catch (error) {
    console.error('Error reading files:', error);
    res.status(500).json({ error: 'Error fetching files' });
  }
});

// Get Schedule
router.get('/schedule', authMiddleware, async (req, res) => {
  try {
    // Get volunteer's own schedules
    const personalSchedules = await Schedule.find({ 
      volunteerId: req.user.id,
      eventType: 'volunteer_schedule'
    })
    .populate('ngoId', 'organizationName')
    .sort({ date: 1, startTime: 1 });

    // Get volunteer's connected NGOs
    const volunteer = await Volunteer.findById(req.user.id);
    const connectedNGOIds = volunteer.connectedNGOs || [];

    // Get upcoming NGO events
    const ngoEvents = await Schedule.find({
      ngoId: { $in: connectedNGOIds },
      isNgoEvent: true,
      eventType: 'ngo_event',
      status: 'scheduled',
      date: { $gte: new Date() }
    })
    .populate('ngoId', 'organizationName')
    .populate('registeredVolunteers', 'fullName')
    .sort({ date: 1, startTime: 1 });

    // Get registered events
    const registeredEvents = await Schedule.find({
      registeredVolunteers: req.user.id,
      isNgoEvent: true,
      eventType: 'ngo_event'
    })
    .populate('ngoId', 'organizationName')
    .sort({ date: 1, startTime: 1 });

    res.json({
      personalSchedules,
      ngoEvents,
      registeredEvents,
      stats: {
        totalSchedules: personalSchedules.length,
        upcomingEvents: ngoEvents.length,
        registeredEvents: registeredEvents.length
      }
    });
  } catch (error) {
    console.error('Error fetching schedule:', error);
    res.status(500).json({ error: 'Error fetching schedule' });
  }
});

// Connect with NGOs
router.get('/available-ngos', authMiddleware, async (req, res) => {
  try {
    const volunteer = await Volunteer.findById(req.user.id);
    const connectedNGOIds = volunteer.connectedNGOs || [];
    
    const availableNGOs = await Ngo.find({
      _id: { $nin: connectedNGOIds },
      isVerified: true
    }).select('-password');
    
    res.json(availableNGOs);
  } catch (error) {
    res.status(500).json({ error: 'Error fetching available NGOs' });
  }
});

// View Reports - Enhanced to show both volunteer's reports and NGO reports
router.get('/reports', authMiddleware, async (req, res) => {
  try {
    // Get reports created by the volunteer
    const volunteerReports = await Report.find({ volunteerId: req.user.id })
      .populate('ngoId', 'organizationName')
      .sort({ createdAt: -1 });

    // Get volunteer's connected NGOs
    const volunteer = await Volunteer.findById(req.user.id);
    const connectedNGOIds = volunteer.connectedNGOs || [];

    // Get reports created by connected NGOs
    const ngoReports = await Report.find({
      ngoId: { $in: connectedNGOIds },
      $or: [
        // Reports specifically about this volunteer
        { volunteerId: req.user.id },
        // General NGO reports that should be visible to all connected volunteers
        { isNgoReport: true, visibility: 'all_volunteers' }
      ]
    }).populate('ngoId', 'organizationName')
      .populate('volunteerId', 'fullName')
      .sort({ createdAt: -1 });

    res.json({
      volunteerReports,
      ngoReports,
      stats: {
        totalReports: volunteerReports.length + ngoReports.length,
        personalReports: volunteerReports.length,
        ngoReports: ngoReports.length
      }
    });
  } catch (error) {
    console.error('Error fetching reports:', error);
    res.status(500).json({ error: 'Error fetching reports' });
  }
});

// Download report in various formats (JSON, PDF, or text)
router.get('/reports/:id/download/:format', authMiddleware, async (req, res) => {
  try {
    const { id, format } = req.params;
    
    // Find the report and check permissions
    const report = await Report.findById(id)
      .populate('ngoId', 'organizationName')
      .populate('volunteerId', 'fullName email');
    
    if (!report) {
      return res.status(404).json({ error: 'Report not found' });
    }
    
    // Check if user has permission to view this report
    const isOwner = report.volunteerId && report.volunteerId._id && report.volunteerId._id.toString() === req.user.id;
    const isNgoOwner = report.ngoId && report.ngoId._id && report.ngoId._id.toString() === req.user.id;
    const volunteer = await Volunteer.findById(req.user.id);
    const isConnectedToNgo = volunteer?.connectedNGOs?.includes(report.ngoId?._id);
    
    if (!isOwner && !isNgoOwner && !isConnectedToNgo) {
      return res.status(403).json({ error: 'You do not have permission to download this report' });
    }
    
    // Create a standardized filename with timestamp for uniqueness
    const timestamp = Date.now();
    const filename = `standard_report_report-${timestamp}-${Math.floor(Math.random() * 1000)}`; 
    
    // Format the report data based on requested format
    switch (format.toLowerCase()) {
      case 'json':
        // Simply return the JSON data
        res.attachment(`${filename}.json`);
        res.json(report);
        break;
        
      case 'pdf':
        try {
          // Generate a PDF document
          const doc = new PDFDocument();
          
          // Set response headers for PDF
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Disposition', `attachment; filename=${filename}.pdf`);
          
          // Pipe the PDF to the response
          doc.pipe(res);
          
          // Add content to the PDF
          doc.fontSize(25).text('Volunteer Report', { align: 'center' });
          doc.moveDown();
          
          doc.fontSize(16).text(`Title: ${report.title}`);
          doc.moveDown(0.5);
          
          if (report.volunteerId && report.volunteerId.fullName) {
            doc.fontSize(12).text(`Volunteer: ${report.volunteerId.fullName}`);
          }
          
          if (report.ngoId && report.ngoId.organizationName) {
            doc.fontSize(12).text(`NGO: ${report.ngoId.organizationName}`);
          }
          
          doc.fontSize(12).text(`Date: ${report.date ? new Date(report.date).toLocaleDateString() : 'N/A'}`);
          doc.fontSize(12).text(`Hours: ${report.hours || 'N/A'}`);
          doc.fontSize(12).text(`Status: ${report.status || 'N/A'}`);
          doc.moveDown();
          
          doc.fontSize(14).text('Description:', { underline: true });
          doc.fontSize(12).text(report.description || 'No description provided');
          doc.moveDown();
          
          // Add attachments information if any
          if (report.attachments && report.attachments.length > 0) {
            doc.fontSize(14).text('Attachments:', { underline: true });
            report.attachments.forEach(attachment => {
              doc.fontSize(12).text(`- ${attachment.filename || 'Unnamed attachment'}`);
            });
          }
          
          // Finalize the PDF and end the document
          doc.end();
        } catch (pdfError) {
          console.error('PDF generation error:', pdfError);
          return res.status(500).json({ error: 'Error generating PDF' });
        }
        break;
        
      case 'text':
        // Generate a text version of the report
        const textContent = `
Volunteer Report
===============
Title: ${report.title || 'Untitled'}
${report.volunteerId && report.volunteerId.fullName ? `Volunteer: ${report.volunteerId.fullName}` : ''}
${report.ngoId && report.ngoId.organizationName ? `NGO: ${report.ngoId.organizationName}` : ''}
Date: ${report.date ? new Date(report.date).toLocaleDateString() : 'N/A'}
Hours: ${report.hours || 'N/A'}
Status: ${report.status || 'N/A'}

Description:
${report.description || 'No description provided'}

${report.attachments && report.attachments.length > 0 ? 
  `Attachments:
${report.attachments.map(a => `- ${a.filename || 'Unnamed attachment'}`).join('\n')}` : ''}
        `.trim();
        
        res.setHeader('Content-Type', 'text/plain');
        res.setHeader('Content-Disposition', `attachment; filename=${filename}.txt`);
        res.send(textContent);
        break;
        
      default:
        return res.status(400).json({ error: 'Unsupported format. Use json, pdf, or text.' });
    }
  } catch (error) {
    console.error('Error downloading report:', error);
    res.status(500).json({ error: 'Error downloading report' });
  }
});

// Create new report
router.post('/reports', authMiddleware, upload.array('attachments', 5), async (req, res) => {
  try {
    const { title, description, hours, ngoId } = req.body;
    
    const attachments = req.files ? req.files.map(file => ({
      filename: file.filename,
      path: `/uploads/volunteer-files/${file.filename}`,
      uploadedAt: new Date()
    })) : [];

    const report = new Report({
      volunteerId: req.user.id,
      ngoId,
      title,
      description,
      hours: Number(hours),
      attachments
    });

    await report.save();
    const populatedReport = await Report.findById(report._id)
      .populate('ngoId', 'organizationName');

    res.status(201).json({
      message: 'Report created successfully',
      report: populatedReport
    });
  } catch (error) {
    console.error('Error creating report:', error);
    res.status(500).json({ error: 'Error creating report' });
  }
});

// Get dashboard stats
router.get('/stats', authMiddleware, async (req, res) => {
  try {
    const [reports, schedules, volunteer] = await Promise.all([
      Report.find({ volunteerId: req.user.id }),
      Schedule.find({ volunteerId: req.user.id }),
      Volunteer.findById(req.user.id).populate('connectedNGOs')
    ]);
    
    const stats = {
      totalHours: reports.reduce((sum, report) => sum + report.hours, 0),
      projectsCount: schedules.length,
      ngosConnected: volunteer.connectedNGOs?.length || 0,
      pendingReports: reports.filter(r => r.status === 'pending').length
    };
    
    res.json(stats);
  } catch (error) {
    res.status(500).json({ error: 'Error fetching dashboard stats' });
  }
});

module.exports = router;