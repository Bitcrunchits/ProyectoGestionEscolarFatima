import { Module } from '@nestjs/common';
import { CursoModule } from '../curso/curso.module';
import { EstructuraModule } from '../estructura/estructura.module';
import { SaberesModule } from '../saberes/saberes.module';
import { CierresService } from './cierres.service';
import {
  ComisionCortesController,
  CortesDeCicloController,
  InformesController,
  PreceptoriaCierresController,
} from './cierres.controllers';

/**
 * T4 (S5 de flujo-docente-r211): cierres de informes y cuatrimestres.
 * Reutiliza los resolutores de curso (docente de comisión / lectura
 * Preceptoría / contexto de ciclo lectivo), el catálogo auto-provisionado
 * de saberes y el ciclo activo de estructura.
 */
@Module({
  imports: [CursoModule, SaberesModule, EstructuraModule],
  controllers: [
    CortesDeCicloController,
    ComisionCortesController,
    InformesController,
    PreceptoriaCierresController,
  ],
  providers: [CierresService],
})
export class CierresModule {}
