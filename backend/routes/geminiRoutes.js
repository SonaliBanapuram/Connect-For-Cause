const express = require('express');
const router = express.Router();
const { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } = require('@google/generative-ai');
const authMiddleware = require('../middleware/authMiddleware');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const Report = require('../models/Report');

// Initialize Gemini AI with API key
const API_KEY = process.env.GEMINI_API_KEY;
let genAI;

// Create reports directory if it doesn't exist
const reportsDir = path.join(__dirname, '../uploads/reports');
if (!fs.existsSync(reportsDir)) {
  fs.mkdirSync(reportsDir, { recursive: true });
}

try {
  genAI = new GoogleGenerativeAI(API_KEY);
} catch (error) {
  console.error('Error initializing Gemini API:', error);
}

// Helper functions for models with multiple fallback options
const getGeminiModel = () => {
  if (!genAI) throw new Error('Gemini API not initialized. Check your API key.');
  
  // Try these models in order until one works
  const textModelOptions = [
    "gemini-1.0-pro", // Prioritize Gemini 1.0 model
    "gemini-pro",     // Fall back to most widely available
    "gemini-1.5-pro", // Last fallback option
  ];
  
  // Log available model being used (will be first successful one)
  for (const modelName of textModelOptions) {
    try {
      console.log(`Attempting to use model: ${modelName}`);
      return genAI.getGenerativeModel({ 
        model: modelName,
        safetySettings: [
          {
            category: HarmCategory.HARM_CATEGORY_HARASSMENT,
            threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
          },
          {
            category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
            threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
          },
        ],
        generationConfig: {
          temperature: 0.7,
          topP: 0.9,
          topK: 40,
        },
      });
    } catch (e) {
      console.warn(`Failed to initialize model ${modelName}: ${e.message}`);
      // Continue to next model option
    }
  }
  
  // If we get here, none of the models worked
  throw new Error('No available text models found. Please check your API key permissions.');
};

const getVisionModel = () => {
  if (!genAI) throw new Error('Gemini API not initialized. Check your API key.');
  
  // Try these vision models in order until one works
  const visionModelOptions = [
    "gemini-1.0-pro-vision", // Prioritize Gemini 1.0 vision model
    "gemini-pro-vision",     // Fall back to most widely available
    "gemini-1.5-pro-vision", // Last fallback option
  ];
  
  // Try each model
  for (const modelName of visionModelOptions) {
    try {
      console.log(`Attempting to use vision model: ${modelName}`);
      return genAI.getGenerativeModel({ 
        model: modelName,
        safetySettings: [
          {
            category: HarmCategory.HARM_CATEGORY_HARASSMENT,
            threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
          },
          {
            category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
            threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
          },
        ],
        generationConfig: {
          temperature: 0.7,
          topP: 0.9,
          maxOutputTokens: 4096,
        },
      });
    } catch (e) {
      console.warn(`Failed to initialize vision model ${modelName}: ${e.message}`);
      // Continue to next model option
    }
  }
  
  // If we get here, none of the models worked
  throw new Error('No available vision models found. Please check your API key permissions.');
};

// Configure multer for image uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = path.join(__dirname, '../uploads/vision-analysis');
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  }
});

// Interactive chat endpoint with suggestions
router.post('/chat', authMiddleware, async (req, res) => {
  try {
    const { messages, selectedSuggestion } = req.body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Messages array is required' });
    }

    if (!API_KEY) {
      return res.status(500).json({ error: 'Gemini API key not configured' });
    }

    const model = getGeminiModel();
    
    // Format chat history properly for the model
    const formattedHistory = messages.slice(0, -1).map(msg => ({
      role: msg.role === 'user' ? 'user' : 'model',
      parts: [{ text: msg.content }]
    }));

    const chat = model.startChat({
      history: formattedHistory,
      generationConfig: {
        temperature: 0.7,
        topK: 40,
        topP: 0.95,
        maxOutputTokens: 2048,
      }
    });

    // Generate response based on the latest message or selected suggestion
    const userInput = selectedSuggestion || messages[messages.length - 1].content;
    
    const result = await chat.sendMessage(userInput);
    const response = await result.response;
    const text = response.text();

    // Generate contextual suggestions based on the conversation
    const suggestionsPrompt = `Based on the following conversation, generate 3 relevant follow-up questions or actions the user might want to take. Format them as a JSON array of strings.
    
    Conversation:
    ${messages.map(m => `${m.role}: ${m.content}`).join('\n')}
    Response: ${text}`;

    const suggestionsResult = await model.generateContent(suggestionsPrompt);
    const suggestionsText = await suggestionsResult.response.text();
    let suggestions = [];
    
    try {
      // Handle various ways the model might return JSON
      const cleanedText = suggestionsText.replace(/```json\n?|\n?```/g, '').trim();
      suggestions = JSON.parse(cleanedText);
      
      if (!Array.isArray(suggestions)) {
        throw new Error('Suggestions not in array format');
      }
    } catch (e) {
      console.warn('Failed to parse suggestions:', e);
      // Extract potential suggestions using regex as fallback
      const regex = /"([^"]*)"/g;
      const matches = suggestionsText.match(regex);
      if (matches) {
        suggestions = matches.slice(0, 3).map(m => m.replace(/"/g, ''));
      } else {
        suggestions = [];
      }
    }

    res.json({
      message: text,
      role: 'assistant',
      suggestions: suggestions.slice(0, 3)
    });
  } catch (error) {
    console.error('Gemini API Error:', error);
    res.status(500).json({
      error: 'Error communicating with Gemini API',
      details: error.message
    });
  }
});

