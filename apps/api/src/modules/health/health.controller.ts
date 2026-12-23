import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';

/**
 * Healthcheck para Docker Compose y monitoreo (ADR 0013).
 * Sin lógica de dominio; la verificación de DB/Redis se agrega con el módulo de datos.
 */
@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  @Get()
  health(): { status: 'ok'; service: string } {
    return { status: 'ok', service: 'gestion-escolar-fatima-api' };
  }
}
