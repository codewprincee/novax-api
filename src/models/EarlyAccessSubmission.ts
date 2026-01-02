import mongoose, { Document, Schema } from 'mongoose';

export interface IEarlyAccessSubmission extends Document {
  name: string;
  email: string;
  phone?: string;
  createdAt: Date;
}

const earlyAccessSubmissionSchema = new Schema<IEarlyAccessSubmission>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

export const EarlyAccessSubmission = mongoose.model<IEarlyAccessSubmission>(
  'EarlyAccessSubmission',
  earlyAccessSubmissionSchema
);
