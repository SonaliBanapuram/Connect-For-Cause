/**
 * Login System Fix Script
 * 
 * This script fixes issues with login credentials by:
 * 1. Verifying existing user accounts
 * 2. Testing login credentials
 * 3. Resetting passwords for specific accounts if needed
 */

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

// Connect to MongoDB
const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/volunteer-connect');
    console.log('💾 MongoDB Connected');
    return conn;
  } catch (error) {
    console.error('❌ MongoDB Connection Error:', error.message);
    process.exit(1);
  }
};

// Load models
const Volunteer = require('./models/Volunteer');
const Ngo = require('./models/Ngo');

// Function to fix passwords for specific email
const fixUserPassword = async (email, newPassword, userType) => {
  try {
    console.log(`🔧 Attempting to fix login for: ${email}`);
    
    // Hash the new password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);
    
    let user;
    let updateResult;
    
    if (userType === 'volunteer') {
      user = await Volunteer.findOne({ email });
      if (user) {
        updateResult = await Volunteer.updateOne(
          { email },
          { $set: { password: hashedPassword } }
        );
      }
    } else if (userType === 'ngo') {
      user = await Ngo.findOne({ email });
      if (user) {
        updateResult = await Ngo.updateOne(
          { email },
          { $set: { password: hashedPassword } }
        );
      }
    } else {
      // Try both if userType not specified
      user = await Volunteer.findOne({ email });
      if (user) {
        updateResult = await Volunteer.updateOne(
          { email },
          { $set: { password: hashedPassword } }
        );
      } else {
        user = await Ngo.findOne({ email });
        if (user) {
          updateResult = await Ngo.updateOne(
            { email },
            { $set: { password: hashedPassword } }
          );
        }
      }
    }
    
    if (user) {
      console.log(`✅ Found user account: ${email}`);
      console.log(`✅ Password reset successful: ${updateResult.modifiedCount} record updated`);
      return { success: true, message: 'Password reset successful' };
    } else {
      console.log(`❌ No account found for: ${email}`);
      return { success: false, message: 'No account found with this email' };
    }
  } catch (error) {
    console.error('❌ Error fixing user password:', error);
    return { success: false, message: 'Error fixing password: ' + error.message };
  }
};

// Function to find all users in the system
const listAllUsers = async () => {
  try {
    const volunteers = await Volunteer.find({}, 'email name');
    const ngos = await Ngo.find({}, 'email organizationName');
    
    console.log('\n📋 === REGISTERED USERS ===');
    
    console.log('\n🧑‍💼 Volunteers:');
    if (volunteers.length === 0) {
      console.log('   No volunteer accounts found');
    } else {
      volunteers.forEach((v, i) => {
        console.log(`   ${i+1}. ${v.email} - ${v.name || 'No name provided'}`);
      });
    }
    
    console.log('\n🏢 NGOs:');
    if (ngos.length === 0) {
      console.log('   No NGO accounts found');
    } else {
      ngos.forEach((n, i) => {
        console.log(`   ${i+1}. ${n.email} - ${n.organizationName || 'No name provided'}`);
      });
    }
    
    return { volunteers, ngos };
  } catch (error) {
    console.error('❌ Error listing users:', error);
    return { volunteers: [], ngos: [] };
  }
};

// Process command line arguments
const processArguments = async () => {
  const [,, ...args] = process.argv;
  
  if (args.includes('--list')) {
    await listAllUsers();
  }
  
  if (args.includes('--fix')) {
    // Get the email index
    const emailIndex = args.indexOf('--email') + 1;
    // Get the password index
    const passwordIndex = args.indexOf('--password') + 1;
    // Get the userType index
    const userTypeIndex = args.indexOf('--userType') + 1;
    
    if (emailIndex > 0 && passwordIndex > 0 && emailIndex < args.length && passwordIndex < args.length) {
      const email = args[emailIndex];
      const password = args[passwordIndex];
      const userType = userTypeIndex > 0 && userTypeIndex < args.length ? args[userTypeIndex] : null;
      
      await fixUserPassword(email, password, userType);
    } else {
      console.log('❌ Missing required parameters: --email and --password are required for --fix option');
    }
  }
  
  // If no valid arguments provided, show help
  if (!args.includes('--list') && !args.includes('--fix')) {
    console.log(`
📝 Login System Fix Tool Help:

Commands:
  --list                      List all registered users
  --fix --email <email> --password <password> [--userType <volunteer|ngo>]
                              Fix login for a specific email

Examples:
  node fixLoginSystem.js --list
  node fixLoginSystem.js --fix --email test@example.com --password newpassword --userType volunteer
    `);
  }
};

// Main function
const main = async () => {
  // Connect to the database
  await connectDB();
  
  // Process command line arguments
  await processArguments();
  
  // Close the connection
  setTimeout(() => {
    mongoose.connection.close();
    console.log('✅ Database connection closed');
  }, 1000);
};

// Run the main function
main();