require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const multer = require('multer');
const http = require('http');
const session = require('express-session');
const MongoStore = require('connect-mongo');

const app = express();
const PORT = process.env.PORT || 5000;

// Session Configuration
app.use(session({
  secret: process.env.SESSION_SECRET || 'default_session_secret',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({
    mongoUrl: process.env.MONGO_URI,
    collectionName: 'sessions',
    ttl: 7 * 24 * 60 * 60 // 7 days session expiry
  }),
  cookie: { 
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days in milliseconds
  }
}));

// Middleware
app.use(express.json());
app.use(cors({
  origin: ['http://localhost:3000'],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['Content-Disposition']
}));

// Create required upload directories with absolute paths
const uploadDirs = [
  path.resolve(__dirname, 'uploads'),
  path.resolve(__dirname, 'uploads/volunteer-files'),
  path.resolve(__dirname, 'uploads/profiles')
];

// Ensure all upload directories exist
uploadDirs.forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    console.log('Created directory:', dir);
  } else {
    console.log('Directory exists:', dir);
  }
});

// MongoDB Connection with improved error handling and reconnect logic
console.log("Attempting to connect to MongoDB...");
const connectWithRetry = () => {
  mongoose.connect(process.env.MONGO_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    connectTimeoutMS: 10000,
    family: 4 // Use IPv4, skip trying IPv6
  })
  .then(() => {
    console.log("✅ MongoDB Connected");
  })
  .catch(err => {
    console.error("❌ MongoDB Connection Error:", err.message);
    console.log("Retrying connection in 5 seconds...");
    setTimeout(connectWithRetry, 5000);
  });
};

// Initial connection
connectWithRetry();

// Handle MongoDB connection events
mongoose.connection.on('error', err => {
  console.error('MongoDB connection error:', err);
});

mongoose.connection.on('disconnected', () => {
  console.log('MongoDB disconnected, attempting to reconnect...');
  connectWithRetry();
});

mongoose.connection.on('reconnected', () => {
  console.log('MongoDB reconnected successfully');
});

// Import routes
const requestRoutes = require('./routes/requestRoutes');
const ngoRoutes = require('./routes/ngoRoutes');
const authRoutes = require('./routes/authRoutes');
const volunteerRoutes = require('./routes/volunteerRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const scheduleRoutes = require('./routes/scheduleRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const geminiRoutes = require('./routes/geminiRoutes');

// Initialize Gemini with API configuration
const { GoogleGenerativeAI } = require('@google/generative-ai');
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Test Gemini connection with simple generation
const testGeminiConnection = async () => {
  try {
    // Try multiple model options to ensure compatibility
    const modelOptions = [
      "gemini-pro",      // Most widely available
      "gemini-1.5-pro",  // Newer model
      "gemini-1.0-pro"   // Legacy model
    ];
    
    let connected = false;
    let lastError = null;
    
    // Try each model until one works
    for (const modelName of modelOptions) {
      try {
        console.log(`Testing connection with model: ${modelName}`);
        const model = genAI.getGenerativeModel({ model: modelName });
        const prompt = "Test connection";
        const result = await model.generateContent([{ text: prompt }]);
        const response = await result.response;
        console.log(`✨ Gemini API Connected Successfully using model: ${modelName}`);
        console.log('🤖 AI Assistant is ready to help');
        connected = true;
        break; // Exit the loop if successful
      } catch (modelError) {
        console.warn(`Could not connect using model ${modelName}: ${modelError.message}`);
        lastError = modelError;
      }
    }
    
    if (!connected) {
      throw lastError || new Error('Failed to connect with any available Gemini model');
    }
    
    return true;
  } catch (error) {
    console.error('❌ Failed to connect to Gemini API:', error.message);
    // Don't fail server start if Gemini is not available
    return true;
  }
};

// API Routes
app.use('/api/requests', requestRoutes);
app.use('/api/ngos', ngoRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/volunteers', volunteerRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/schedule', scheduleRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/gemini', geminiRoutes);

// Direct routes for frontend compatibility
app.use('/login', authRoutes);
app.use('/register', volunteerRoutes);

// Configure static file serving with proper permissions
app.use('/uploads', express.static(path.resolve(__dirname, 'uploads'), {
  fallthrough: true,
  dotfiles: 'ignore',
  setHeaders: (res) => {
    res.set('Access-Control-Allow-Origin', '*');
  }
}));

// More specific static routes
app.use('/uploads/volunteer-files', express.static(path.resolve(__dirname, 'uploads/volunteer-files')));
app.use('/uploads/profiles', express.static(path.resolve(__dirname, 'uploads/profiles')));

// Global error handling for file uploads
app.use((err, req, res, next) => {
  console.error('Error:', err);
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File is too large. Maximum size is 10MB.' });
    }
    return res.status(400).json({ error: err.message });
  } else if (err) {
    return res.status(500).json({ error: 'Server error during file upload' });
  }
  next();
});

// Health check
app.get("/", (req, res) => {
  res.send("🌟 Backend Server is Running...");
});

// Function to find an available port
const findAvailablePort = async (startPort) => {
  const isPortAvailable = (port) => {
    return new Promise((resolve) => {
      const server = http.createServer();
      server.listen(port, () => {
        server.close(() => resolve(true));
      });
      server.on('error', () => resolve(false));
    });
  };

  let port = startPort;
  while (!(await isPortAvailable(port))) {
    port++;
    if (port > startPort + 10) {
      throw new Error('No available ports found in range');
    }
  }
  return port;
};

// Start server with port availability check
const startServer = async () => {
  try {
    const geminiConnected = await testGeminiConnection();
    if (!geminiConnected) {
      throw new Error('Gemini API connection failed');
    }

    const availablePort = await findAvailablePort(PORT);
    app.listen(availablePort, () => {
      console.log(`🚀 Server running at http://localhost:${availablePort}`);
      if (availablePort !== PORT) {
        console.log(`⚠️ Original port ${PORT} was in use, using port ${availablePort} instead`);
      }
      console.log('Upload directories:');
      uploadDirs.forEach(dir => {
        console.log(`- ${dir} (exists: ${fs.existsSync(dir)})`);
      });
    });
  } catch (error) {
    console.error('❌ Failed to start server:', error.message);
    process.exit(1);
  }
};

startServer();
