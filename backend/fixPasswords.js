require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Volunteer = require('./models/Volunteer');
const Ngo = require('./models/Ngo');

async function fixPasswords() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected to MongoDB');

    // Fix Volunteer passwords
    const volunteers = await Volunteer.find({});
    console.log(`Found ${volunteers.length} volunteers`);
    
    let volunteerFixCount = 0;
    for (const volunteer of volunteers) {
      // Check if password already appears to be hashed (bcrypt hashes are long)
      if (volunteer.password && volunteer.password.length > 30) {
        console.log(`✓ Volunteer ${volunteer.email}: Password already hashed`);
        continue;
      }
      
      console.log(`Fixing password for volunteer: ${volunteer.email}`);
      
      // Either hash the existing password or set a default one
      let passwordToHash = volunteer.password || 'password123';
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(passwordToHash, salt);
      
      // Update the volunteer with the hashed password
      await Volunteer.updateOne(
        { _id: volunteer._id },
        { $set: { password: hashedPassword } }
      );
      
      volunteerFixCount++;
      console.log(`✅ Fixed password for ${volunteer.email}`);
    }

    // Fix NGO passwords
    const ngos = await Ngo.find({});
    console.log(`\nFound ${ngos.length} NGOs`);
    
    let ngoFixCount = 0;
    for (const ngo of ngos) {
      // Check if password already appears to be hashed
      if (ngo.password && ngo.password.length > 30) {
        console.log(`✓ NGO ${ngo.email}: Password already hashed`);
        continue;
      }
      
      console.log(`Fixing password for NGO: ${ngo.email}`);
      
      // Either hash the existing password or set a default one
      let passwordToHash = ngo.password || 'password123';
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(passwordToHash, salt);
      
      // Update the NGO with the hashed password
      await Ngo.updateOne(
        { _id: ngo._id },
        { $set: { password: hashedPassword } }
      );
      
      ngoFixCount++;
      console.log(`✅ Fixed password for ${ngo.email}`);
    }

    // Summary
    console.log('\n=== Password Fix Summary ===');
    console.log(`Total volunteers processed: ${volunteers.length}`);
    console.log(`Volunteers fixed: ${volunteerFixCount}`);
    console.log(`Total NGOs processed: ${ngos.length}`);
    console.log(`NGOs fixed: ${ngoFixCount}`);
    console.log('All passwords have been verified and fixed if needed');
    
    // Close MongoDB connection
    await mongoose.connection.close();
    console.log('MongoDB connection closed');
  } catch (error) {
    console.error('Error:', error);
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.close();
    }
    process.exit(1);
  }
}

// Run the script if directly executed
if (require.main === module) {
  fixPasswords().then(() => {
    console.log('Password fix completed successfully');
    process.exit(0);
  }).catch(err => {
    console.error('Password fix failed:', err);
    process.exit(1);
  });
}

module.exports = { fixPasswords };