import { Module } from '@nestjs/common';
import { CursoModule } from '../curso/curso.module';
import {
  AsignacionesHorarioController,
  BloquesHorarioController,
  ComisionAsignacionesHorarioController,
} from './horario.controllers';
import { HorarioService } from './horario.service';

/**
 * S3 (preceptoria-y-edicion): horarios — bloques horarios por división y
 * asignaciones horarias de comisión. Importa CursoModule: reutiliza los
 * resolutores de comisión (comisionO404 / docenteDeComision).
 */
@Module({
  imports: [CursoModule],
  controllers: [
    BloquesHorarioController,
    ComisionAsignacionesHorarioController,
    AsignacionesHorarioController,
  ],
  providers: [HorarioService],
})
export class HorarioModule {}
