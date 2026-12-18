import { HttpStatus } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { JwtService } from '@nestjs/jwt';
import { AppError } from '../../src/common/errors/app.error.js';
import { AuthService } from '../../src/modules/auth/auth.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';

describe('AuthService.clearPushToken', () => {
  it('remove o token somente do usuário autenticado na organização dele', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      user: { updateMany },
    } as unknown as PrismaService;
    const service = new AuthService({} as JwtService, prisma);

    await expect(
      service.clearPushToken('user-id', 'organization-id'),
    ).resolves.toEqual({ success: true });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 'user-id', organizationId: 'organization-id' },
      data: { expoPushToken: null },
    });
  });

  it('retorna 404 NOT_FOUND quando nenhum usuário é atualizado', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const prisma = {
      user: { updateMany },
    } as unknown as PrismaService;
    const service = new AuthService({} as JwtService, prisma);

    await expect(
      service.clearPushToken('user-id', 'organization-id'),
    ).rejects.toThrowError(AppError);

    try {
      await service.clearPushToken('user-id', 'organization-id');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      const appError = error as AppError;
      expect(appError.getStatus()).toBe(HttpStatus.NOT_FOUND);
      expect(appError.code).toBe('NOT_FOUND');
      expect(appError.message).toBe('Usuário não encontrado');
    }
  });
});
