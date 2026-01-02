import mongoose, { Schema, Document } from 'mongoose';
import { Platform } from './SocialAccount.js';

export interface ITemplate extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  name: string;
  content: string;
  platform?: Platform;
  platforms?: Platform[];
  category?: string;
  variables?: string[];
  isPublic?: boolean;
  usageCount: number;
  lastUsedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const templateSchema = new Schema<ITemplate>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Template name is required'],
      trim: true,
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    content: {
      type: String,
      required: [true, 'Template content is required'],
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
    category: {
      type: String,
      trim: true,
      maxlength: [50, 'Category cannot exceed 50 characters'],
    },
    variables: {
      type: [String],
      default: [],
    },
    isPublic: {
      type: Boolean,
      default: false,
    },
    usageCount: {
      type: Number,
      default: 0,
    },
    lastUsedAt: Date,
  },
  {
    timestamps: true,
  }
);

// Index
templateSchema.index({ userId: 1, createdAt: -1 });

export const Template = mongoose.model<ITemplate>('Template', templateSchema);
