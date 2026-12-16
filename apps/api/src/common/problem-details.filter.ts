import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

/**
 * Filtra global de errores: produce respuestas RFC 9457 application/problem+json
 * (ADR 0014) para toda la API. Los HttpException de Nest mapean su status y
 * mensaje; los errores no controlados responden 500 sin filtrar detalles internos.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<{ id?: string; method?: string; url?: string }>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let title = 'Internal Server Error';
    let detail: string | undefined;
    let fields: Record<string, string> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      title = HttpStatus[status] ?? 'Error';
      const body = exception.getResponse();
      if (typeof body === 'string') {
        detail = body;
      } else if (body !== null && typeof body === 'object') {
        const b = body as Record<string, unknown>;
        detail = typeof b.message === 'string' ? b.message : undefined;
        if (Array.isArray(b.message)) {
          detail = b.message.join('; ');
        }
        if (b.fields !== null && typeof b.fields === 'object') {
          fields = b.fields as Record<string, string>;
        }
      }
    }

    if (status >= 500) {
      this.logger.error(
        `Unhandled error on ${String(request.method ?? '?')} ${String(request.url ?? '?')}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const problem = {
      type: 'about:blank',
      title,
      status,
      ...(detail !== undefined && { detail }),
      ...(fields !== undefined && { fields }),
      ...(request.id !== undefined && { requestId: request.id }),
    };

    response.status(status).type('application/problem+json').json(problem);
  }
}
