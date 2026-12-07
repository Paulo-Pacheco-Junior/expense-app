import { describe, expect, it, vi, afterEach } from 'vitest';
import { PushNotificationService } from '../../src/services/push-notification.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';

describe('PushNotificationService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('limpa o token só se DeviceNotRegistered e o valor ainda for o mesmo', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = { user: { updateMany } } as unknown as PrismaService;
    const service = new PushNotificationService(prisma);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            data: [
              {
                status: 'error',
                details: { error: 'DeviceNotRegistered' },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    await service.notifyExpenseStatusChange({
      userId: 'user-1',
      organizationId: 'org-1',
      expoPushToken: 'ExponentPushToken[old]',
      title: 'Almoço',
      status: 'APPROVED',
    });

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: 'user-1',
        organizationId: 'org-1',
        expoPushToken: 'ExponentPushToken[old]',
      },
      data: { expoPushToken: null },
    });
  });
});
