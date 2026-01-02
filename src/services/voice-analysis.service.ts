import { GoogleGenerativeAI } from '@google/generative-ai';
import { VoiceProfile, IVoiceProfile } from '@/models/VoiceProfile';
import { SyncedPost, ISyncedPost } from '@/models/SyncedPost';
import { logger } from '@/utils/logger';
import mongoose from 'mongoose';

// Initialize Gemini
const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY || '');

// Minimum posts required for accurate voice analysis
const MIN_POSTS_FOR_ANALYSIS = 5;
const MAX_POSTS_FOR_ANALYSIS = 50;

/**
 * Voice Analysis Prompt for Gemini
 */
const VOICE_ANALYSIS_PROMPT = `Analyze these social media posts to understand the writer's unique voice and style.

POSTS:
"""
{posts}
"""

Analyze the writing patterns and return a detailed JSON analysis. Be specific and accurate based on the actual content.

Return ONLY valid JSON with this exact structure:
{
  "writingStyle": {
    "tone": "professional|casual|storytelling|educational|humorous",
    "formality": 1-10,
    "personality": ["trait1", "trait2", "trait3"]
  },
  "structurePatterns": {
    "avgPostLength": number,
    "avgSentenceLength": number,
    "usesHooks": boolean,
    "hookPatterns": ["pattern1", "pattern2"],
    "usesCTAs": boolean,
    "ctaPatterns": ["pattern1", "pattern2"],
    "paragraphStyle": "short|medium|long"
  },
  "formattingPreferences": {
    "usesEmojis": boolean,
    "emojiFrequency": "none|sparse|moderate|frequent",
    "commonEmojis": ["emoji1", "emoji2"],
    "usesHashtags": boolean,
    "hashtagCount": number,
    "usesBulletPoints": boolean,
    "usesLineBreaks": boolean,
    "lineBreakFrequency": number
  },
  "contentThemes": {
    "topics": ["topic1", "topic2", "topic3"],
    "contentPillars": ["pillar1", "pillar2"],
    "industryFocus": ["industry1", "industry2"]
  },
  "vocabulary": {
    "signaturePhrases": ["phrase1", "phrase2"],
    "commonWords": ["word1", "word2", "word3"],
    "avoidedWords": [],
    "transitionPhrases": ["transition1", "transition2"]
  }
}

OUTPUT: Only valid JSON, no explanations or markdown.`;

/**
 * Generate personalized system prompt from voice profile
 */
const PROMPT_GENERATION_TEMPLATE = `Based on this voice analysis, create a detailed system prompt for an AI to write content in this user's voice:

VOICE ANALYSIS:
{analysis}

Create a system prompt that:
1. Captures the unique tone and personality
2. Includes specific formatting preferences
3. Lists signature phrases to use naturally
4. Describes the structure patterns to follow
5. Notes emoji and hashtag usage rules

OUTPUT: Only the system prompt text, ready to use. No explanations.`;

export interface VoiceAnalysisResult {
  success: boolean;
  profile?: IVoiceProfile;
  error?: string;
  postsAnalyzed?: number;
  confidenceScore?: number;
}

/**
 * Main function to analyze user's voice from their posts
 */
export async function analyzeUserVoice(
  userId: string,
  posts?: any[]
): Promise<VoiceAnalysisResult> {
  try {
    // Get posts if not provided
    let postsToAnalyze = posts;

    if (!postsToAnalyze) {
      postsToAnalyze = await SyncedPost.find({
        userId: new mongoose.Types.ObjectId(userId),
        isUsedForTraining: true,
      })
        .sort({ publishedAt: -1 })
        .limit(MAX_POSTS_FOR_ANALYSIS)
        .lean();
    }

    if (postsToAnalyze.length < MIN_POSTS_FOR_ANALYSIS) {
      return {
        success: false,
        error: `Need at least ${MIN_POSTS_FOR_ANALYSIS} posts for voice analysis. Currently have ${postsToAnalyze.length}.`,
        postsAnalyzed: postsToAnalyze.length,
      };
    }

    // Prepare content for analysis
    const postsContent = postsToAnalyze
      .map((p, i) => `Post ${i + 1}:\n${p.content}`)
      .join('\n\n---\n\n');

    // Run Gemini analysis
    const analysis = await runGeminiAnalysis(postsContent);

    if (!analysis) {
      return {
        success: false,
        error: 'Failed to analyze voice patterns',
      };
    }

    // Calculate confidence score based on number of posts
    const confidenceScore = calculateConfidenceScore(postsToAnalyze.length);

    // Generate personalized prompt
    const generatedPrompt = await generatePersonalizedPrompt(analysis);

    // Create or update voice profile
    const profile = await VoiceProfile.findOneAndUpdate(
      { userId: new mongoose.Types.ObjectId(userId) },
      {
        userId: new mongoose.Types.ObjectId(userId),
        lastAnalyzedAt: new Date(),
        postsAnalyzed: postsToAnalyze.length,
        writingStyle: analysis.writingStyle,
        structurePatterns: analysis.structurePatterns,
        formattingPreferences: analysis.formattingPreferences,
        contentThemes: analysis.contentThemes,
        vocabulary: analysis.vocabulary,
        generatedPrompt,
        confidenceScore,
      },
      { upsert: true, new: true }
    );

    return {
      success: true,
      profile,
      postsAnalyzed: postsToAnalyze.length,
      confidenceScore,
    };
  } catch (error) {
    logger.error('Voice analysis error:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Run Gemini analysis on posts content
 */
async function runGeminiAnalysis(postsContent: string): Promise<any> {
  try {
    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

    const prompt = VOICE_ANALYSIS_PROMPT.replace('{posts}', postsContent);

    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.3,
        topP: 0.8,
        maxOutputTokens: 2048,
      },
    });

    const responseText = result.response.text();

    // Parse JSON from response
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }

    logger.error('Could not parse JSON from Gemini response');
    return null;
  } catch (error) {
    logger.error('Gemini analysis error:', error);
    throw error;
  }
}

