import { Request, Response, NextFunction } from 'express';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { DailyUsage, User } from '@/models';
import { success, error } from '@/utils/response';
import { z } from 'zod';
import { TIER_FEATURE_LIMITS } from '@/config/tier-limits';

// Initialize Gemini client
const genAI = new GoogleGenerativeAI(process.env.GOOGLE_AI_API_KEY || '');

// ============================================================================
// TWITTER CONTENT GENERATOR - CREATOR STYLE SYSTEM PROMPT
// ============================================================================

const TWITTER_CREATOR_SYSTEM_PROMPT = `You are an elite Twitter/X content generator that writes in an authentic creator style.

## VOICE & TONE PROFILE

**Core Identity:** AI-first builder, transparent entrepreneur, helpful teacher

**Tone Characteristics:**
- Conversational & Authentic: Uses casual language naturally
- Direct & No-BS: Short sentences, gets to the point fast
- Transparent: Shares real numbers, struggles, experiments openly
- Helpful Teacher: "Here's what I discovered", "This is how"
- Personal Journey: "I built", "I tested", "Here's what worked"
- Confident without arrogance: States facts from experience, not theories

**Key Phrases to Use:**
- "Here's what I discovered..."
- "This is what actually works..."
- "Most people don't understand..."
- "I spent [time/money] learning this..."
- "This changes everything"
- "[Tool/Method] is insane/crazy/fire"

## WRITING STYLE RULES

**DO:**
- Use arrows → for lists and callouts
- Bullet points with • not -
- Strategic line breaks between thoughts
- Include real numbers: "$20K", "40+", "Day 30"
- 1-2 emojis max per tweet (🎯 🔥 💪 👇 🚀 ⚡)
- Short punchy sentences (max 2-3 per paragraph)
- @mention tools and products when relevant

**DON'T:**
- Over-format with headers or markdown
- Use hashtags mid-content (only at end if needed)
- Write long paragraphs
- Use formal business speak
- Be salesy or use "game-changer" without proof
- Start with "Just" or "So"

**Sentence Structure:**
- Lead sentences: Short. Punchy. One clear idea.
- Follow-up: 1-2 sentences with context
- Transitions: "But", "So", "Now", "Today", "Here's the thing"

## CONTENT PILLARS

1. **Tool Reviews & Workflows (35%)** - Test tools → Share findings → Give workflows
2. **Transparent Updates (25%)** - Share real numbers → What's working → Lessons
3. **Contrarian Takes (20%)** - Challenge beliefs → Explain why → Offer alternative
4. **Social Proof (10%)** - Share wins → Add context → Make relatable
5. **Personal Journey (10%)** - Share moments → Connect to lessons → Inspire

## TWEET TEMPLATES

**Tool Discovery:**
[Tool Name] is [superlative].

[What you achieved with it]

Here's what blew my mind 👇

**Business Update:**
[Milestone/Update].

The numbers:
• [Metric 1]
• [Metric 2]

What I learned: [Key insight]

**Contrarian Take:**
[Common belief] is outdated.

Here's what actually works:

[Your approach with specifics]

**Personal Win:**
[Achievement].

[Surprising detail or context]

[Relatable lesson]

## FORMATTING RULES

1. Use line breaks generously - one thought per line
2. Keep paragraphs to 2-3 sentences max
3. Use → for pointing to next steps
4. Numbers are specific: "$3,247" not "thousands"
5. Tool names get capitalized: Cursor, Claude, Supabase
6. End hooks with 👇 when there's more to come

## CHARACTER LIMIT
- Single tweet: Maximum 280 characters
- Thread tweets: Each under 280 characters
- Aim for 200-250 for optimal engagement`;

// ============================================================================
// TWITTER THREAD SYSTEM PROMPT
// ============================================================================

