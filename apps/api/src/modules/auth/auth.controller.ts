import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { loginSchema, pushTokenSchema } from '@expenseapp/shared';
import type {
  AuthUser,
  LoginInput,
  LoginResponse,
  PushTokenInput,
  UpdatePushTokenResponse,
} from '@expenseapp/shared';
import { ApiZodBody } from '../../config/swagger.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import { AuthService } from './auth.service.js';
import type { AuthenticatedUser } from './authenticated-user.interface.js';
import { CurrentUser } from './current-user.decorator.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Autentica o usuário e retorna o token de acesso' })
  @ApiZodBody(loginSchema)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
  ): Promise<LoginResponse> {
    return this.authService.login(body.email, body.password);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Retorna o perfil autenticado e a organização' })
  me(@CurrentUser() user: AuthenticatedUser): AuthUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      organization: user.organization,
    };
  }

  @Delete('push-token')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Remove o token de push do usuário autenticado' })
  async clearPushToken(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<UpdatePushTokenResponse> {
    return this.authService.clearPushToken(user.id, user.organizationId);
  }

  @Patch('push-token')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Atualiza o token de push do usuário autenticado' })
  async updatePushToken(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(pushTokenSchema)) body: PushTokenInput,
  ): Promise<UpdatePushTokenResponse> {
    return this.authService.updatePushToken(
      user.id,
      user.organizationId,
      body.expoPushToken,
    );
  }
}
