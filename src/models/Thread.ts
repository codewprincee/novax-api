import mongoose, { Schema, Document } from 'mongoose';
import { PostStatus } from './Post.js';

export interface IThread extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  status: PostStatus;
  scheduledFor?: Date;
  publishedAt?: Date;
  postCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const threadSchema = new Schema<IThread>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    accountId: {
      type: Schema.Types.ObjectId,
      ref: 'SocialAccount',
      required: true,
    },
    status: {
      type: String,
      enum: ['draft', 'scheduled', 'publishing', 'published', 'failed'],
      default: 'draft',
    },
    scheduledFor: Date,
    publishedAt: Date,
    postCount: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Index
threadSchema.index({ userId: 1, status: 1 });

// Virtual for posts
threadSchema.virtual('posts', {
  ref: 'Post',
  localField: '_id',
  foreignField: 'threadId',
});

export const Thread = mongoose.model<IThread>('Thread', threadSchema);
