import { Prisma } from '../../generated/prisma/client.js';

function targetFields(error: Prisma.PrismaClientKnownRequestError): string[] {
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return target.map(String);
  }
  if (typeof target === 'string') {
    return [target];
  }
  return [];
}

export function isIdempotencyConflict(error: unknown): boolean {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return false;
  }

  const fields = targetFields(error);
  if (fields.length === 0) {
    return true;
  }

  const joined = fields.join(' ').toLowerCase();
  const hasOrganization =
    fields.includes('organizationId') || joined.includes('organizationid');
  const hasKey =
    fields.includes('key') || /(?:^|[_\s.])key(?:$|[_\s.])/.test(joined);

  return hasOrganization && hasKey;
}
