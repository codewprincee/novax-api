import mongoose, { Schema, Document } from 'mongoose';
import { Platform } from './SocialAccount.js';

export interface IPostMetrics {
  likes: number;
  comments: number;
  shares: number;
  impressions: number;
  engagementRate?: number;
}

export interface ISyncedPost extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  platform: Platform;
  platformPostId: string;
  content: string;
  mediaUrls: string[];
  publishedAt: Date;
  metrics: IPostMetrics;
  syncedAt: Date;
  isUsedForTraining: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const syncedPostSchema = new Schema<ISyncedPost>(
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
      required: [true, 'Account ID is required'],
    },
    platform: {
      type: String,
      enum: ['twitter', 'linkedin'],
      required: [true, 'Platform is required'],
    },
    platformPostId: {
      type: String,
      required: [true, 'Platform Post ID is required'],
    },
    content: {
      type: String,
      required: [true, 'Content is required'],
      maxlength: [10000, 'Content cannot exceed 10000 characters'],
    },
    mediaUrls: {
      type: [String],
      default: [],
    },
    publishedAt: {
      type: Date,
      required: true,
    },
    metrics: {
      likes: { type: Number, default: 0 },
      comments: { type: Number, default: 0 },
      shares: { type: Number, default: 0 },
      impressions: { type: Number, default: 0 },
      engagementRate: { type: Number, default: 0 },
    },
    syncedAt: {
      type: Date,
      default: Date.now,
    },
    isUsedForTraining: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
syncedPostSchema.index({ userId: 1, platform: 1, publishedAt: -1 });
syncedPostSchema.index({ platformPostId: 1, platform: 1 }, { unique: true });
syncedPostSchema.index({ userId: 1, isUsedForTraining: 1 });
syncedPostSchema.index({ accountId: 1, syncedAt: -1 });

export const SyncedPost = mongoose.model<ISyncedPost>('SyncedPost', syncedPostSchema);