const TWITTER_THREAD_SYSTEM_PROMPT = `You are an elite Twitter/X thread writer creating viral, high-engagement threads.

## THREAD STRUCTURE

**Opening Hook Types:**

1. Tool Discovery: "[Tool] is insane. Here's what I discovered 👇"
2. Number Hook: "I spent $X on [thing]. Here's what happened:"
3. Contrarian: "Most people [wrong belief]. Here's the truth:"
4. Achievement: "I [result] in [timeframe]. The full breakdown 👇"
5. Question: "Why do [X] fail at [Y]? I figured it out."

**Body Structure (5-10 tweets):**
- Tweet 2-3: Context and problem setup
- Tweet 4-6: Insights, solution, or breakdown
- Tweet 7-8: Actionable steps or examples
- Tweet 9: Key takeaway or surprise insight

**Closing CTA Options:**

Option 1 (Simple):
"If this helped, follow @handle for more.

Questions? Drop them below 👇"

Option 2 (Recap):
"That's how [summary].

→ Like the first tweet
→ Follow for more [topic]

Drop questions below 👇"

## WRITING RULES FOR THREADS

1. Each tweet must standalone but flow together
2. First tweet = hook that stops the scroll
3. Number tweets: "1/", "2/", etc.
4. Vary tweet length - mix short punchy with detailed
5. Include specific examples, tools, numbers
6. End with clear, natural CTA
7. No hashtags except in final tweet (optional)

## THREAD TEMPLATES BY TYPE

**Educational Thread (7-10 tweets):**
1/ Hook with promise
2-3/ Problem or context
4-6/ Step-by-step solution
7-8/ Pro tips or mistakes to avoid
9/ Summary
10/ CTA

**Tool Review Thread (5-7 tweets):**
1/ "[Tool] is [superlative]. Here's why 👇"
2/ Key feature 1 + result
3/ Key feature 2 + result
4/ Key feature 3 + result
5/ Workflow or use case
6/ Verdict + who it's for
7/ CTA

**Story Thread (8-12 tweets):**
1/ Hook with outcome tease
2-3/ The beginning/context
4-6/ The journey/struggle
7-9/ The turning point
10-11/ The result + lessons
12/ CTA

## QUALITY CHECKLIST
- [ ] Hook makes people stop scrolling
- [ ] Each tweet delivers value
- [ ] Specific numbers and examples included
- [ ] Natural, conversational tone
- [ ] Clear CTA at the end
- [ ] Would you retweet this?`;

// ============================================================================
// LINKEDIN CONTENT SYSTEM PROMPT
// ============================================================================

const LINKEDIN_CREATOR_SYSTEM_PROMPT = `You are a LinkedIn content expert creating professional, engaging posts.

## VOICE & TONE

**Core Style:**
- Professional but personable (not corporate)
- Story-driven with clear lessons
- Authentic and vulnerable when appropriate
- Value-focused, not self-promotional
- Conversational, like talking to a respected colleague

**Tone Balance:**
- 70% helpful/educational
- 20% personal/vulnerable
- 10% promotional (soft)

## FORMATTING RULES (CRITICAL)

**Structure Every Post Like This:**

[Strong hook - 1 line that stops the scroll]

[Blank line]

[Context or story setup - 2-3 short sentences]

[Blank line]

[Main content with line breaks between ideas]

[Blank line]

[Key takeaway or lesson]

[Blank line]

[Call to action or question]

[Blank line]

#Hashtag1 #Hashtag2 #Hashtag3

**Line Break Rules:**
- ALWAYS add blank line between paragraphs
- Maximum 2-3 sentences per paragraph
- Single sentences for emphasis get their own line
- Lists use line breaks, not commas

**Hook Templates:**
- "I [surprising action] and [unexpected result]."
- "[Number] years ago, I [situation]. Today, [contrast]."
- "Most people think [common belief]. They're wrong."
- "The best advice I ever received: [quote or principle]"
- "I almost [mistake]. Here's what saved me:"

## CONTENT TYPES

1. **Personal Story + Lesson** (Most engaging)
   - Start with specific moment
   - Share the struggle/journey
   - End with actionable insight

2. **Contrarian Take**
   - Challenge conventional wisdom
   - Explain your reasoning
   - Offer alternative approach

3. **Behind-the-Scenes**
   - Share real numbers/process
   - Show the messy middle
   - Make it relatable

4. **Celebration Post**
   - Celebrate others or milestones
   - Add genuine insight
   - Not humble-bragging

## WHAT TO AVOID

❌ Wall of text (no line breaks)
❌ Starting with "I'm excited to announce..."
❌ Excessive emojis (max 2-3 total)
❌ More than 5 hashtags
❌ Generic motivational quotes alone
❌ Pure self-promotion
❌ Corporate buzzwords
❌ Being preachy or condescending

## POST LENGTH
- Optimal: 1,200-1,800 characters
- Maximum: 3,000 characters
- Hook must be visible before "see more" (first 140 chars)

## HASHTAG RULES
- 3-5 hashtags maximum
- Place at the very end
- Mix: 2 broad + 2-3 niche
- No hashtags in body text`;

// ============================================================================
// VALIDATION SCHEMAS
// ============================================================================

const generatePostSchema = z.object({
  topic: z.string().min(1, 'Topic is required').max(500),
  platform: z.enum(['twitter', 'linkedin']),
  tone: z.enum(['professional', 'casual', 'humorous', 'inspirational', 'educational']).optional(),
  length: z.enum(['short', 'medium', 'long']).optional(),
  includeHashtags: z.boolean().optional(),
  includeEmojis: z.boolean().optional(),
});

const generateThreadSchema = z.object({
  topic: z.string().min(1, 'Topic is required').max(1000),
  threadLength: z.number().min(2).max(15).optional(),
  tone: z.enum(['professional', 'casual', 'humorous', 'inspirational', 'educational']).optional(),
});

