const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const Volunteer = require('../models/Volunteer');
const Ngo = require('../models/Ngo');

// Login Route - handles both /login and /api/auth/login
router.post('/login', async (req, res) => {
  try {
    console.log('Login request received:', req.body);
    const { email, password, userType } = req.body;

    // Detailed logging
    console.log(`Attempting login for: ${email} as ${userType || 'unspecified userType'}`);

    // Basic validation
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    let user;
    let actualUserType;

    // If userType is specified, check only that type
    if (userType === 'volunteer') {
      user = await Volunteer.findOne({ email });
      actualUserType = 'volunteer';
    } else if (userType === 'ngo') {
      user = await Ngo.findOne({ email });
      actualUserType = 'ngo';
    } else {
      // If userType is not specified, try both
      user = await Volunteer.findOne({ email });
      if (user) {
        actualUserType = 'volunteer';
      } else {
        user = await Ngo.findOne({ email });
        actualUserType = 'ngo';
      }
    }

    if (!user) {
      console.log('User not found:', email);
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    // Debug log
    console.log(`User found: ${user.email}, Type: ${actualUserType}`);
    
    // Make sure password is accessible
    if (!user.password) {
      console.error('User has no password stored:', email);
      return res.status(401).json({ error: 'Account setup incomplete. Please reset your password.' });
    }
    
    // Password check with detailed error handling - using the model's matchPassword method
    try {
      const isPasswordValid = await user.matchPassword(password);
      
      if (!isPasswordValid) {
        console.log('Invalid password for:', email);
        return res.status(401).json({ error: 'Invalid credentials' });
      }
    } catch (passwordError) {
      console.error('Password comparison error:', passwordError);
      return res.status(500).json({ error: 'Error during authentication' });
    }

    // Generate Token with longer expiration
    const token = jwt.sign(
      { 
        id: user._id, 
        email: user.email, 
        userType: actualUserType,
        timestamp: Date.now() // Add timestamp to ensure uniqueness
      },
      process.env.JWT_SECRET || 'fallback_jwt_secret_for_development',
      { expiresIn: '7d' } // 7 days
    );

    // Prepare user data, ensuring userType is included
    const userData = user.toObject();
    delete userData.password;
    userData.userType = actualUserType;

    console.log('Login successful:', { email, userType: actualUserType });
    
    // Store user info in a session if using sessions
    if (req.session) {
      req.session.user = {
        id: user._id,
        email: user.email,
        userType: actualUserType
      };
    }
    
    res.json({
      token,
      user: userData,
      userType: actualUserType,
      message: 'Login successful'
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error during login' });
  }
});

module.exports = router;
