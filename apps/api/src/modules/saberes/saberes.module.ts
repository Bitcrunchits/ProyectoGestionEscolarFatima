import { Module } from '@nestjs/common';
import { ProgramaModule } from '../programa/programa.module';
import { CursoModule } from '../curso/curso.module';
import { SaberesService } from './saberes.service';
import { SeguimientoService } from './seguimiento.service';
import {
  ComisionPropuestasSaberController,
  ComisionSaberesController,
  ComisionSeguimientoController,
  ComisionTrayectoriaController,
  PropuestasDeProgramaController,
  PropuestasSaberController,
  SaberesController,
  SaberesDeProgramaController,
  SaberesDeUnidadController,
} from './saberes.controllers';

/**
 * T1/T2: saberes y trayectoria (DER §4-§7; S1, S4, S5, S7). Reutiliza los
 * resolutores de programa (dueño del programa vía unidad) y de curso
 * (docente de comisión / lectura Preceptoría / contexto de programa anual
 * ADR 0011) exportados por sus módulos.
 */
@Module({
  imports: [ProgramaModule, CursoModule],
  controllers: [
    SaberesDeUnidadController,
    SaberesDeProgramaController,
    SaberesController,
    ComisionSaberesController,
    ComisionPropuestasSaberController,
    PropuestasDeProgramaController,
    PropuestasSaberController,
    ComisionSeguimientoController,
    ComisionTrayectoriaController,
  ],
  providers: [SaberesService, SeguimientoService],
  exports: [SaberesService, SeguimientoService],
})
export class SaberesModule {}