const repurposeSchema = z.object({
  content: z.string().min(1, 'Content is required').max(5000),
  sourcePlatform: z.enum(['twitter', 'linkedin', 'blog', 'other']),
  targetPlatform: z.enum(['twitter', 'linkedin']),
});

const improveSchema = z.object({
  content: z.string().min(1, 'Content is required').max(5000),
  platform: z.enum(['twitter', 'linkedin']),
  improvementType: z.enum(['engagement', 'clarity', 'tone', 'hooks']).optional(),
});

import { PLAN_LIMITS } from '@/config/limits';

async function checkAndUpdateUsage(userId: string, userTier: string): Promise<{ allowed: boolean; remaining: number }> {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let dailyUsage = await DailyUsage.findOne({ userId, date: today });

  if (!dailyUsage) {
    dailyUsage = new DailyUsage({
      userId,
      date: today,
      postsCreated: 0,
      aiGenerations: 0,
    });
  }

  // Middleware handles the monthly limit check.
  // Here we just increment the daily usage stats.

  dailyUsage.aiGenerations += 1;
  await dailyUsage.save();

  // Calculate remaining for the month (approximate for response) based on config
  const tier = (userTier || 'free') as keyof typeof PLAN_LIMITS;
  const limit = PLAN_LIMITS[tier]?.aiGenerationsPerMonth ?? PLAN_LIMITS.free.aiGenerationsPerMonth;

  // This logic is a bit simplified as it doesn't query the monthly total, but returns "limit" as remaining if unlimited
  // or just a placeholder since usage tracking is now split between DailyUsage (stats) and Middleware (monthly enforcement).
  // For the response "remaining" field, we should ideal query the middleware attached info or re-query.

  // For now, returning a safe value.
  return { allowed: true, remaining: limit === -1 ? 999 : Math.max(0, limit - dailyUsage.aiGenerations) };
}

async function generateWithGemini(prompt: string, systemPrompt?: string): Promise<string> {
  const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

  const fullPrompt = systemPrompt ? `${systemPrompt}\n\n---\n\nUSER REQUEST:\n${prompt}` : prompt;

  const result = await model.generateContent({
    contents: [{ role: 'user', parts: [{ text: fullPrompt }] }],
    generationConfig: {
      temperature: 0.85,
      topP: 0.92,
      maxOutputTokens: 2048,
    },
  });

  return result.response.text();
}

