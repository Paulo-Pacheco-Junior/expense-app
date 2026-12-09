import { z } from 'zod';
import { userRoleSchema } from '../constants/enums.js';

export const organizationSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
});

export const authUserSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string().email(),
  role: userRoleSchema,
  organization: organizationSummarySchema,
});

export type OrganizationSummary = z.infer<typeof organizationSummarySchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
