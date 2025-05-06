require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Volunteer = require('./models/Volunteer');

async function testVolunteerLogin() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');

    // Get all volunteers
    const volunteers = await Volunteer.find({});
    console.log('\n📊 Volunteers in database:');
    volunteers.forEach(v => {
      console.log(`- ${v.email} (Password length: ${v.password.length})`);
    });

    // Test login for each volunteer
    console.log('\n🔍 Testing login for each volunteer:');
    for (const volunteer of volunteers) {
      console.log(`\nTesting login for ${volunteer.email}:`);
      
      // Try to find the volunteer by email
      const foundVolunteer = await Volunteer.findOne({ email: volunteer.email });
      console.log('Found in database:', foundVolunteer ? 'Yes' : 'No');
      
      if (foundVolunteer) {
        const testPassword = 'test123'; // Replace with actual plain password used during registration
        console.log('Stored password length:', foundVolunteer.password.length);
        console.log('Is password hashed:', foundVolunteer.password.length > 30);
        
        const isPasswordValid = await bcrypt.compare(testPassword, foundVolunteer.password);
        console.log('Password comparison test:', isPasswordValid ? '✅ Valid' : '❌ Invalid');
      }
    }

    // Close connection
    await mongoose.connection.close();
    console.log('\n✅ Test completed');
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

testVolunteerLogin();
