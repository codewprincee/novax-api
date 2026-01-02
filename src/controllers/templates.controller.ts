import { Request, Response, NextFunction } from 'express';
import { Template } from '@/models';
import { success, error, paginated } from '@/utils/response';
import { z } from 'zod';

// Validation schemas
const createTemplateSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  content: z.string().min(1, 'Content is required').max(5000),
  category: z.string().optional(),
  platforms: z.array(z.enum(['twitter', 'linkedin'])).optional(),
  variables: z.array(z.string()).optional(),
  isPublic: z.boolean().optional(),
});

const updateTemplateSchema = createTemplateSchema.partial();

export const createTemplate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const validated = createTemplateSchema.parse(req.body);

    // Extract variables from content (format: {{variable}})
    const variableMatches = validated.content.match(/\{\{(\w+)\}\}/g) || [];
    const extractedVariables = variableMatches.map(v => v.replace(/\{\{|\}\}/g, ''));

    const template = new Template({
      userId: user._id,
      name: validated.name,
      content: validated.content,
      category: validated.category || 'general',
      platforms: validated.platforms || ['twitter', 'linkedin'],
      variables: validated.variables || extractedVariables,
      isPublic: validated.isPublic || false,
    });

    await template.save();

    return success(res, template, 'Template created successfully', 201);
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    next(err);
  }
};

export const getTemplates = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const {
      category,
      platform,
      search,
      includePublic = 'true',
      page = '1',
      limit = '20',
    } = req.query;

    const pageNum = parseInt(page as string, 10);
    const limitNum = Math.min(parseInt(limit as string, 10), 100);
    const skip = (pageNum - 1) * limitNum;

    // Build query - user's templates OR public templates
    const query: any = {
      $or: [
        { userId: user._id },
        ...(includePublic === 'true' ? [{ isPublic: true }] : []),
      ],
    };

    if (category) query.category = category;
    if (platform) query.platforms = platform;
    if (search) {
      query.$and = [
        {
          $or: [
            { name: { $regex: search, $options: 'i' } },
            { content: { $regex: search, $options: 'i' } },
          ],
        },
      ];
    }

    const [templates, total] = await Promise.all([
      Template.find(query)
        .sort({ usageCount: -1, createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .populate('userId', 'name')
        .lean(),
      Template.countDocuments(query),
    ]);

    return paginated(res, templates, pageNum, limitNum, total);
  } catch (err) {
    next(err);
  }
};

export const getTemplate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;

    const template = await Template.findOne({
      _id: id,
      $or: [{ userId: user._id }, { isPublic: true }],
    }).lean();

    if (!template) {
      return error(res, 'Template not found', 404);
    }

    return success(res, template);
  } catch (err) {
    next(err);
  }
};

export const updateTemplate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;
    const validated = updateTemplateSchema.parse(req.body);

    // Can only update own templates
    const template = await Template.findOne({ _id: id, userId: user._id });

    if (!template) {
      return error(res, 'Template not found or not owned by you', 404);
    }

    // Update fields
    if (validated.name) template.name = validated.name;
    if (validated.content) {
      template.content = validated.content;
      // Re-extract variables
      const variableMatches = validated.content.match(/\{\{(\w+)\}\}/g) || [];
      template.variables = variableMatches.map(v => v.replace(/\{\{|\}\}/g, ''));
    }
    if (validated.category) template.category = validated.category;
    if (validated.platforms) template.platforms = validated.platforms;
    if (validated.variables) template.variables = validated.variables;
    if (typeof validated.isPublic === 'boolean') template.isPublic = validated.isPublic;

    await template.save();

    return success(res, template, 'Template updated successfully');
  } catch (err) {
    if (err instanceof z.ZodError) {
      return error(res, err.errors[0].message, 400);
    }
    next(err);
  }
};

export const deleteTemplate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;

    // Can only delete own templates
    const template = await Template.findOne({ _id: id, userId: user._id });

    if (!template) {
      return error(res, 'Template not found or not owned by you', 404);
    }

    await template.deleteOne();

    return success(res, null, 'Template deleted successfully');
  } catch (err) {
    next(err);
  }
};

export const useTemplate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;
    const { variables } = req.body;

    const template = await Template.findOne({
      _id: id,
      $or: [{ userId: user._id }, { isPublic: true }],
    });

    if (!template) {
      return error(res, 'Template not found', 404);
    }

    // Replace variables in content
    let content = template.content;
    if (variables && typeof variables === 'object') {
      for (const [key, value] of Object.entries(variables)) {
        content = content.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value as string);
      }
    }

    // Increment usage count
    template.usageCount = (template.usageCount || 0) + 1;
    template.lastUsedAt = new Date();
    await template.save();

    return success(res, {
      content,
      originalTemplate: template,
    });
  } catch (err) {
    next(err);
  }
};

export const duplicateTemplate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;
    const { id } = req.params;

    const template = await Template.findOne({
      _id: id,
      $or: [{ userId: user._id }, { isPublic: true }],
    });

    if (!template) {
      return error(res, 'Template not found', 404);
    }

    const newTemplate = new Template({
      userId: user._id,
      name: `${template.name} (Copy)`,
      content: template.content,
      category: template.category,
      platforms: template.platforms,
      variables: template.variables,
      isPublic: false, // Duplicates are private by default
    });

    await newTemplate.save();

    return success(res, newTemplate, 'Template duplicated successfully', 201);
  } catch (err) {
    next(err);
  }
};

export const getCategories = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user as any;

    const categories = await Template.distinct('category', {
      $or: [{ userId: user._id }, { isPublic: true }],
    });

    return success(res, categories);
  } catch (err) {
    next(err);
  }
};
