import mongoose, { Schema, Document } from 'mongoose';
import { Platform } from './SocialAccount.js';

export type PostStatus = 'draft' | 'scheduled' | 'publishing' | 'published' | 'failed' | 'partial';

export interface IThreadPost {
  content: string;
  mediaUrls?: string[];
}

export interface IPublishResult {
  platform: Platform;
  success: boolean;
  platformPostId?: string;
  error?: string;
}

export interface IPost extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  accountId?: mongoose.Types.ObjectId;
  content: string;
  platform?: Platform;
  platforms: Platform[];
  status: PostStatus;
  scheduledFor?: Date;
  publishedAt?: Date;
  platformPostId?: string;
  platformPostIds: Record<string, string>;
  mediaUrls: string[];
  threadId?: mongoose.Types.ObjectId;
  threadPosition?: number;
  isThread: boolean;
  threadPosts: IThreadPost[];
  errorMessage?: string;
  retryCount: number;
  publishResults?: IPublishResult[];
  createdAt: Date;
  updatedAt: Date;
}

const postSchema = new Schema<IPost>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true,
    },
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'SocialAccount',
    },
    content: {
      type: String,
      required: [true, 'Content is required'],
      maxlength: [10000, 'Content cannot exceed 10000 characters'],
    },
    platform: {
      type: String,
      enum: ['twitter', 'linkedin'],
    },
    platforms: {
      type: [String],
      enum: ['twitter', 'linkedin'],
      default: [],
    },
    status: {
      type: String,
      enum: ['draft', 'scheduled', 'publishing', 'published', 'failed', 'partial'],
      default: 'draft',
    },
    scheduledFor: Date,
    publishedAt: Date,
    platformPostId: String,
    platformPostIds: {
      type: Schema.Types.Mixed,
      default: {},
    },
    mediaUrls: {
      type: [String],
      default: [],
      validate: {
        validator: (arr: string[]) => arr.length <= 4,
        message: 'Maximum 4 media items allowed',
      },
    },
    threadId: {
      type: Schema.Types.ObjectId,
      ref: 'Thread',
    },
    threadPosition: Number,
    isThread: {
      type: Boolean,
      default: false,
    },
    threadPosts: {
      type: [{
        content: String,
        mediaUrls: [String],
      }],
      default: [],
    },
    errorMessage: String,
    retryCount: {
      type: Number,
      default: 0,
    },
    publishResults: {
      type: [{
        platform: String,
        success: Boolean,
        platformPostId: String,
        error: String,
      }],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
postSchema.index({ userId: 1, status: 1 });
postSchema.index({ userId: 1, scheduledFor: 1 });
postSchema.index({ status: 1, scheduledFor: 1 });
postSchema.index({ threadId: 1, threadPosition: 1 });
postSchema.index({ userId: 1, createdAt: -1 });
postSchema.index({ userId: 1, publishedAt: -1 });

// Virtual populate for account
postSchema.virtual('account', {
  ref: 'SocialAccount',
  localField: 'accountId',
  foreignField: '_id',
  justOne: true,
});

export const Post = mongoose.model<IPost>('Post', postSchema);
