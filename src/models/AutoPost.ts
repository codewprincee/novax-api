import mongoose, { Schema, Document, Types } from 'mongoose';

export type AutoPostStatus = 'pending' | 'scheduled' | 'published' | 'failed';

export interface IAutoPostContent {
  _id?: mongoose.Types.ObjectId;
  content: string;
  generatedAt: Date;
  status: AutoPostStatus;
  scheduledFor?: Date;
  publishedAt?: Date;
  postId?: mongoose.Types.ObjectId;
  error?: string;
}

export interface IAutoPostSettings extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  enabled: boolean;
  topics: string[];
  contentPillars: string[];
  tone: string;
  postsPerDay: number;
  postingTimes: string[];
  timezone: string;
  preferredDays: string[];
  includeHashtags: boolean;
  includeEmojis: boolean;
  contentQueue: Types.DocumentArray<IAutoPostContent>;
  lastGeneratedAt?: Date;
  lastPublishedAt?: Date;
  totalGenerated: number;
  totalPublished: number;
  createdAt: Date;
  updatedAt: Date;
}

const autoPostContentSchema = new Schema({
  content: {
    type: String,
    required: true,
  },
  generatedAt: {
    type: Date,
    default: Date.now,
  },
  status: {
    type: String,
    enum: ['pending', 'scheduled', 'published', 'failed'],
    default: 'pending',
  },
  scheduledFor: Date,
  publishedAt: Date,
  postId: {
    type: Schema.Types.ObjectId,
    ref: 'Post',
  },
  error: String,
}, { _id: true });

const autoPostSettingsSchema = new Schema<IAutoPostSettings>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      unique: true,
      index: true,
    },
    enabled: {
      type: Boolean,
      default: false,
    },
    topics: {
      type: [String],
      default: [],
      validate: {
        validator: (arr: string[]) => arr.length <= 10,
        message: 'Maximum 10 topics allowed',
      },
    },
    contentPillars: {
      type: [String],
      default: ['insights', 'tips', 'behind-the-scenes', 'motivation'],
    },
    tone: {
      type: String,
      enum: ['professional', 'casual', 'witty', 'inspirational', 'educational'],
      default: 'casual',
    },
    postsPerDay: {
      type: Number,
      default: 3,
      min: 1,
      max: 10,
    },
    postingTimes: {
      type: [String],
      default: ['09:00', '13:00', '18:00'],
      validate: {
        validator: (arr: string[]) => arr.length <= 10,
        message: 'Maximum 10 posting times allowed',
      },
    },
    timezone: {
      type: String,
      default: 'UTC',
    },
    preferredDays: {
      type: [String],
      default: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
    },
    includeHashtags: {
      type: Boolean,
      default: true,
    },
    includeEmojis: {
      type: Boolean,
      default: true,
    },
    contentQueue: {
      type: [autoPostContentSchema],
      default: [],
    },
    lastGeneratedAt: Date,
    lastPublishedAt: Date,
    totalGenerated: {
      type: Number,
      default: 0,
    },
    totalPublished: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
autoPostSettingsSchema.index({ enabled: 1 });
autoPostSettingsSchema.index({ 'contentQueue.status': 1, 'contentQueue.scheduledFor': 1 });

export const AutoPost = mongoose.model<IAutoPostSettings>('AutoPost', autoPostSettingsSchema);
