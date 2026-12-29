import { Module } from '@nestjs/common';
import { ProgramaService } from './programa.service';
import {
  BloquesContenidoController,
  ProgramaBloquesController,
  ProgramasController,
  TemasController,
  UnidadesController,
} from './programa.controllers';

/**
 * S1/S2: catálogo de programa (DER §5-§6; ADR 0011): bloques de contenidos,
 * programa anual compartido por materia+año, programa_bloque, unidades y temas.
 * Exporta ProgramaService: el módulo saberes reutiliza exigirDuenoPrograma y
 * los resolutores unidad/programa (S1, L1).
 */
@Module({
  controllers: [
    BloquesContenidoController,
    ProgramasController,
    ProgramaBloquesController,
    UnidadesController,
    TemasController,
  ],
  providers: [ProgramaService],
  exports: [ProgramaService],
})
export class ProgramaModule {}
