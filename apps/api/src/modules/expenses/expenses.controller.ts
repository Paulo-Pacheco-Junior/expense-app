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
  UseInterceptors,
} from '@nestjs/common';
import {
  createExpenseSchema,
  listExpensesQuerySchema,
  rejectExpenseSchema,
} from '@expenseapp/shared';
import type {
  CreateExpenseInput,
  ExpenseDetailDTO,
  ExpenseDTO,
  ListExpensesQuery,
  PaginatedExpensesDTO,
  RejectExpenseInput,
} from '@expenseapp/shared';
import type { Response } from 'express';
import {
  IdempotencyInterceptor,
  readIdempotencyKey,
} from '../../common/interceptors/idempotency.interceptor.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedUser } from '../auth/authenticated-user.interface.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { ExpensesService } from './expenses.service.js';

@Controller('expenses')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(IdempotencyInterceptor)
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
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listExpensesQuerySchema))
    query: ListExpensesQuery,
  ): Promise<PaginatedExpensesDTO> {
    return this.expensesService.list(user, query);
  }

  @Get('export')
  @Roles('MANAGER')
  async exportCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listExpensesQuerySchema))
    query: ListExpensesQuery,
    @Res() res: Response,
  ): Promise<void> {
    const csv = await this.expensesService.exportCsv(user, query);
    res
      .status(HttpStatus.OK)
      .setHeader('Content-Type', 'text/csv; charset=utf-8')
      .setHeader(
        'Content-Disposition',
        'attachment; filename="despesas.csv"',
      )
      .send(csv);
  }

  @Get(':id')
  findById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ExpenseDetailDTO> {
    return this.expensesService.findById(user, id);
  }

  @Patch(':id/approve')
  @Roles('MANAGER')
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ExpenseDTO> {
    return this.expensesService.approve(user, id);
  }

  @Patch(':id/reject')
  @Roles('MANAGER')
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rejectExpenseSchema))
    body: RejectExpenseInput,
  ): Promise<ExpenseDTO> {
    return this.expensesService.reject(user, id, body);
  }

  @Patch(':id/pay')
  @Roles('MANAGER')
  pay(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ExpenseDTO> {
    return this.expensesService.pay(user, id);
  }
}
