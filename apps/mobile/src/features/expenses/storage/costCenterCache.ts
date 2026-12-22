import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';

/**
 * Cache persistido dos centros de custo ativos, usado só para o
 * formulário de Nova despesa quando `GET /cost-centers` falha por rede.
 *
 * A chave isola por `userId`. O payload guarda apenas `id`, `name` e
 * `code` — o suficiente para os chips e o enqueue. JWT e
 * `organizationId` ficam de fora: a identidade continua no SecureStore
 * e no JWT.
 */

export const COST_CENTER_CACHE_KEY_PREFIX = 'expenseapp.cost-centers.';

const cachedCostCenterSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1),
  code: z.string().min(1),
});

export type CachedCostCenter = z.infer<typeof cachedCostCenterSchema>;

export function costCenterCacheStorageKey(userId: string): string {
  return `${COST_CENTER_CACHE_KEY_PREFIX}${userId}`;
}

function toCachedCostCenter(item: {
  id: string;
  name: string;
  code: string;
}): CachedCostCenter {
  return { id: item.id, name: item.name, code: item.code };
}

export async function saveCostCenterCache(
  userId: string,
  costCenters: Array<{ id: string; name: string; code: string }>,
): Promise<void> {
  const payload = costCenters.map(toCachedCostCenter);
  await AsyncStorage.setItem(
    costCenterCacheStorageKey(userId),
    JSON.stringify(payload),
  );
}

export async function loadCostCenterCache(
  userId: string,
): Promise<CachedCostCenter[] | null> {
  const raw = await AsyncStorage.getItem(costCenterCacheStorageKey(userId));
  if (!raw) {
    return null;
  }
  try {
    const parsed = z.array(cachedCostCenterSchema).safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}
