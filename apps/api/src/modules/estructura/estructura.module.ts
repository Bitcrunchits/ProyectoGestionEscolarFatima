import { Module } from '@nestjs/common';
import { EstructuraService } from './estructura.service';
import {
  AreasController,
  AsignacionesDocenteController,
  CiclosFormativosController,
  CiclosLectivosController,
  ComisionesController,
  CursosController,
  DivisionesController,
  EstadosAsistenciaController,
  MateriasController,
  TurnosController,
} from './estructura.controllers';

/** S1: datos maestros de estructura (ADR 0009/0010). */
@Module({
  controllers: [
    CiclosLectivosController,
    TurnosController,
    CiclosFormativosController,
    CursosController,
    DivisionesController,
    AreasController,
    MateriasController,
    ComisionesController,
    AsignacionesDocenteController,
    EstadosAsistenciaController,
  ],
  providers: [EstructuraService],
})
export class EstructuraModule {}
