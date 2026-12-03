import { HttpException, HttpStatus } from '@nestjs/common';

export class AppError extends HttpException {
  public readonly code: string;
  public readonly details: unknown;

  constructor(
    message: string,
    statusCode: number = HttpStatus.BAD_REQUEST,
    code = 'BAD_REQUEST',
    details: unknown = null,
  ) {
    super({ code, message, details }, statusCode);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
  }
}
