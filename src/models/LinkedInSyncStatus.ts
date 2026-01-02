import mongoose, { Schema, Document } from 'mongoose';

export type SyncStatus = 'success' | 'partial' | 'failed' | 'in_progress' | 'pending';

export interface ISyncError {
  error: string;
  occurredAt: Date;
}

export interface ILinkedInSyncStatus extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  accountId: mongoose.Types.ObjectId;
  lastSyncAt: Date | null;
  lastSyncStatus: SyncStatus;
  totalPostsSynced: number;
  nextSyncAt: Date | null;
  syncEnabled: boolean;
  syncErrors: ISyncError[];
  createdAt: Date;
  updatedAt: Date;
}

const linkedInSyncStatusSchema = new Schema<ILinkedInSyncStatus>(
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
      unique: true,
    },
    lastSyncAt: {
      type: Date,
      default: null,
    },
    lastSyncStatus: {
      type: String,
      enum: ['success', 'partial', 'failed', 'in_progress', 'pending'],
      default: 'pending',
    },
    totalPostsSynced: {
      type: Number,
      default: 0,
    },
    nextSyncAt: {
      type: Date,
      default: null,
    },
    syncEnabled: {
      type: Boolean,
      default: true,
    },
    syncErrors: {
      type: [{
        error: String,
        occurredAt: { type: Date, default: Date.now },
      }],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
linkedInSyncStatusSchema.index({ userId: 1, accountId: 1 });
linkedInSyncStatusSchema.index({ nextSyncAt: 1, syncEnabled: 1 });

export const LinkedInSyncStatus = mongoose.model<ILinkedInSyncStatus>(
  'LinkedInSyncStatus',
  linkedInSyncStatusSchema
);
