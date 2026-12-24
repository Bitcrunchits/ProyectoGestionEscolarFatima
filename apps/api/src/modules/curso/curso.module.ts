import { Module } from '@nestjs/common';
import {
  ClasesController,
  ComisionClasesController,
  ComisionProgramaController,
  MeController,
} from './curso.controllers';
import { CursoService } from './curso.service';

/** S3/S4: mis materias, clases, asistencia y catálogo de programa (DER §2-§3). */
@Module({
  controllers: [MeController, ComisionClasesController, ComisionProgramaController, ClasesController],
  providers: [CursoService],
})
export class CursoModule {}
