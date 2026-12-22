import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildCostCenter } from '../testing/fixtures';
import {
  costCenterCacheStorageKey,
  loadCostCenterCache,
  saveCostCenterCache,
} from './costCenterCache';

const USER_A = '44444444-4444-4444-8444-444444444444';
const USER_B = '77777777-7777-4777-8777-777777777777';

describe('costCenterCache', () => {
  it('persiste só id, name e code, isolado por userId', async () => {
    const costCenter = buildCostCenter();

    await saveCostCenterCache(USER_A, [costCenter]);

    const raw = await AsyncStorage.getItem(costCenterCacheStorageKey(USER_A));
    expect(raw).toBeTruthy();
    expect(raw).not.toContain(costCenter.organizationId);
    expect(raw).not.toContain('token');
    expect(JSON.parse(raw ?? '[]')).toEqual([
      { id: costCenter.id, name: costCenter.name, code: costCenter.code },
    ]);

    await expect(loadCostCenterCache(USER_A)).resolves.toEqual([
      { id: costCenter.id, name: costCenter.name, code: costCenter.code },
    ]);
    await expect(loadCostCenterCache(USER_B)).resolves.toBeNull();
  });

  it('descarta JSON corrompido ou fora do schema', async () => {
    await AsyncStorage.setItem(costCenterCacheStorageKey(USER_A), '{');
    await expect(loadCostCenterCache(USER_A)).resolves.toBeNull();

    await AsyncStorage.setItem(
      costCenterCacheStorageKey(USER_A),
      JSON.stringify([{ id: 'não é uuid', name: 'X', code: 'Y' }]),
    );
    await expect(loadCostCenterCache(USER_A)).resolves.toBeNull();
  });

  it('lista vazia é cache válido', async () => {
    await saveCostCenterCache(USER_A, []);
    await expect(loadCostCenterCache(USER_A)).resolves.toEqual([]);
  });
});
