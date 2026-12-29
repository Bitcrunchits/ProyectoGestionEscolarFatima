import { Module } from '@nestjs/common';
import {
  ClasesController,
  ComisionClasesController,
  ComisionProgramaController,
  MeController,
} from './curso.controllers';
import { CursoService } from './curso.service';

/**
 * S3/S4: mis materias, clases, asistencia y catálogo de programa (DER §2-§3).
 * Exporta CursoService: el módulo saberes reutiliza los resolutores de
 * comisión (docente asignado, lectura Preceptoría, contexto de programa).
 */
@Module({
  controllers: [MeController, ComisionClasesController, ComisionProgramaController, ClasesController],
  providers: [CursoService],
  exports: [CursoService],
})
export class CursoModule {}
