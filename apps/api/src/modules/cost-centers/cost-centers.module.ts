import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CostCentersController } from './cost-centers.controller.js';
import { CostCentersService } from './cost-centers.service.js';

@Module({
  imports: [AuthModule],
  controllers: [CostCentersController],
  providers: [CostCentersService],
})
export class CostCentersModule {}
