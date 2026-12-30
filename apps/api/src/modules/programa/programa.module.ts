import { Module } from '@nestjs/common';
import { CursoModule } from '../curso/curso.module';
import { ProgramaService } from './programa.service';
import {
  BloquesContenidoController,
  ComisionProgramaImportarController,
  ProgramaBloquesController,
  ProgramasController,
  TemasController,
  UnidadesController,
} from './programa.controllers';

/**
 * S1/S2: catálogo de programa (DER §5-§6): bloques de contenidos, programa
 * anual POR DIVISIÓN (S3 de config-materias-ajustes, supera el ADR 0011 de
 * programa compartido por año), programa_bloque, unidades, temas e
 * importación entre divisiones hermanas (S4). Exporta ProgramaService: el
 * módulo saberes reutiliza exigirDuenoPrograma y los resolutores
 * unidad/programa (S1, L1). Importa CursoModule por contextoComision, el
 * resolutor del contexto (materia+división+ciclo) de una comisión.
 */
@Module({
  imports: [CursoModule],
  controllers: [
    BloquesContenidoController,
    ComisionProgramaImportarController,
    ProgramasController,
    ProgramaBloquesController,
    UnidadesController,
    TemasController,
  ],
  providers: [ProgramaService],
  exports: [ProgramaService],
})
export class ProgramaModule {}
