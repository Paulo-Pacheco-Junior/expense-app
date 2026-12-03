import { HttpStatus, Injectable } from '@nestjs/common';
import { CostCenterDTO, CreateCostCenterInput } from '@expenseapp/shared';
import { AppError } from '../../common/errors/app.error.js';
import {
  CostCenter,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

function toCostCenterDTO(costCenter: CostCenter): CostCenterDTO {
  return {
    id: costCenter.id,
    organizationId: costCenter.organizationId,
    name: costCenter.name,
    code: costCenter.code,
    monthlyBudgetCents: costCenter.monthlyBudgetCents,
    active: costCenter.active,
    createdAt: costCenter.createdAt.toISOString(),
  };
}

@Injectable()
export class CostCentersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string): Promise<CostCenterDTO[]> {
    const costCenters = await this.prisma.costCenter.findMany({
      where: { organizationId, active: true },
      orderBy: { name: 'asc' },
    });

    return costCenters.map(toCostCenterDTO);
  }

  async create(
    organizationId: string,
    input: CreateCostCenterInput,
  ): Promise<CostCenterDTO> {
    try {
      const costCenter = await this.prisma.costCenter.create({
        data: {
          organizationId,
          name: input.name,
          code: input.code,
          monthlyBudgetCents: input.monthlyBudgetCents ?? null,
        },
      });

      return toCostCenterDTO(costCenter);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new AppError(
          'Já existe um centro de custo com este código nesta organização',
          HttpStatus.CONFLICT,
          'COST_CENTER_CODE_EXISTS',
        );
      }

      throw error;
    }
  }
}
