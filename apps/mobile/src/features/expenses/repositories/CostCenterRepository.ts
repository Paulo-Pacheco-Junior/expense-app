import { costCenterSchema } from '@expenseapp/shared';
import type { CostCenterDTO } from '@expenseapp/shared';
import { z } from 'zod';
import { apiRequest } from '@/core/api/httpClient';

export interface CostCenterRepository {
  /** Lista os centros de custo ativos da organização do JWT. */
  list(): Promise<CostCenterDTO[]>;
}

export const costCenterRepository: CostCenterRepository = {
  list: () => apiRequest('/cost-centers', z.array(costCenterSchema)),
};
