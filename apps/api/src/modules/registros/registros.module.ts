import { Module } from '@nestjs/common';
import { CursoModule } from '../curso/curso.module';
import { SaberesModule } from '../saberes/saberes.module';
import { RegistrosService } from './registros.service';
import {
  ColumnasController,
  ComisionColumnasController,
  ComisionRegistrosController,
} from './registros.controllers';

/**
 * Registros: la planilla de evaluación (DER §4; T1 de registros-matriz).
 * Reutiliza los resolutores de curso (docente de comisión / lectura
 * Preceptoría / contexto de programa anual ADR 0011) y los de saberes
 * (catálogo auto-provisionado + transición del seguimiento con historial y
 * evidencias, S3/S5).
 */
@Module({
  imports: [CursoModule, SaberesModule],
  controllers: [ComisionColumnasController, ColumnasController, ComisionRegistrosController],
  providers: [RegistrosService],
})
export class RegistrosModule {}
