import mongoose, { Schema, Document } from 'mongoose';
import { Platform } from './SocialAccount.js';

export interface IPostAnalytics extends Document {
  _id: mongoose.Types.ObjectId;
  postId?: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  platform: Platform;
  date: Date;
  likes: number;
  retweets: number;
  replies: number;
  quotes: number;
  impressions: number;
  engagements: number;
  clicks: number;
  followers: number;
  following: number;
  engagementRate: number;
  fetchedAt: Date;
}

const postAnalyticsSchema = new Schema<IPostAnalytics>(
  {
    postId: {
      type: Schema.Types.ObjectId,
      ref: 'Post',
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    platform: {
      type: String,
      enum: ['twitter', 'linkedin'],
      required: true,
    },
    date: {
      type: Date,
      required: true,
    },
    likes: { type: Number, default: 0 },
    retweets: { type: Number, default: 0 },
    replies: { type: Number, default: 0 },
    quotes: { type: Number, default: 0 },
    impressions: { type: Number, default: 0 },
    engagements: { type: Number, default: 0 },
    clicks: { type: Number, default: 0 },
    followers: { type: Number, default: 0 },
    following: { type: Number, default: 0 },
    engagementRate: { type: Number, default: 0 },
    fetchedAt: { type: Date, default: Date.now },
  },
  {
    timestamps: false,
  }
);

// Index (postId already indexed via unique: true)

export const PostAnalytics = mongoose.model<IPostAnalytics>(
  'PostAnalytics',
  postAnalyticsSchema
);
