import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@expenseapp/shared';
import { AppError } from '../../common/errors/app.error.js';
import { AuthenticatedUser } from './authenticated-user.interface.js';
import { ROLES_KEY } from './roles.decorator.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
    }>();
    const user = request.user;

    if (!user || !requiredRoles.includes(user.role)) {
      throw new AppError(
        'Acesso negado para este perfil',
        HttpStatus.FORBIDDEN,
        'FORBIDDEN',
      );
    }

    return true;
  }
}
