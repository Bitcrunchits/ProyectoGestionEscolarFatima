import { Module } from '@nestjs/common';
import { EstructuraService } from './estructura.service';
import {
  AreasController,
  AsignacionesDocenteController,
  CicloActivoController,
  CiclosFormativosController,
  CiclosLectivosController,
  ComisionesController,
  CursosController,
  DivisionesController,
  EstadosAsistenciaController,
  MateriasController,
  TurnosController,
  UsuariosController,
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
    CicloActivoController,
    UsuariosController,
  ],
  providers: [EstructuraService],
  // Exporta EstructuraService: cierres reutiliza el ciclo activo (S5).
  exports: [EstructuraService],
})
export class EstructuraModule {}
