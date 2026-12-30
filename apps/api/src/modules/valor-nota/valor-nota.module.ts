import { Module } from '@nestjs/common';
import { ValoresNotaController } from './valor-nota.controllers';
import { ValorNotaService } from './valor-nota.service';

/**
 * T2 (S2 de flujo-docente-r211): catálogo valor_nota, la escala editable
 * de la celda de Registros. El cliente Drizzle viene del DbModule global.
 */
@Module({
  controllers: [ValoresNotaController],
  providers: [ValorNotaService],
})
export class ValorNotaModule {}
