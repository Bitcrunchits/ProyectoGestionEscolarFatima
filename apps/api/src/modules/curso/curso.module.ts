import { Module } from '@nestjs/common';
import { ClasesController, ComisionClasesController, MeController } from './curso.controllers';
import { CursoService } from './curso.service';

/** S3/S4: mis materias, clases y asistencia (DER §2-§3). */
@Module({
  controllers: [MeController, ComisionClasesController, ClasesController],
  providers: [CursoService],
})
export class CursoModule {}
