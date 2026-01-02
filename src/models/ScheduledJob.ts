import mongoose, { Schema, Document } from 'mongoose';

export type JobType = 'publish-post' | 'sync-analytics' | 'refresh-tokens';
export type JobStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface IScheduledJob extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  postId?: mongoose.Types.ObjectId;
  bullJobId?: string;
  jobType: JobType;
  scheduledFor: Date;
  status: JobStatus;
  createdAt: Date;
  updatedAt: Date;
}

const scheduledJobSchema = new Schema<IScheduledJob>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    postId: {
      type: Schema.Types.ObjectId,
      ref: 'Post',
    },
    bullJobId: String,
    jobType: {
      type: String,
      enum: ['publish-post', 'sync-analytics', 'refresh-tokens'],
      required: true,
    },
    scheduledFor: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'running', 'completed', 'failed', 'cancelled'],
      default: 'pending',
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
scheduledJobSchema.index({ status: 1, scheduledFor: 1 });
scheduledJobSchema.index({ postId: 1 });
scheduledJobSchema.index({ bullJobId: 1 });

export const ScheduledJob = mongoose.model<IScheduledJob>(
  'ScheduledJob',
  scheduledJobSchema
);
