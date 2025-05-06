require('dotenv').config();
const mongoose = require('mongoose');
const axios = require('axios');
const bcrypt = require('bcryptjs');
const Volunteer = require('./models/Volunteer');

const API_URL = 'http://localhost:5000';
const TEST_VOLUNTEER = {
  fullName: 'Test User',
  email: 'testuser@example.com',
  password: 'TestPass123',
  phone: '1234567890',
  residence: 'Test City',
  username: 'testuser123'
};

async function testLoginSystem() {
  try {
    // 1. Connect to MongoDB
    await mongoose.connect(process.env.MONGO_URI);
    console.log('✅ Connected to MongoDB');

    // 2. Clean up any existing test user
    await Volunteer.deleteOne({ email: TEST_VOLUNTEER.email });
    console.log('🧹 Cleaned up existing test user');

    // 3. Register new volunteer directly in database
    const newVolunteer = new Volunteer(TEST_VOLUNTEER);
    await newVolunteer.save();
    console.log('👤 Created test volunteer:', TEST_VOLUNTEER.email);

    // 4. Verify the volunteer in database
    const savedVolunteer = await Volunteer.findOne({ email: TEST_VOLUNTEER.email });
    console.log('\n📊 Saved Volunteer Details:');
    console.log('- Email:', savedVolunteer.email);
    console.log('- Password Length:', savedVolunteer.password.length);
    console.log('- Is Password Hashed:', savedVolunteer.password.length > 30);

    // 5. Test login endpoint
    console.log('\n🔑 Testing login endpoint...');
    try {
      const loginResponse = await axios.post(`${API_URL}/api/auth/login`, {
        email: TEST_VOLUNTEER.email,
        password: TEST_VOLUNTEER.password,
        userType: 'volunteer'
      });

      console.log('\n✅ Login Response:');
      console.log('Status:', loginResponse.status);
      console.log('Message:', loginResponse.data.message);
      console.log('Has Token:', !!loginResponse.data.token);
      console.log('User Data:', loginResponse.data.user ? 'Present' : 'Missing');

    } catch (error) {
      console.error('\n❌ Login Request Failed:');
      if (error.response) {
        console.error('Status:', error.response.status);
        console.error('Error:', error.response.data);
      } else {
        console.error('Error:', error.message);
      }
    }

    // 6. Test password verification
    console.log('\n🔐 Testing password verification...');
    const verifyVolunteer = await Volunteer.findOne({ email: TEST_VOLUNTEER.email });
    const passwordValid = await bcrypt.compare(TEST_VOLUNTEER.password, verifyVolunteer.password);
    console.log('Password Verification:', passwordValid ? 'Success' : 'Failed');

    // Cleanup
    await mongoose.connection.close();
    console.log('\n✅ Test completed');

  } catch (error) {
    console.error('\n❌ Test Error:', error);
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.close();
    }
    process.exit(1);
  }
}

// Run the test
testLoginSystem(); 