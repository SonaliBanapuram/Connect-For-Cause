const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');

// Configure multer for file uploads with improved logging
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = path.resolve(__dirname, '../uploads/volunteer-files');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
      console.log('📁 Created upload directory:', uploadDir);
    }
    console.log('📂 Saving file to:', uploadDir);
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    const filename = uniqueSuffix + ext;
    console.log('📝 Generated filename:', filename, 'for:', file.originalname);
    cb(null, filename);
  }
});

const upload = multer({
  storage: storage,
  fileFilter: (req, file, cb) => {
    console.log('🔍 Processing file:', file.originalname, 'type:', file.mimetype);
    cb(null, true);
  },
  limits: {
    fileSize: 10 * 1024 * 1024 // 10MB limit
  }
}).array('files', 5);

// Upload files endpoint with verification
router.post('/files', authMiddleware, (req, res) => {
  console.log('📤 Upload request received');
  
  upload(req, res, async function(err) {
    if (err instanceof multer.MulterError) {
      console.error('❌ Multer error:', err);
      return res.status(400).json({ error: `Upload error: ${err.message}` });
    } else if (err) {
      console.error('❌ Unknown error:', err);
      return res.status(500).json({ error: 'Error uploading files' });
    }

    if (!req.files || req.files.length === 0) {
      console.log('⚠️ No files received');
      return res.status(400).json({ error: 'No files uploaded' });
    }

    const uploadedFiles = req.files.map(file => ({
      filename: file.filename,
      originalname: file.originalname,
      size: file.size,
      mimetype: file.mimetype,
      url: `/uploads/volunteer-files/${file.filename}`,
      path: file.path
    }));

    // Verify files were actually saved
    const verifiedFiles = await Promise.all(uploadedFiles.map(async file => {
      try {
        await fs.promises.access(file.path);
        console.log('✅ Verified file saved:', file.filename);
        return file;
      } catch (error) {
        console.error('❌ File not saved:', file.filename);
        return null;
      }
    }));

    const successfulUploads = verifiedFiles.filter(Boolean);

    // List contents of upload directory
    const uploadDir = path.resolve(__dirname, '../uploads/volunteer-files');
    fs.readdir(uploadDir, (err, files) => {
      if (err) {
        console.error('❌ Error reading upload directory:', err);
      } else {
        console.log('📚 Files in upload directory:', files);
      }
    });

    res.json({
      message: `Successfully uploaded ${successfulUploads.length} files`,
      files: successfulUploads
    });
  });
});

// Get uploaded files
router.get('/files', authMiddleware, async (req, res) => {
  try {
    const uploadDir = path.resolve(__dirname, '../uploads/volunteer-files');
    console.log('Reading files from:', uploadDir);

    if (!fs.existsSync(uploadDir)) {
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

module.exports = router;