// Image generation endpoint (using text-to-text for image suggestions)
router.post('/suggest-image', authMiddleware, async (req, res) => {
  try {
    const { prompt } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    if (!API_KEY) {
      return res.status(500).json({ error: 'Gemini API key not configured' });
    }

    const model = getGeminiModel();
    const result = await model.generateContent({
      contents: [{
        parts: [{
          text: `Suggest a detailed image description for: ${prompt}. 
                Focus on visual elements like colors, composition, lighting, and style.
                Keep it concise but descriptive.`
        }]
      }]
    });

    const response = await result.response;
    const suggestion = response.text();

    res.json({
      suggestion,
      prompt
    });
  } catch (error) {
    console.error('Gemini API Error:', error);
    res.status(500).json({
      error: 'Error generating image suggestion',
      details: error.message
    });
  }
});

// Context-aware volunteering advice endpoint
router.post('/volunteer-advice', authMiddleware, async (req, res) => {
  try {
    const { query, userContext } = req.body;

    if (!query) {
      return res.status(400).json({ error: 'Query is required' });
    }

    if (!API_KEY) {
      return res.status(500).json({ error: 'Gemini API key not configured' });
    }

    const model = getGeminiModel();
    const result = await model.generateContent({
      contents: [{
        parts: [{
          text: `As a volunteering expert, provide advice for the following situation:
                User Query: ${query}
                ${userContext ? `User Context: ${JSON.stringify(userContext)}` : ''}
                Please provide practical, actionable advice that is specific to the situation.`
        }]
      }]
    });

    const response = await result.response;
    const advice = response.text();

    res.json({
      advice,
      query
    });
  } catch (error) {
    console.error('Gemini API Error:', error);
    res.status(500).json({
      error: 'Error generating volunteering advice',
      details: error.message
    });
  }
});

// NGO matching suggestions endpoint
router.post('/ngo-matching', authMiddleware, async (req, res) => {
  try {
    const { volunteerProfile, availableNGOs } = req.body;

    if (!volunteerProfile || !availableNGOs || !Array.isArray(availableNGOs)) {
      return res.status(400).json({ error: 'Volunteer profile and NGO list are required' });
    }

    if (!API_KEY) {
      return res.status(500).json({ error: 'Gemini API key not configured' });
    }

    const model = getGeminiModel();
    const result = await model.generateContent({
      contents: [{
        parts: [{
          text: `As a volunteer matching expert, analyze this volunteer's profile and suggest the best matching NGOs:
                Volunteer Profile: ${JSON.stringify(volunteerProfile)}
                Available NGOs: ${JSON.stringify(availableNGOs)}
                For each suggested NGO, explain why it's a good match based on the volunteer's skills, interests, and availability.`
        }]
      }]
    });

    const response = await result.response;
    const suggestions = response.text();

    res.json({
      suggestions,
      volunteerProfile: volunteerProfile.email
    });
  } catch (error) {
    console.error('Gemini API Error:', error);
    res.status(500).json({
      error: 'Error generating NGO matches',
      details: error.message
    });
  }
});

// Vision Analysis endpoint
router.post('/analyze-image', authMiddleware, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image uploaded' });
    }

    if (!API_KEY) {
      return res.status(500).json({ error: 'Gemini API key not configured' });
    }

    // Read the image file
    const imageData = await fs.promises.readFile(req.file.path);
    const imageBase64 = imageData.toString('base64');
    const mimeType = req.file.mimetype;

    const model = getVisionModel();
    const prompt = req.body.prompt || "Analyze this image and describe what you see in detail.";

    const result = await model.generateContent([
      { text: prompt },
      {
        inlineData: {
          data: imageBase64,
          mimeType
        }
      }
    ]);

    const response = await result.response;
    const analysis = response.text();

    // Clean up uploaded file
    fs.unlink(req.file.path, (err) => {
      if (err) console.error('Error deleting temporary file:', err);
    });

    res.json({
      analysis,
      prompt
    });
  } catch (error) {
    console.error('Vision API Error:', error);
    res.status(500).json({
      error: 'Error analyzing image',
      details: error.message
    });
  }
});

