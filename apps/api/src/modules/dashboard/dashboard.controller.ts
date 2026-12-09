import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DashboardSummaryDTO } from '@expenseapp/shared';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { DashboardService } from './dashboard.service.js';

@ApiTags('dashboard')
@ApiBearerAuth()
@Controller('dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('summary')
  @Roles('MANAGER')
  @ApiOperation({
    summary: 'Retorna os totais do mês e o gasto por centro de custo',
  })
  getSummary(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DashboardSummaryDTO> {
    return this.dashboardService.getSummary(user.organizationId);
  }
}
