import mongoose, { Schema, Document } from 'mongoose';
import bcrypt from 'bcryptjs';

export interface IAISettings {
  defaultTone?: string;
  defaultLength?: string;
  includeHashtags?: boolean;
  includeEmojis?: boolean;
  customPrompt?: string;
}

export interface IVoiceSample {
  content: string;
  createdAt: Date;
}

export interface IVoiceAnalysis {
  tone?: string;
  avgLength?: string;
  usesEmojis?: boolean;
  usesHashtags?: boolean;
  keyTraits?: string[];
  suggestedPrompt?: string;
  analyzedAt?: Date;
  postsAnalyzed?: number;
}

export interface IQueueSettings {
  defaultPostTime?: string;
  timezone?: string;
  autoSchedule?: boolean;
  weekdayTimes?: string[];
  weekendTimes?: string[];
}

export interface IAIUsage {
  generationsUsed: number;
  lastResetDate: Date;
}

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  email: string;
  password?: string;
  name?: string;
  avatar?: string;
  avatarUrl?: string;
  tier: 'free' | 'starter' | 'creator' | 'pro' | 'agency';
  timezone?: string;
  googleId?: string;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  razorpayCustomerId?: string;
  razorpaySubscriptionId?: string;
  refreshToken?: string;
  inviteVerified?: boolean;
  socialAccounts?: mongoose.Types.ObjectId[];
  aiSettings?: IAISettings;
  voiceSamples?: IVoiceSample[];
  voiceAnalysis?: IVoiceAnalysis;
  queueSettings?: IQueueSettings;
  aiUsage?: IAIUsage;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

const userSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please use a valid email address'],
    },
    password: {
      type: String,
      minlength: [8, 'Password must be at least 8 characters'],
      select: false,
    },
    name: {
      type: String,
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    avatar: {
      type: String,
      maxlength: [500, 'Avatar URL cannot exceed 500 characters'],
    },
    avatarUrl: {
      type: String,
      maxlength: [500, 'Avatar URL cannot exceed 500 characters'],
    },
    tier: {
      type: String,
      enum: ['free', 'starter', 'creator', 'pro', 'agency'],
      default: 'free',
    },
    timezone: {
      type: String,
      default: 'UTC',
    },
    googleId: {
      type: String,
      sparse: true,
      unique: true,
    },
    stripeCustomerId: String,
    stripeSubscriptionId: String,
    razorpayCustomerId: {
      type: String,
      sparse: true,
    },
    razorpaySubscriptionId: {
      type: String,
      sparse: true,
    },
    refreshToken: {
      type: String,
      select: false,
    },
    inviteVerified: {
      type: Boolean,
      default: false,
    },
    socialAccounts: [{
      type: Schema.Types.ObjectId,
      ref: 'SocialAccount',
    }],
    aiSettings: {
      defaultTone: { type: String, default: 'professional' },
      defaultLength: { type: String, default: 'medium' },
      includeHashtags: { type: Boolean, default: true },
      includeEmojis: { type: Boolean, default: false },
      customPrompt: String,
    },
    voiceSamples: [{
      content: String,
      createdAt: { type: Date, default: Date.now },
    }],
    voiceAnalysis: {
      tone: String,
      avgLength: String,
      usesEmojis: Boolean,
      usesHashtags: Boolean,
      keyTraits: [String],
      suggestedPrompt: String,
      analyzedAt: Date,
      postsAnalyzed: Number,
    },
    queueSettings: {
      defaultPostTime: { type: String, default: '09:00' },
      timezone: { type: String, default: 'UTC' },
      autoSchedule: { type: Boolean, default: false },
      weekdayTimes: { type: [String], default: ['09:00', '12:00', '18:00'] },
      weekendTimes: { type: [String], default: ['10:00', '15:00'] },
    },
    aiUsage: {
      generationsUsed: { type: Number, default: 0 },
      lastResetDate: { type: Date, default: Date.now },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_, ret: Record<string, unknown>) => {
        delete ret.password;
        delete ret.refreshToken;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Hash password before saving
userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) {
    return next();
  }

  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// Compare password method
userSchema.methods.comparePassword = async function (
  candidatePassword: string
): Promise<boolean> {
  if (!this.password) return false;
  return bcrypt.compare(candidatePassword, this.password);
};

// Indexes (email and googleId already indexed via unique: true)
userSchema.index({ createdAt: -1 });

export const User = mongoose.model<IUser>('User', userSchema);
