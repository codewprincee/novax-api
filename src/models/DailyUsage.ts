import mongoose, { Schema, Document } from 'mongoose';

export interface IDailyUsage extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  date: Date;
  aiGenerations: number;
  postsCreated: number;
  postsScheduled: number;
  postsPublished: number;
  analyticsSyncs: number;
}

const dailyUsageSchema = new Schema<IDailyUsage>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    date: {
      type: Date,
      required: true,
    },
    aiGenerations: { type: Number, default: 0 },
    postsCreated: { type: Number, default: 0 },
    postsScheduled: { type: Number, default: 0 },
    postsPublished: { type: Number, default: 0 },
    analyticsSyncs: { type: Number, default: 0 },
  },
  {
    timestamps: false,
  }
);

// Compound unique index
dailyUsageSchema.index({ userId: 1, date: 1 }, { unique: true });

export const DailyUsage = mongoose.model<IDailyUsage>(
  'DailyUsage',
  dailyUsageSchema
);
