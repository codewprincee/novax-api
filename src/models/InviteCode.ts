import mongoose, { Schema, Document } from 'mongoose';

export interface IInviteCode extends Document {
  _id: mongoose.Types.ObjectId;
  code: string;
  usedBy?: string;
  usedAt?: Date;
  createdAt: Date;
}

const inviteCodeSchema = new Schema<IInviteCode>(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    usedBy: String,
    usedAt: Date,
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

export const InviteCode = mongoose.model<IInviteCode>(
  'InviteCode',
  inviteCodeSchema
);
