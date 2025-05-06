require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Volunteer = require('./models/Volunteer');

async function cleanupVolunteers() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');

    // Find and remove duplicate emails
    const duplicates = await Volunteer.aggregate([
      {
        $group: {
          _id: "$email",
          count: { $sum: 1 },
          ids: { $push: "$_id" }
        }
      },
      {
        $match: {
          count: { $gt: 1 }
        }
      }
    ]);

    console.log('\n🔍 Found duplicate emails:');
    for (const dup of duplicates) {
      console.log(`- ${dup._id}: ${dup.count} occurrences`);
      // Keep the first one, delete the rest
      const [keepId, ...deleteIds] = dup.ids;
      await Volunteer.deleteMany({ _id: { $in: deleteIds } });
      console.log(`  Deleted ${deleteIds.length} duplicates`);
    }

    // Create a test volunteer account
    const testEmail = 'test@example.com';
    const testPassword = 'test123';
    
    // Check if test account exists
    const existingTest = await Volunteer.findOne({ email: testEmail });
    if (existingTest) {
      console.log('\n🗑️ Removing existing test account');
      await Volunteer.deleteOne({ email: testEmail });
    }

    // Create new test account
    console.log('\n➕ Creating test volunteer account');
    const newVolunteer = new Volunteer({
      fullName: 'Test Volunteer',
      email: testEmail,
      password: testPassword,
      phone: '1234567890',
      residence: 'Test City',
      username: 'testvolunteer'
    });
    await newVolunteer.save();
    console.log('✅ Test account created');

    // Close connection
    await mongoose.connection.close();
    console.log('\n✅ Cleanup completed');
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

cleanupVolunteers(); 