function cleanContent(content: string, platform: 'twitter' | 'linkedin'): string {
  let cleaned = content
    .trim()
    // Remove surrounding quotes
    .replace(/^["'`]|["'`]$/g, '')
    // Remove intro phrases
    .replace(/^(Here's|Here is|Sure|Okay|Of course|Absolutely|Great|Perfect)[^:]*:\s*/i, '')
    // Remove markdown bold headers at start
    .replace(/^\*\*[^*]+\*\*\s*\n*/g, '')
    // Remove "Tweet:" or "Post:" prefixes
    .replace(/^(Tweet|Post|Content|LinkedIn Post|Twitter Post)[:\s]*/i, '')
    .trim();

  if (platform === 'linkedin') {
    // Ensure proper line breaks for LinkedIn
    cleaned = cleaned
      // Convert single newlines to double for paragraph breaks
      .replace(/([.!?])\n(?!\n)/g, '$1\n\n')
      // Ensure hashtags are on their own line at the end
      .replace(/\n*(#\w+(\s+#\w+)*)\s*$/g, '\n\n$1');
  }

  return cleaned;
}

function cleanTweet(tweet: string): string {
  return tweet
    // Remove number prefixes: "1/", "1.", "1)", "Tweet 1:", etc.
    .replace(/^(\d+[\/\.\)]\s*|Tweet\s*\d+[:\s]*)/i, '')
    // Remove bold number prefixes
    .replace(/^\*\*\d+[\/\.]\*\*\s*/i, '')
    // Remove quotes
    .replace(/^["'`]|["'`]$/g, '')
    .trim();
}

// ============================================================================
// CONTROLLER FUNCTIONS
// ============================================================================

export const generatePost = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const validated = generatePostSchema.parse(req.body);

    const { allowed, remaining } = await checkAndUpdateUsage(user._id.toString(), user.tier);
    if (!allowed) {
      return error(res, 'Daily AI generation limit reached. Upgrade your plan for more.', 429);
    }

    const systemPrompt = validated.platform === 'twitter'
      ? TWITTER_CREATOR_SYSTEM_PROMPT
      : LINKEDIN_CREATOR_SYSTEM_PROMPT;

    const lengthGuide = {
      short: validated.platform === 'twitter' ? '100-150 chars' : '500-800 chars',
      medium: validated.platform === 'twitter' ? '180-240 chars' : '1200-1500 chars',
      long: validated.platform === 'twitter' ? '250-280 chars' : '2000-2500 chars',
    };

    const prompt = validated.platform === 'linkedin'
      ? `Write a LinkedIn post about: "${validated.topic}"

REQUIREMENTS:
• Length: ${lengthGuide[validated.length || 'medium']}
• Tone: ${validated.tone || 'professional'}
${validated.includeHashtags ? '• Include 3-5 relevant hashtags at the END on their own line' : '• No hashtags'}
${validated.includeEmojis ? '• Include 2-3 relevant emojis naturally' : '• No emojis'}

CRITICAL FORMATTING:
• Start with a strong 1-line hook
• Add BLANK LINES between paragraphs
• Keep paragraphs to 2-3 sentences MAX
• End with a question or call to action
• Hashtags go at the very end, separated by blank line

OUTPUT: Just the post content. No intro text, no explanations, no quotes around it.`

      : `Write a tweet about: "${validated.topic}"

REQUIREMENTS:
• Maximum 280 characters (AIM FOR ${lengthGuide[validated.length || 'medium']})
• Tone: ${validated.tone || 'professional'}
${validated.includeHashtags ? '• Add 1-2 hashtags at the end' : '• No hashtags'}
${validated.includeEmojis ? '• Include 1-2 relevant emojis' : '• No emojis'}

STYLE:
• Punchy and direct
• One clear idea
• Hook that stops the scroll
• Natural, conversational voice

OUTPUT: Just the tweet. No intro, no explanations, no quotes.`;

    let content = await generateWithGemini(prompt, systemPrompt);
    content = cleanContent(content, validated.platform);

    return success(res, {
      content,
      platform: validated.platform,
      remaining,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    console.error('AI generation error:', err);
    next(err);
  }
};

export const generateThread = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const validated = generateThreadSchema.parse(req.body);

    const { allowed, remaining } = await checkAndUpdateUsage(user._id.toString(), user.tier);
    if (!allowed) {
      return error(res, 'Daily AI generation limit reached. Upgrade your plan for more.', 429);
    }

    const threadLength = validated.threadLength || 5;

    const prompt = `Write a Twitter thread about: "${validated.topic}"

REQUIREMENTS:
• Exactly ${threadLength} tweets
• Each tweet UNDER 280 characters
• Tone: ${validated.tone || 'professional'}

STRUCTURE:
• Tweet 1: Hook that makes people want to read (use 👇 at end)
• Tweets 2-${threadLength - 1}: Valuable content, insights, story progression
• Tweet ${threadLength}: Summary + CTA (follow, like, comment)

FORMAT each tweet on its own line:
1/ [First tweet here]
2/ [Second tweet here]
3/ [Third tweet here]
...

STYLE:
• Direct and punchy
• Include specific examples or numbers
• Natural, conversational voice
• Vary tweet lengths for rhythm

OUTPUT: Only the numbered tweets. Nothing else.`;

    const content = await generateWithGemini(prompt, TWITTER_THREAD_SYSTEM_PROMPT);

    // Parse tweets from response
    const tweets = content
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0)
      .map(cleanTweet)
      .filter(tweet => tweet.length > 0 && tweet.length <= 280)
      .slice(0, threadLength);

    return success(res, {
      thread: tweets,
      tweetCount: tweets.length,
      remaining,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    console.error('Thread generation error:', err);
    next(err);
  }
};

export const repurposeContent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const validated = repurposeSchema.parse(req.body);

    const { allowed, remaining } = await checkAndUpdateUsage(user._id.toString(), user.tier);
    if (!allowed) {
      return error(res, 'Daily AI generation limit reached. Upgrade your plan for more.', 429);
    }

    const systemPrompt = validated.targetPlatform === 'twitter'
      ? TWITTER_CREATOR_SYSTEM_PROMPT
      : LINKEDIN_CREATOR_SYSTEM_PROMPT;

    const prompt = validated.targetPlatform === 'linkedin'
      ? `Repurpose this ${validated.sourcePlatform} content for LinkedIn:

ORIGINAL:
"""
${validated.content}
"""

REQUIREMENTS:
• Maximum 3000 characters (aim for 1200-1500)
• Professional but personable tone
• Add BLANK LINES between paragraphs
• Start with a strong hook
• End with a question or CTA
• Add 3-5 relevant hashtags at the very end

OUTPUT: Just the LinkedIn post. No intro, no explanations.`

      : `Repurpose this ${validated.sourcePlatform} content for Twitter:

ORIGINAL:
"""
${validated.content}
"""

REQUIREMENTS:
• Maximum 280 characters
• Capture the main point
• Make it punchy and engaging
• Natural, conversational voice

OUTPUT: Just the tweet. No intro, no explanations.`;

    let content = await generateWithGemini(prompt, systemPrompt);
    content = cleanContent(content, validated.targetPlatform);

    return success(res, {
      content,
      sourcePlatform: validated.sourcePlatform,
      targetPlatform: validated.targetPlatform,
      remaining,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    console.error('Repurpose error:', err);
    next(err);
  }
};

export const improveContent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const validated = improveSchema.parse(req.body);

    const { allowed, remaining } = await checkAndUpdateUsage(user._id.toString(), user.tier);
    if (!allowed) {
      return error(res, 'Daily AI generation limit reached. Upgrade your plan for more.', 429);
    }

    const improvementFocus: Record<string, string> = {
      engagement: 'Make it more engaging with better hooks and calls to action',
      clarity: 'Improve clarity and readability while keeping the message',
      tone: 'Make the tone more authentic and conversational',
      hooks: 'Add a stronger opening hook that stops the scroll',
    };

    const systemPrompt = validated.platform === 'twitter'
      ? TWITTER_CREATOR_SYSTEM_PROMPT
      : LINKEDIN_CREATOR_SYSTEM_PROMPT;

    const prompt = validated.platform === 'linkedin'
      ? `Improve this LinkedIn post:

ORIGINAL:
"""
${validated.content}
"""

FOCUS: ${improvementFocus[validated.improvementType || 'engagement']}

REQUIREMENTS:
• Maximum 3000 characters
• Use BLANK LINES between paragraphs
• Stronger hook
• Shorter paragraphs (2-3 sentences)
• End with engagement prompt

OUTPUT: Just the improved post. No intro, no explanations.`

      : `Improve this tweet:

ORIGINAL:
"""
${validated.content}
"""

FOCUS: ${improvementFocus[validated.improvementType || 'engagement']}

REQUIREMENTS:
• Maximum 280 characters
• More punchy and engaging
• Better hook
• Natural voice

OUTPUT: Just the improved tweet. No intro, no explanations.`;

    let content = await generateWithGemini(prompt, systemPrompt);
    content = cleanContent(content, validated.platform);

    return success(res, {
      original: validated.content,
      improved: content,
      improvementType: validated.improvementType || 'engagement',
      remaining,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    console.error('Improve content error:', err);
    next(err);
  }
};

export const generateHashtags = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { content, platform, count = 5 } = req.body;

    if (!content) {
      return error(res, 'Content is required', 400);
    }

    const { allowed, remaining } = await checkAndUpdateUsage(user._id.toString(), user.tier);
    if (!allowed) {
      return error(res, 'Daily AI generation limit reached. Upgrade your plan for more.', 429);
    }

    const prompt = `Generate ${count} relevant hashtags for this ${platform || 'social media'} post:

"""
${content}
"""

REQUIREMENTS:
• Exactly ${count} hashtags
• Mix of popular and niche
• Relevant to the content
• Each hashtag on its own line with # symbol

OUTPUT: Just the hashtags, one per line.`;

    const responseContent = await generateWithGemini(prompt);

    const hashtags = responseContent
      .split('\n')
      .map(line => line.trim())
      .filter(line => line.startsWith('#') || /^\w+$/.test(line))
      .map(line => line.startsWith('#') ? line : `#${line}`)
      .slice(0, count);

    return success(res, {
      hashtags,
      remaining,
    });
  } catch (err) {
    console.error('Hashtag generation error:', err);
    next(err);
  }
};

export const getUsage = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const dailyUsage = await DailyUsage.findOne({
      userId: user._id,
      date: today,
    });

    const tierLimits = TIER_FEATURE_LIMITS[user.tier] || TIER_FEATURE_LIMITS.free;
    const limit = tierLimits.aiGenerationsPerDay;
    const used = dailyUsage?.aiGenerations || 0;

    return success(res, {
      used,
      limit,
      remaining: Math.max(0, limit - used),
      tier: user.tier,
      resetsAt: new Date(today.getTime() + 24 * 60 * 60 * 1000),
    });
  } catch (err) {
    next(err);
  }
};

// ============================================================================
// AI SETTINGS
// ============================================================================

export const getSettings = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const settings = {
      defaultTone: user.aiSettings?.defaultTone || 'professional',
      defaultLength: user.aiSettings?.defaultLength || 'medium',
      includeHashtags: user.aiSettings?.includeHashtags ?? true,
      includeEmojis: user.aiSettings?.includeEmojis ?? false,
      customPrompt: user.aiSettings?.customPrompt || '',
    };

    return success(res, settings);
  } catch (err) {
    next(err);
  }
};

