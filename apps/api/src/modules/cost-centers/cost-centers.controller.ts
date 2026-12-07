import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { createCostCenterSchema } from '@expenseapp/shared';
import type {
  CostCenterDTO,
  CreateCostCenterInput,
} from '@expenseapp/shared';
import { ApiZodBody } from '../../config/swagger.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { CostCentersService } from './cost-centers.service.js';

@ApiTags('cost-centers')
@ApiBearerAuth()
@Controller('cost-centers')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CostCentersController {
  constructor(private readonly costCentersService: CostCentersService) {}

  @Get()
  @ApiOperation({ summary: 'Lista os centros de custo ativos da organização' })
  list(@CurrentUser() user: AuthenticatedUser): Promise<CostCenterDTO[]> {
    return this.costCentersService.list(user.organizationId);
  }

  @Post()
  @Roles('MANAGER')
  @ApiOperation({ summary: 'Cria um centro de custo' })
  @ApiZodBody(createCostCenterSchema)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCostCenterSchema))
    body: CreateCostCenterInput,
  ): Promise<CostCenterDTO> {
    return this.costCentersService.create(user.organizationId, body);
  }
}