// Multimodal Chat endpoint
router.post('/chat-with-image', authMiddleware, upload.single('image'), async (req, res) => {
  try {
    const { messages } = req.body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Messages array is required' });
    }

    if (!API_KEY) {
      return res.status(500).json({ error: 'Gemini API key not configured' });
    }

    const model = getVisionModel();
    let parts = [];

    // Add text messages properly formatted
    const lastMessage = messages[messages.length - 1];
    parts.push({ text: lastMessage.content });

    // Add image if provided
    if (req.file) {
      const imageData = await fs.promises.readFile(req.file.path);
      const imageBase64 = imageData.toString('base64');
      parts.push({
        inlineData: {
          data: imageBase64,
          mimeType: req.file.mimetype
        }
      });

      // Clean up uploaded file
      fs.unlink(req.file.path, (err) => {
        if (err) console.error('Error deleting temporary file:', err);
      });
    }

    // Format history for chat context if there are previous messages
    let formattedHistory = [];
    if (messages.length > 1) {
      formattedHistory = messages.slice(0, -1).map(msg => ({
        role: msg.role === 'user' ? 'user' : 'model',
        parts: [{ text: msg.content }]
      }));
    }

    // Use chat history if available
    let result;
    if (formattedHistory.length > 0) {
      const chat = model.startChat({ history: formattedHistory });
      result = await chat.sendMessage(parts);
    } else {
      result = await model.generateContent(parts);
    }

    const response = await result.response;
    const text = response.text();

    res.json({
      message: text,
      role: 'assistant'
    });
  } catch (error) {
    console.error('Vision Chat Error:', error);
    res.status(500).json({
      error: 'Error in vision chat',
      details: error.message
    });
  }
});

// Project document analysis endpoint
router.post('/analyze-documents', authMiddleware, upload.array('documents', 5), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'No documents uploaded' });
    }

    if (!API_KEY) {
      return res.status(500).json({ error: 'Gemini API key not configured' });
    }

    const model = getVisionModel();
    const analyses = [];

    for (const file of req.files) {
      if (file.mimetype.startsWith('image/')) {
        const imageData = await fs.promises.readFile(file.path);
        const imageBase64 = imageData.toString('base64');

        const result = await model.generateContent([
          { text: "Analyze this document/image and extract key information:" },
          {
            inlineData: {
              data: imageBase64,
              mimeType: file.mimetype
            }
          }
        ]);

        const response = await result.response;
        analyses.push({
          filename: file.originalname,
          analysis: response.text()
        });

        // Clean up uploaded file
        fs.unlink(file.path, (err) => {
          if (err) console.error('Error deleting temporary file:', err);
        });
      }
    }

    res.json({
      analyses
    });
  } catch (error) {
    console.error('Document Analysis Error:', error);
    res.status(500).json({
      error: 'Error analyzing documents',
      details: error.message
    });
  }
});

// Health report generation endpoint
router.post('/generate-health-report', authMiddleware, async (req, res) => {
  try {
    const { prompt, reportData, ngoId } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    if (!API_KEY) {
      return res.status(500).json({ error: 'Gemini API key not configured' });
    }

    const model = getGeminiModel();
    
    // Construct effective prompt with any additional report data
    const effectivePrompt = reportData 
      ? `${prompt}\n\nReport Data: ${JSON.stringify(reportData)}`
      : prompt;

    const result = await model.generateContent({
      contents: [{
        parts: [{ text: effectivePrompt }]
      }]
    });

    const response = await result.response;
    const reportText = response.text();

    res.json({
      report: reportText,
      prompt: prompt,
      savedReportId: null // Will be populated if save requested
    });
  } catch (error) {
    console.error('Health Report Generation Error:', error);
    res.status(500).json({
      error: 'Error generating health report',
      details: error.message
    });
  }
});

