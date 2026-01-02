import mongoose, { Schema, Document } from 'mongoose';

export type ToneType = 'professional' | 'casual' | 'storytelling' | 'educational' | 'humorous';
export type EmojiFrequency = 'none' | 'sparse' | 'moderate' | 'frequent';
export type ParagraphStyle = 'short' | 'medium' | 'long';

export interface IWritingStyle {
  tone: ToneType;
  formality: number; // 1-10 scale
  personality: string[];
}

export interface IStructurePatterns {
  avgPostLength: number;
  avgSentenceLength: number;
  usesHooks: boolean;
  hookPatterns: string[];
  usesCTAs: boolean;
  ctaPatterns: string[];
  paragraphStyle: ParagraphStyle;
}

export interface IFormattingPreferences {
  usesEmojis: boolean;
  emojiFrequency: EmojiFrequency;
  commonEmojis: string[];
  usesHashtags: boolean;
  hashtagCount: number;
  usesBulletPoints: boolean;
  usesLineBreaks: boolean;
  lineBreakFrequency: number;
}

export interface IContentThemes {
  topics: string[];
  contentPillars: string[];
  industryFocus: string[];
}

export interface IVocabulary {
  signaturePhrases: string[];
  commonWords: string[];
  avoidedWords: string[];
  transitionPhrases: string[];
}

export interface IVoiceProfile extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  lastAnalyzedAt: Date;
  postsAnalyzed: number;
  writingStyle: IWritingStyle;
  structurePatterns: IStructurePatterns;
  formattingPreferences: IFormattingPreferences;
  contentThemes: IContentThemes;
  vocabulary: IVocabulary;
  generatedPrompt: string;
  customInstructions: string;
  confidenceScore: number; // 0-100
  createdAt: Date;
  updatedAt: Date;
}

const voiceProfileSchema = new Schema<IVoiceProfile>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      unique: true,
      index: true,
    },
    lastAnalyzedAt: {
      type: Date,
      default: Date.now,
    },
    postsAnalyzed: {
      type: Number,
      default: 0,
    },
    writingStyle: {
      tone: {
        type: String,
        enum: ['professional', 'casual', 'storytelling', 'educational', 'humorous'],
        default: 'professional',
      },
      formality: { type: Number, min: 1, max: 10, default: 5 },
      personality: { type: [String], default: [] },
    },
    structurePatterns: {
      avgPostLength: { type: Number, default: 0 },
      avgSentenceLength: { type: Number, default: 0 },
      usesHooks: { type: Boolean, default: false },
      hookPatterns: { type: [String], default: [] },
      usesCTAs: { type: Boolean, default: false },
      ctaPatterns: { type: [String], default: [] },
      paragraphStyle: {
        type: String,
        enum: ['short', 'medium', 'long'],
        default: 'medium',
      },
    },
    formattingPreferences: {
      usesEmojis: { type: Boolean, default: false },
      emojiFrequency: {
        type: String,
        enum: ['none', 'sparse', 'moderate', 'frequent'],
        default: 'none',
      },
      commonEmojis: { type: [String], default: [] },
      usesHashtags: { type: Boolean, default: false },
      hashtagCount: { type: Number, default: 0 },
      usesBulletPoints: { type: Boolean, default: false },
      usesLineBreaks: { type: Boolean, default: false },
      lineBreakFrequency: { type: Number, default: 0 },
    },
    contentThemes: {
      topics: { type: [String], default: [] },
      contentPillars: { type: [String], default: [] },
      industryFocus: { type: [String], default: [] },
    },
    vocabulary: {
      signaturePhrases: { type: [String], default: [] },
      commonWords: { type: [String], default: [] },
      avoidedWords: { type: [String], default: [] },
      transitionPhrases: { type: [String], default: [] },
    },
    generatedPrompt: {
      type: String,
      default: '',
    },
    customInstructions: {
      type: String,
      default: '',
      maxlength: [2000, 'Custom instructions cannot exceed 2000 characters'],
    },
    confidenceScore: {
      type: Number,
      min: 0,
      max: 100,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

export const VoiceProfile = mongoose.model<IVoiceProfile>('VoiceProfile', voiceProfileSchema);