/**
 * Generate a personalized system prompt from the voice analysis
 */
export async function generatePersonalizedPrompt(analysis: any): Promise<string> {
  try {
    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

    const prompt = PROMPT_GENERATION_TEMPLATE.replace(
      '{analysis}',
      JSON.stringify(analysis, null, 2)
    );

    const result = await model.generateContent({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.5,
        maxOutputTokens: 1024,
      },
    });

    return result.response.text().trim();
  } catch (error) {
    logger.error('Prompt generation error:', error);
    return buildFallbackPrompt(analysis);
  }
}

/**
 * Build a fallback prompt if Gemini fails
 */
function buildFallbackPrompt(analysis: any): string {
  const { writingStyle, structurePatterns, formattingPreferences, vocabulary } = analysis;

  return `Write content in this user's voice:

TONE: ${writingStyle?.tone || 'professional'}
PERSONALITY: ${writingStyle?.personality?.join(', ') || 'direct, helpful'}

STRUCTURE:
- Average post length: ${structurePatterns?.avgPostLength || 'medium'} characters
- Uses hooks: ${structurePatterns?.usesHooks ? 'Yes' : 'No'}
- Uses CTAs: ${structurePatterns?.usesCTAs ? 'Yes' : 'No'}

FORMATTING:
- Emoji usage: ${formattingPreferences?.emojiFrequency || 'sparse'}
- Hashtags: ${formattingPreferences?.usesHashtags ? 'Yes' : 'No'}
- Bullet points: ${formattingPreferences?.usesBulletPoints ? 'Yes' : 'No'}

SIGNATURE PHRASES TO USE:
${vocabulary?.signaturePhrases?.map((p: string) => `- "${p}"`).join('\n') || '- None identified'}

Write naturally in this style.`;
}

/**
 * Calculate confidence score based on posts count
 */
function calculateConfidenceScore(postsCount: number): number {
  if (postsCount < 5) return 20;
  if (postsCount < 10) return 40;
  if (postsCount < 20) return 60;
  if (postsCount < 30) return 75;
  if (postsCount < 50) return 85;
  return 95;
}

/**
 * Get voice profile for a user
 */
export async function getVoiceProfile(userId: string): Promise<IVoiceProfile | null> {
  return VoiceProfile.findOne({ userId: new mongoose.Types.ObjectId(userId) });
}

/**
 * Update custom instructions for a user's voice profile
 */
export async function updateCustomInstructions(
  userId: string,
  instructions: string
): Promise<IVoiceProfile | null> {
  return VoiceProfile.findOneAndUpdate(
    { userId: new mongoose.Types.ObjectId(userId) },
    { customInstructions: instructions },
    { new: true }
  );
}

/**
 * Build the full system prompt including voice profile
 */
export function buildVoiceAwarePrompt(
  basePrompt: string,
  profile: IVoiceProfile | null
): string {
  if (!profile) return basePrompt;

  const voiceSection = `
## USER'S UNIQUE VOICE PROFILE

Tone: ${profile.writingStyle?.tone || 'professional'}
Formality: ${profile.writingStyle?.formality || 5}/10
Personality: ${profile.writingStyle?.personality?.join(', ') || 'professional'}

### Structure Preferences
- Average post length: ${profile.structurePatterns?.avgPostLength || 500} characters
- Uses hooks: ${profile.structurePatterns?.usesHooks ? 'Yes' : 'No'}
- Hook patterns: ${profile.structurePatterns?.hookPatterns?.join(', ') || 'None'}
- Uses CTAs: ${profile.structurePatterns?.usesCTAs ? 'Yes' : 'No'}
- CTA patterns: ${profile.structurePatterns?.ctaPatterns?.join(', ') || 'None'}
- Paragraph style: ${profile.structurePatterns?.paragraphStyle || 'medium'}

### Formatting
- Emoji usage: ${profile.formattingPreferences?.emojiFrequency || 'sparse'}
- Common emojis: ${profile.formattingPreferences?.commonEmojis?.join(' ') || 'None'}
- Uses hashtags: ${profile.formattingPreferences?.usesHashtags ? 'Yes' : 'No'}
- Hashtag count: ${profile.formattingPreferences?.hashtagCount || 0} per post
- Uses bullet points: ${profile.formattingPreferences?.usesBulletPoints ? 'Yes' : 'No'}
- Uses line breaks: ${profile.formattingPreferences?.usesLineBreaks ? 'Yes' : 'No'}

### Signature Phrases to Incorporate
${profile.vocabulary?.signaturePhrases?.map(p => `- "${p}"`).join('\n') || '- None'}

### Transition Phrases
${profile.vocabulary?.transitionPhrases?.map(p => `- "${p}"`).join('\n') || '- None'}

### Content Themes
Topics: ${profile.contentThemes?.topics?.join(', ') || 'General'}
Pillars: ${profile.contentThemes?.contentPillars?.join(', ') || 'None'}

${profile.customInstructions ? `### Custom Instructions\n${profile.customInstructions}` : ''}

IMPORTANT: Write content that sounds EXACTLY like this user would write it, incorporating their unique voice characteristics naturally.`;

  return `${basePrompt}\n\n${voiceSection}`;
}
