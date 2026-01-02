import mongoose, { Schema, Document } from 'mongoose';

export type Platform = 'twitter' | 'linkedin';

export interface ISocialAccount extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  platform: Platform;
  platformUserId: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
  accessToken: string;
  refreshToken?: string;
  tokenExpiresAt?: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const socialAccountSchema = new Schema<ISocialAccount>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true,
    },
    platform: {
      type: String,
      enum: ['twitter', 'linkedin'],
      required: [true, 'Platform is required'],
    },
    platformUserId: {
      type: String,
      required: [true, 'Platform User ID is required'],
    },
    username: {
      type: String,
      required: [true, 'Username is required'],
      trim: true,
    },
    displayName: {
      type: String,
      trim: true,
    },
    avatarUrl: String,
    accessToken: {
      type: String,
      required: [true, 'Access token is required'],
      select: false,
    },
    refreshToken: {
      type: String,
      select: false,
    },
    tokenExpiresAt: Date,
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_, ret: Record<string, unknown>) => {
        delete ret.accessToken;
        delete ret.refreshToken;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Indexes
socialAccountSchema.index({ userId: 1, platform: 1 });
socialAccountSchema.index({ platformUserId: 1, platform: 1 }, { unique: true });

export const SocialAccount = mongoose.model<ISocialAccount>(
  'SocialAccount',
  socialAccountSchema
);