// New endpoint to save generated report
router.post('/save-report', authMiddleware, async (req, res) => {
  try {
    const { reportContent, title, ngoId } = req.body;

    if (!reportContent || !title || !ngoId) {
      return res.status(400).json({ error: 'Report content, title, and ngoId are required' });
    }

    // Create a unique filename
    const filename = `report-${Date.now()}.html`;
    const filepath = path.join(reportsDir, filename);

    // Generate HTML content for the report
    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
    <title>${title}</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 40px; line-height: 1.6; }
        h1 { color: #333; }
        .report-container { max-width: 800px; margin: 0 auto; }
        .footer { margin-top: 40px; text-align: center; color: #666; font-size: 0.8em; }
    </style>
</head>
<body>
    <div class="report-container">
        <h1>${title}</h1>
        <div class="report-content">
            ${reportContent.replace(/\n/g, '<br>')}
        </div>
        <div class="footer">
            <p>Generated by Care4Community AI on ${new Date().toLocaleDateString()}</p>
        </div>
    </div>
</body>
</html>`;

    // Save the HTML file
    await fs.promises.writeFile(filepath, htmlContent);

    // Create a report entry in the database
    const report = new Report({
      volunteerId: req.user._id, // Assuming user ID from auth middleware
      ngoId: ngoId,
      title: title,
      description: "AI-generated health report",
      hours: 0, // This could be set as needed
      status: 'approved',
      attachments: [{
        filename: filename,
        path: filepath,
        uploadedAt: new Date()
      }],
      isNgoReport: true,
      reportType: 'ngo_report',
      visibility: 'ngo_only'
    });

    await report.save();

    res.json({
      success: true,
      reportId: report._id,
      message: 'Report successfully saved',
      downloadUrl: `/api/gemini/download-report/${report._id}`
    });
  } catch (error) {
    console.error('Save Report Error:', error);
    res.status(500).json({
      error: 'Error saving report',
      details: error.message
    });
  }
});

// Endpoint to download a saved report
router.get('/download-report/:reportId', authMiddleware, async (req, res) => {
  try {
    const report = await Report.findById(req.params.reportId);
    
    if (!report || !report.attachments || report.attachments.length === 0) {
      return res.status(404).json({ error: 'Report not found or has no attachments' });
    }

    // Check permissions based on visibility settings
    const isOwner = report.volunteerId.toString() === req.user._id.toString();
    const isFromNgo = req.user.ngoId && report.ngoId.toString() === req.user.ngoId.toString();
    
    if (!isOwner && !isFromNgo && report.visibility !== 'all_volunteers') {
      return res.status(403).json({ error: 'You do not have permission to access this report' });
    }

    const attachment = report.attachments[0]; // Get the first attachment
    
    // Check if file exists
    if (!fs.existsSync(attachment.path)) {
      return res.status(404).json({ error: 'Report file not found' });
    }

    // Set headers for downloading
    res.setHeader('Content-Disposition', `attachment; filename=${attachment.filename}`);
    res.setHeader('Content-Type', 'text/html');
    
    // Create read stream and pipe to response
    const fileStream = fs.createReadStream(attachment.path);
    
    // Log the download
    console.log(`Report ${report._id} downloaded by user ${req.user._id}`);
    
    // Send the file to the client
    fileStream.pipe(res);
    
    // Update the report to include download information
    report.lastDownloaded = new Date();
    report.downloadCount = (report.downloadCount || 0) + 1;
    await report.save();
  } catch (error) {
    console.error('Download Report Error:', error);
    res.status(500).json({
      error: 'Error downloading report',
      details: error.message
    });
  }
});

// Endpoint to confirm report download
router.post('/confirm-download/:reportId', authMiddleware, async (req, res) => {
  try {
    const report = await Report.findById(req.params.reportId);
    
    if (!report) {
      return res.status(404).json({ error: 'Report not found' });
    }
    
    res.json({ 
      success: true,
      message: 'Report downloaded successfully and saved in the backend',
      reportDetails: {
        title: report.title,
        downloadCount: report.downloadCount,
        lastDownloaded: report.lastDownloaded
      }
    });
  } catch (error) {
    console.error('Download Confirmation Error:', error);
    res.status(500).json({
      error: 'Error confirming download',
      details: error.message
    });
  }
});

// Endpoint to get all user's saved reports
router.get('/user-reports', authMiddleware, async (req, res) => {
  try {
    let query = {};
    
    // If the user is from an NGO, show all reports for that NGO
    if (req.user.ngoId) {
      query = { ngoId: req.user.ngoId };
    } else {
      // For volunteers, show only their reports and reports with appropriate visibility
      query = {
        $or: [
          { volunteerId: req.user._id }, // Their own reports
          { visibility: 'all_volunteers' } // Reports visible to all volunteers
        ]
      };
    }
    
    const reports = await Report.find(query)
      .select('title description date status attachments')
      .sort({ createdAt: -1 });
    
    res.json({ reports });
  } catch (error) {
    console.error('Get Reports Error:', error);
    res.status(500).json({
      error: 'Error retrieving reports',
      details: error.message
    });
  }
});

module.exports = router;