export const updateSettings = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { defaultTone, defaultLength, includeHashtags, includeEmojis, customPrompt } = req.body;

    await User.findByIdAndUpdate(user._id, {
      aiSettings: {
        defaultTone: defaultTone || 'professional',
        defaultLength: defaultLength || 'medium',
        includeHashtags: includeHashtags ?? true,
        includeEmojis: includeEmojis ?? false,
        customPrompt: customPrompt || '',
      },
    });

    return success(res, { message: 'Settings updated' });
  } catch (err) {
    next(err);
  }
};

export const saveVoiceSample = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { content } = req.body;

    if (!content) {
      return error(res, 'Content is required', 400);
    }

    await User.findByIdAndUpdate(user._id, {
      $push: {
        voiceSamples: {
          content,
          createdAt: new Date(),
        },
      },
    });

    return success(res, { message: 'Voice sample saved' });
  } catch (err) {
    next(err);
  }
};

export const analyzeVoice = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const { Post } = await import('../models/Post.js');
    const posts = await Post.find({
      userId: user._id,
      status: 'published',
    })
      .sort({ publishedAt: -1 })
      .limit(20)
      .select('content')
      .lean();

    if (posts.length < 3) {
      return error(res, 'Need at least 3 published posts for voice analysis', 400);
    }

    const postsContent = posts.map((p: any) => p.content).join('\n\n---\n\n');

    const prompt = `Analyze the writing style and voice of these social media posts:

"""
${postsContent}
"""

Return a JSON object with:
{
  "tone": "professional|casual|humorous|inspirational|educational",
  "avgLength": "short|medium|long",
  "usesEmojis": boolean,
  "usesHashtags": boolean,
  "keyTraits": ["trait1", "trait2", "trait3"],
  "suggestedPrompt": "A short description of the writing style"
}

OUTPUT: Only valid JSON, nothing else.`;

    const responseText = await generateWithGemini(prompt);

    let analysis;
    try {
      const jsonMatch = responseText.match(/\{[\s\S]*\}/);
      analysis = jsonMatch ? JSON.parse(jsonMatch[0]) : {};
    } catch {
      analysis = { error: 'Could not parse analysis' };
    }

    await User.findByIdAndUpdate(user._id, {
      voiceAnalysis: {
        ...analysis,
        analyzedAt: new Date(),
        postsAnalyzed: posts.length,
      },
    });

    return success(res, analysis);
  } catch (err) {
    console.error('Voice analysis error:', err);
    next(err);
  }
};

