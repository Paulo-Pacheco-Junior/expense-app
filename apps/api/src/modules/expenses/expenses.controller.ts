import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createExpenseSchema,
  exportExpensesQuerySchema,
  listExpensesQuerySchema,
  rejectExpenseSchema,
} from '@expenseapp/shared';
import type {
  CreateExpenseInput,
  ExpenseDetailDTO,
  ExpenseDTO,
  ExportExpensesQuery,
  ListExpensesQuery,
  PaginatedExpensesDTO,
  RejectExpenseInput,
} from '@expenseapp/shared';
import type { Response } from 'express';
import { readIdempotencyKey } from '../../common/interceptors/idempotency.js';
import { ParseUuidPipe } from '../../common/pipes/parse-uuid.pipe.js';
import { ApiZodBody } from '../../config/swagger.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { ExpensesService } from './expenses.service.js';

@ApiTags('expenses')
@ApiBearerAuth()
@Controller('expenses')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Cria uma despesa pendente, com suporte a Idempotency-Key',
  })
  @ApiZodBody(createExpenseSchema)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createExpenseSchema))
    body: CreateExpenseInput,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<ExpenseDTO> {
    return this.expensesService.create(
      user,
      body,
      readIdempotencyKey(idempotencyKey),
    );
  }

  @Get()
  @ApiOperation({
    summary: 'Lista despesas da organização com paginação e filtros',
  })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listExpensesQuerySchema))
    query: ListExpensesQuery,
  ): Promise<PaginatedExpensesDTO> {
    return this.expensesService.list(user, query);
  }

  @Get('export')
  @Roles('MANAGER')
  @ApiOperation({ summary: 'Exporta as despesas filtradas em CSV' })
  async exportCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(exportExpensesQuerySchema))
    query: ExportExpensesQuery,
    @Res() res: Response,
  ): Promise<void> {
    const csv = await this.expensesService.exportCsv(user, query);
    res
      .status(HttpStatus.OK)
      .setHeader('Content-Type', 'text/csv; charset=utf-8')
      .setHeader('Content-Disposition', 'attachment; filename="despesas.csv"')
      .send(csv);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Retorna a despesa com centro de custo, autor e auditoria',
  })
  findById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUuidPipe) id: string,
  ): Promise<ExpenseDetailDTO> {
    return this.expensesService.findById(user, id);
  }

  @Get(':id/receipt')
  @ApiOperation({
    summary:
      'Devolve os bytes do comprovante, com a mesma regra de acesso do detalhe',
  })
  async findReceipt(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUuidPipe) id: string,
    @Res() res: Response,
  ): Promise<void> {
    const receipt = await this.expensesService.readReceipt(user, id);
    res
      .status(HttpStatus.OK)
      .setHeader('Content-Type', receipt.contentType)
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader('Cache-Control', 'no-store')
      .send(receipt.file);
  }

  @Patch(':id/approve')
  @Roles('MANAGER')
  @ApiOperation({ summary: 'Aprova uma despesa pendente' })
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUuidPipe) id: string,
  ): Promise<ExpenseDTO> {
    return this.expensesService.approve(user, id);
  }

  @Patch(':id/reject')
  @Roles('MANAGER')
  @ApiOperation({ summary: 'Rejeita uma despesa pendente com motivo' })
  @ApiZodBody(rejectExpenseSchema)
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUuidPipe) id: string,
    @Body(new ZodValidationPipe(rejectExpenseSchema))
    body: RejectExpenseInput,
  ): Promise<ExpenseDTO> {
    return this.expensesService.reject(user, id, body);
  }

  @Patch(':id/pay')
  @Roles('MANAGER')
  @ApiOperation({ summary: 'Marca uma despesa aprovada como paga' })
  pay(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUuidPipe) id: string,
  ): Promise<ExpenseDTO> {
    return this.expensesService.pay(user, id);
  }
}
