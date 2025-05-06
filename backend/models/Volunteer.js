const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const volunteerSchema = new mongoose.Schema({
  fullName: { 
    type: String, 
    required: [true, 'Full name is required'],
    trim: true
  },
  email: { 
    type: String, 
    required: [true, 'Email is required'], 
    unique: true,
    lowercase: true,
    trim: true,
    match: [/^\w+([\.-]?\w+)*@\w+([\.-]?\w+)*(\.\w{2,3})+$/, 'Please enter a valid email']
  },
  password: {
    type: String,
    required: [true, 'Password is required'],
    minlength: [6, 'Password must be at least 6 characters']
  },
  username: {
    type: String,
    required: [true, 'Username is required'],
    unique: true,
    trim: true
  },
  phone: { 
    type: String, 
    required: [true, 'Phone number is required'],
    trim: true
  },
  residence: {
    type: String,
    required: [true, 'Residence is required'],
    trim: true
  },
  address: { 
    type: String,
    trim: true
  },
  organization: { 
    type: String,
    trim: true
  },
  skills: { 
    type: String,
    trim: true
  },
  availability: { 
    type: String,
    trim: true
  },
  interests: { 
    type: String,
    trim: true
  },
  addedByNGO: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Ngo'
  },
  status: {
    type: String,
    enum: ['active', 'inactive', 'pending'],
    default: 'active'
  },
  connectedNGOs: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Ngo'
  }],
  connectionRequests: [{
    ngoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ngo'
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected'],
      default: 'pending'
    },
    requestDate: {
      type: Date,
      default: Date.now
    },
    responseDate: Date,
    volunteerData: {
      name: String,
      email: String,
      phone: String,
      skills: String,
      interests: String
    }
  }],
  profileImage: {
    filename: String,
    path: String,
    uploadedAt: Date
  }
}, { 
  timestamps: true,
  runSettersOnQuery: true,
  strict: true
});

// Hash password before saving
volunteerSchema.pre('save', async function(next) {
  // Only hash the password if it's modified or new
  if (!this.isModified('password')) return next();
  
  try {
    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
    next();
  } catch (error) {
    next(error);
  }
});

// Method to check password validity
volunteerSchema.methods.matchPassword = async function(enteredPassword) {
  try {
    return await bcrypt.compare(enteredPassword, this.password);
  } catch (error) {
    console.error("Error comparing passwords:", error);
    return false;
  }
};

module.exports = mongoose.model("Volunteer", volunteerSchema);
