import { HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  AuthUser,
  LoginResponse,
  UpdatePushTokenResponse,
} from '@expenseapp/shared';
import { compare } from 'bcryptjs';
import { AppError } from '../../common/errors/app.error.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuthenticatedUser } from './authenticated-user.interface.js';
import { JwtPayload } from './jwt.payload.interface.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Validate a JWT payload by retrieving the associated user from the database.
   * Organization and role are always read from the database record.
   */
  async validateUser(payload: JwtPayload): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        organizationId: true,
        organization: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    if (!user || !user.active) {
      throw new AppError(
        'Sessão inválida ou usuário inativo',
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
      );
    }

    const { organization, ...rest } = user;
    return {
      id: rest.id,
      name: rest.name,
      email: rest.email,
      role: rest.role,
      organizationId: rest.organizationId,
      organization,
    };
  }

  /**
   * Authenticate a user with email and password, returning a signed JWT and user data.
   */
  async login(email: string, password: string): Promise<LoginResponse> {
    const normalizedEmail = email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        active: true,
        passwordHash: true,
        organizationId: true,
        organization: {
          select: { id: true, name: true, slug: true },
        },
      },
    });

    if (!user || !user.active) {
      throw new AppError(
        'Credenciais inválidas',
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
      );
    }

    const passwordMatches = await compare(password, user.passwordHash);
    if (!passwordMatches) {
      throw new AppError(
        'Credenciais inválidas',
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
      );
    }

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
    };

    const responseUser: AuthUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      organization: user.organization,
    };

    return {
      accessToken: this.jwtService.sign(payload),
      user: responseUser,
    };
  }

  /**
   * Clear the Expo push token of the authenticated user.
   */
  async clearPushToken(
    userId: string,
    organizationId: string,
  ): Promise<UpdatePushTokenResponse> {
    const result = await this.prisma.user.updateMany({
      where: { id: userId, organizationId },
      data: { expoPushToken: null },
    });

    if (result.count === 0) {
      throw new AppError(
        'Usuário não encontrado',
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
      );
    }

    return { success: true };
  }

  /**
   * Update the Expo push token of the authenticated user.
   */
  async updatePushToken(
    userId: string,
    organizationId: string,
    expoPushToken: string,
  ): Promise<UpdatePushTokenResponse> {
    const result = await this.prisma.user.updateMany({
      where: { id: userId, organizationId },
      data: { expoPushToken },
    });

    if (result.count === 0) {
      throw new AppError(
        'Usuário não encontrado',
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
      );
    }

    return { success: true };
  }
}
