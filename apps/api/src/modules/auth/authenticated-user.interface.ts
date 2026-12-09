import type { AuthUser } from '@expenseapp/shared';

/**
 * User attached to the request by JwtStrategy.
 * `organizationId` always comes from the authenticated user, never from the request body/query.
 */
export interface AuthenticatedUser extends AuthUser {
  organizationId: string;
}
