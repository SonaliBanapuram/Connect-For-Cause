require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Volunteer = require('./models/Volunteer');
const Ngo = require('./models/Ngo');

// Connect to MongoDB
mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/volunteer-app')
  .then(() => console.log('MongoDB Connected'))
  .catch(err => console.error('MongoDB Connection Error:', err));

// Test function to verify login process
const testLogin = async (email, password, userType) => {
  try {
    console.log(`Testing login for ${email} (${userType})...`);
    
    let user;
    if (userType === 'volunteer') {
      user = await Volunteer.findOne({ email });
    } else {
      user = await Ngo.findOne({ email });
    }
    
    if (!user) {
      console.log('❌ User not found!');
      return;
    }
    
    console.log('✅ User found:', {
      id: user._id,
      email: user.email,
      name: user.fullName || user.organizationName || 'Unknown',
      hasPassword: !!user.password,
      passwordLength: user.password ? user.password.length : 0
    });

    // Check if the password is hashed
    const isHashed = user.password && user.password.length > 20;
    console.log('Password appears to be hashed:', isHashed);
    
    if (!isHashed) {
      console.log('❌ Password is not hashed! Fixing...');
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(password, salt);
      
      if (userType === 'volunteer') {
        await Volunteer.updateOne({ _id: user._id }, { password: hashedPassword });
      } else {
        await Ngo.updateOne({ _id: user._id }, { password: hashedPassword });
      }
      
      console.log('✅ Password has been hashed and updated');
      
      // Retrieve updated user
      if (userType === 'volunteer') {
        user = await Volunteer.findOne({ email });
      } else {
        user = await Ngo.findOne({ email });
      }
    }
    
    // Test password comparison
    const isMatch = await bcrypt.compare(password, user.password);
    console.log('Password match:', isMatch ? '✅ Success' : '❌ Failed');
    
    return { success: isMatch, user };
    
  } catch (error) {
    console.error('Login test error:', error);
    return { success: false, error };
  }
};

// Create a test account if needed
const createTestAccount = async (userType) => {
  try {
    const testEmail = userType === 'volunteer' ? 'testvolunteer@example.com' : 'testngo@example.com';
    const testPassword = 'password123';
    
    let existingUser;
    if (userType === 'volunteer') {
      existingUser = await Volunteer.findOne({ email: testEmail });
      
      if (!existingUser) {
        const newVolunteer = new Volunteer({
          fullName: 'Test Volunteer',
          email: testEmail,
          password: testPassword, // Will be hashed by pre-save hook
          username: 'testvolunteer',
          phone: '1234567890',
          residence: 'Test City',
          address: 'Test Address'
        });
        
        await newVolunteer.save();
        console.log('✅ Test volunteer account created');
      }
    } else {
      existingUser = await Ngo.findOne({ email: testEmail });
      
      if (!existingUser) {
        const newNgo = new Ngo({
          organizationName: 'Test NGO',
          email: testEmail,
          password: testPassword, // Will be hashed by pre-save hook
          contactPerson: 'Test Person',
          phone: '1234567890',
          address: 'Test Address',
          website: 'https://testngo.org',
          mission: 'Test Mission'
        });
        
        await newNgo.save();
        console.log('✅ Test NGO account created');
      }
    }
    
    return { email: testEmail, password: testPassword };
    
  } catch (error) {
    console.error('Error creating test account:', error);
    return null;
  }
};

const checkAndFixAllPasswords = async () => {
  console.log('Checking all user accounts for unhashed passwords...');
  
  // Check volunteer accounts
  const volunteers = await Volunteer.find({});
  console.log(`Found ${volunteers.length} volunteer accounts`);
  
  for (const volunteer of volunteers) {
    // Skip if password appears hashed already
    if (volunteer.password && volunteer.password.length > 20) continue;
    
    console.log(`Fixing password for volunteer: ${volunteer.email}`);
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash('defaultpassword', salt);
    await Volunteer.updateOne({ _id: volunteer._id }, { password: hashedPassword });
    console.log(`✅ Fixed password for ${volunteer.email}`);
  }
  
  // Check NGO accounts
  const ngos = await Ngo.find({});
  console.log(`Found ${ngos.length} NGO accounts`);
  
  for (const ngo of ngos) {
    // Skip if password appears hashed already
    if (ngo.password && ngo.password.length > 20) continue;
    
    console.log(`Fixing password for NGO: ${ngo.email}`);
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash('defaultpassword', salt);
    await Ngo.updateOne({ _id: ngo._id }, { password: hashedPassword });
    console.log(`✅ Fixed password for ${ngo.email}`);
  }
  
  console.log('Password check and fix complete');
};

// Run the tests
const runTests = async () => {
  // Create test accounts if they don't exist
  const testVolunteer = await createTestAccount('volunteer');
  const testNgo = await createTestAccount('ngo');
  
  // Check and fix any unhashed passwords
  await checkAndFixAllPasswords();
  
  // Test login with test accounts
  if (testVolunteer) {
    await testLogin(testVolunteer.email, testVolunteer.password, 'volunteer');
  }
  
  if (testNgo) {
    await testLogin(testNgo.email, testNgo.password, 'ngo');
  }
  
  // Test with custom credentials if provided
  if (process.argv.length >= 5) {
    const email = process.argv[2];
    const password = process.argv[3];
    const userType = process.argv[4];
    
    console.log(`\nTesting with provided credentials: ${email} (${userType})`);
    await testLogin(email, password, userType);
  }
  
  // Close the MongoDB connection
  await mongoose.connection.close();
  console.log('Tests completed');
};

runTests().catch(console.error);