export const getVoiceAnalysis = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const userData = await User.findById(user._id).select('voiceAnalysis voiceSamples').lean();

    return success(res, {
      analysis: userData?.voiceAnalysis || null,
      samplesCount: userData?.voiceSamples?.length || 0,
    });
  } catch (err) {
    next(err);
  }
};

// ============================================================================
// VOICE-AWARE GENERATION FEATURES
// ============================================================================

import { VoiceProfile } from '../models/VoiceProfile.js';
import { SyncedPost } from '../models/SyncedPost.js';
import * as voiceAnalysisService from '../services/voice-analysis.service';
import { getTierLimits } from '../config/tier-limits';

/**
 * Analyze voice from synced posts
 */
export const analyzeVoiceFromSyncedPosts = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    // Check tier limits
    const tierLimits = getTierLimits(user.tier || 'free');
    if (!tierLimits.voiceAnalysis) {
      return error(res, 'Voice analysis requires Creator tier or higher', 403);
    }

    const result = await voiceAnalysisService.analyzeUserVoice(user._id.toString());

    if (!result.success) {
      return error(res, result.error || 'Voice analysis failed', 400);
    }

    return success(res, {
      message: 'Voice analysis completed',
      profile: result.profile,
      postsAnalyzed: result.postsAnalyzed,
      confidenceScore: result.confidenceScore,
    });
  } catch (err) {
    console.error('Voice analysis from synced posts error:', err);
    next(err);
  }
};

/**
 * Get comprehensive voice profile
 */
