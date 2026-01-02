import mongoose, { Schema, Document } from 'mongoose';

export interface IUTMParams {
  source: string;
  medium: string;
  campaign: string;
  content?: string;
  term?: string;
}

export interface ILinkClick extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  postId?: mongoose.Types.ObjectId;
  originalUrl: string;
  shortenedUrl?: string;
  utmParams: IUTMParams;
  clickCount: number;
  uniqueClicks: number;
  lastClickedAt: Date | null;
  clicksByDate: Map<string, number>;
  createdAt: Date;
  updatedAt: Date;
}

const linkClickSchema = new Schema<ILinkClick>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true,
    },
    postId: {
      type: Schema.Types.ObjectId,
      ref: 'Post',
    },
    originalUrl: {
      type: String,
      required: [true, 'Original URL is required'],
      maxlength: [2048, 'URL cannot exceed 2048 characters'],
    },
    shortenedUrl: {
      type: String,
      maxlength: [500, 'Shortened URL cannot exceed 500 characters'],
    },
    utmParams: {
      source: { type: String, required: true },
      medium: { type: String, required: true },
      campaign: { type: String, required: true },
      content: String,
      term: String,
    },
    clickCount: {
      type: Number,
      default: 0,
    },
    uniqueClicks: {
      type: Number,
      default: 0,
    },
    lastClickedAt: {
      type: Date,
      default: null,
    },
    clicksByDate: {
      type: Map,
      of: Number,
      default: new Map(),
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
linkClickSchema.index({ userId: 1, createdAt: -1 });
linkClickSchema.index({ postId: 1 });
linkClickSchema.index({ originalUrl: 1, userId: 1 });

export const LinkClick = mongoose.model<ILinkClick>('LinkClick', linkClickSchema);
