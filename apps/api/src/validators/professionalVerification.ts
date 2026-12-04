import { z } from 'zod';
import { objectId, paginationSchema } from './common';

export const verificationStatusQuerySchema = paginationSchema.extend({
  status: z
    .enum([
      'not_submitted',
      'pending',
      'in_review',
      'approved',
      'rejected',
      'resubmission_required',
    ])
    .optional(),
});

export const verificationReviewSchema = z.object({
  status: z.enum([
    'approved',
    'rejected',
    'resubmission_required',
    'in_review',
  ]),
  reason: z.string().trim().max(1000).optional(),
});

export const verificationIdParamsSchema = z.object({ id: objectId });

export const verificationPhotoParamsSchema = z.object({
  id: objectId,
  index: z.coerce.number().int().min(0).max(20),
});