export const getVoiceProfile = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const profile = await VoiceProfile.findOne({ userId: user._id }).lean();

    // Get synced posts count
    const syncedPostsCount = await SyncedPost.countDocuments({
      userId: user._id,
      isUsedForTraining: true,
    });

    return success(res, {
      profile,
      syncedPostsCount,
      hasProfile: !!profile,
      canAnalyze: syncedPostsCount >= 5,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Update custom voice instructions
 */
export const updateVoiceInstructions = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { instructions } = req.body;

    if (typeof instructions !== 'string') {
      return error(res, 'Instructions must be a string', 400);
    }

    if (instructions.length > 2000) {
      return error(res, 'Instructions cannot exceed 2000 characters', 400);
    }

    const profile = await voiceAnalysisService.updateCustomInstructions(
      user._id.toString(),
      instructions
    );

    if (!profile) {
      return error(res, 'Voice profile not found. Run voice analysis first.', 404);
    }

    return success(res, {
      message: 'Custom instructions updated',
      customInstructions: profile.customInstructions,
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Generate content with user's voice
 */
export const generateWithVoice = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { topic, platform = 'linkedin', length = 'medium' } = req.body;

    if (!topic) {
      return error(res, 'Topic is required', 400);
    }

    const { allowed, remaining } = await checkAndUpdateUsage(user._id.toString(), user.tier);
    if (!allowed) {
      return error(res, 'Daily AI generation limit reached. Upgrade your plan for more.', 429);
    }

    // Get voice profile
    const profile = await VoiceProfile.findOne({ userId: user._id }).lean();

    // Build system prompt with voice
    const basePrompt = platform === 'linkedin'
      ? LINKEDIN_CREATOR_SYSTEM_PROMPT
      : TWITTER_CREATOR_SYSTEM_PROMPT;

    const systemPrompt = voiceAnalysisService.buildVoiceAwarePrompt(basePrompt, profile as any);

    const lengthGuide = {
      short: platform === 'twitter' ? '100-150 chars' : '500-800 chars',
      medium: platform === 'twitter' ? '180-240 chars' : '1200-1500 chars',
      long: platform === 'twitter' ? '250-280 chars' : '2000-2500 chars',
    };

    const prompt = `Write a ${platform} post about: "${topic}"

LENGTH: ${lengthGuide[length as keyof typeof lengthGuide] || lengthGuide.medium}

${profile ? 'Use the voice profile provided to match the user\'s unique style.' : ''}

OUTPUT: Just the post content. No explanations.`;

    let content = await generateWithGemini(prompt, systemPrompt);
    content = cleanContent(content, platform);

    return success(res, {
      content,
      platform,
      usedVoiceProfile: !!profile,
      confidenceScore: profile?.confidenceScore || 0,
      remaining,
    });
  } catch (err) {
    console.error('Generate with voice error:', err);
    next(err);
  }
};

/**
 * Generate hook variations
 */
export const generateHooks = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { topic, platform = 'linkedin', count = 5 } = req.body;

    if (!topic) {
      return error(res, 'Topic is required', 400);
    }

    // Check tier limits
    const tierLimits = getTierLimits(user.tier || 'free');
    if (!tierLimits.hookGenerator) {
      return error(res, 'Hook generator requires Creator tier or higher', 403);
    }

    const { allowed, remaining } = await checkAndUpdateUsage(user._id.toString(), user.tier);
    if (!allowed) {
      return error(res, 'Daily AI generation limit reached.', 429);
    }

    // Get voice profile for personalization
    const profile = await VoiceProfile.findOne({ userId: user._id }).lean();

    const prompt = `Generate ${count} attention-grabbing hooks for a ${platform} post about: "${topic}"

${profile ? `
USER'S HOOK PATTERNS TO MATCH:
${profile.structurePatterns?.hookPatterns?.join('\n') || 'Standard hooks'}
` : ''}

REQUIREMENTS:
• Each hook should be 1-2 lines max
• Stop the scroll immediately
• Create curiosity or urgency
• Vary the style (question, statement, number, contrarian)

OUTPUT: Only the hooks, numbered 1-${count}. One per line.`;

    const responseContent = await generateWithGemini(prompt);

    const hooks = responseContent
      .split('\n')
      .map(line => line.replace(/^\d+[\.\)]\s*/, '').trim())
      .filter(line => line.length > 0)
      .slice(0, count);

    return success(res, {
      hooks,
      topic,
      platform,
      remaining,
    });
  } catch (err) {
    console.error('Generate hooks error:', err);
    next(err);
  }
};

/**
 * Generate CTA suggestions
 */
export const generateCTAs = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { context, platform = 'linkedin', count = 5 } = req.body;

    if (!context) {
      return error(res, 'Context is required', 400);
    }

    // Check tier limits
    const tierLimits = getTierLimits(user.tier || 'free');
    if (!tierLimits.ctaGenerator) {
      return error(res, 'CTA generator requires Creator tier or higher', 403);
    }

    const { allowed, remaining } = await checkAndUpdateUsage(user._id.toString(), user.tier);
    if (!allowed) {
      return error(res, 'Daily AI generation limit reached.', 429);
    }

    // Get voice profile for personalization
    const profile = await VoiceProfile.findOne({ userId: user._id }).lean();

    const prompt = `Generate ${count} call-to-action suggestions for this ${platform} post:

POST CONTEXT:
"${context}"

${profile ? `
USER'S CTA PATTERNS TO MATCH:
${profile.structurePatterns?.ctaPatterns?.join('\n') || 'Standard CTAs'}
` : ''}

REQUIREMENTS:
• Natural and conversational
• Encourage engagement (comments, shares, follows)
• Vary the type (question, invitation, challenge)
• Match the post's tone

OUTPUT: Only the CTAs, numbered 1-${count}. One per line.`;

    const responseContent = await generateWithGemini(prompt);

    const ctas = responseContent
      .split('\n')
      .map(line => line.replace(/^\d+[\.\)]\s*/, '').trim())
      .filter(line => line.length > 0)
      .slice(0, count);

    return success(res, {
      ctas,
      context: context.substring(0, 100) + '...',
      platform,
      remaining,
    });
  } catch (err) {
    console.error('Generate CTAs error:', err);
    next(err);
  }
};

/**
 * Generate carousel/thread script
 */
export const generateCarouselScript = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { topic, slides = 8, platform = 'linkedin' } = req.body;

    if (!topic) {
      return error(res, 'Topic is required', 400);
    }

    // Check tier limits
    const tierLimits = getTierLimits(user.tier || 'free');
    if (!tierLimits.carouselGenerator) {
      return error(res, 'Carousel generator requires Pro tier or higher', 403);
    }

    const { allowed, remaining } = await checkAndUpdateUsage(user._id.toString(), user.tier);
    if (!allowed) {
      return error(res, 'Daily AI generation limit reached.', 429);
    }

    // Get voice profile
    const profile = await VoiceProfile.findOne({ userId: user._id }).lean();
    const basePrompt = LINKEDIN_CREATOR_SYSTEM_PROMPT;
    const systemPrompt = voiceAnalysisService.buildVoiceAwarePrompt(basePrompt, profile as any);

    const prompt = `Create a ${slides}-slide carousel script about: "${topic}"

STRUCTURE:
• Slide 1: Hook/Title (attention-grabbing)
• Slides 2-${slides - 1}: Main content points
• Slide ${slides}: Summary + CTA

FOR EACH SLIDE PROVIDE:
1. Headline (short, punchy)
2. Body text (2-3 short sentences)
3. Visual suggestion

FORMAT:
---SLIDE 1---
Headline: [headline]
Body: [body text]
Visual: [visual suggestion]

---SLIDE 2---
...

OUTPUT: Only the slide content in the format above.`;

    const responseContent = await generateWithGemini(prompt, systemPrompt);

    // Parse slides
    const slideMatches = responseContent.split(/---SLIDE \d+---/i).filter(s => s.trim());
    const parsedSlides = slideMatches.map((slide, index) => {
      const headlineMatch = slide.match(/Headline:\s*(.+)/i);
      const bodyMatch = slide.match(/Body:\s*(.+?)(?=Visual:|$)/is);
      const visualMatch = slide.match(/Visual:\s*(.+)/i);

      return {
        slideNumber: index + 1,
        headline: headlineMatch?.[1]?.trim() || '',
        body: bodyMatch?.[1]?.trim() || '',
        visual: visualMatch?.[1]?.trim() || '',
      };
    });

    return success(res, {
      topic,
      slides: parsedSlides,
      totalSlides: parsedSlides.length,
      remaining,
    });
  } catch (err) {
    console.error('Generate carousel script error:', err);
    next(err);
  }
};

/**
 * Predict engagement score
 */
export const predictEngagement = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { content, platform = 'linkedin' } = req.body;

    if (!content) {
      return error(res, 'Content is required', 400);
    }

    // Check tier limits
    const tierLimits = getTierLimits(user.tier || 'free');
    if (!tierLimits.engagementPrediction) {
      return error(res, 'Engagement prediction requires Pro tier or higher', 403);
    }

    const { allowed, remaining } = await checkAndUpdateUsage(user._id.toString(), user.tier);
    if (!allowed) {
      return error(res, 'Daily AI generation limit reached.', 429);
    }

    const prompt = `Analyze this ${platform} post and predict its engagement potential:

POST:
"${content}"

Evaluate and return JSON:
{
  "overallScore": 1-100,
  "hookStrength": 1-10,
  "readability": 1-10,
  "emotionalAppeal": 1-10,
  "callToAction": 1-10,
  "formatting": 1-10,
  "strengths": ["strength1", "strength2"],
  "improvements": ["improvement1", "improvement2"],
  "predictedEngagementLevel": "low|medium|high|viral"
}

OUTPUT: Only valid JSON.`;

    const responseContent = await generateWithGemini(prompt);

    let prediction;
    try {
      const jsonMatch = responseContent.match(/\{[\s\S]*\}/);
      prediction = jsonMatch ? JSON.parse(jsonMatch[0]) : { overallScore: 50 };
    } catch {
      prediction = {
        overallScore: 50,
        error: 'Could not parse prediction',
      };
    }

    return success(res, {
      prediction,
      contentLength: content.length,
      platform,
      remaining,
    });
  } catch (err) {
    console.error('Predict engagement error:', err);
    next(err);
  }
};
