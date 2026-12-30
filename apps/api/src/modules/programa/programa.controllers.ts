import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ROLES } from '@fatima/shared';
import { Roles } from '../auth/decorators/roles.decorator';
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { parsearDto } from '../../common/validation';
import { pagina, parsearPaginacion } from '../../common/pagination';
import { ProgramaService } from './programa.service';
import {
  actualizarBloqueContenidoSchema,
  actualizarTemaSchema,
  actualizarUnidadSchema,
  bloqueContenidoFiltrosSchema,
  crearBloqueContenidoSchema,
  crearProgramaBloqueSchema,
  crearProgramaSchema,
  crearTemaSchema,
  crearUnidadSchema,
  importarProgramaSchema,
  programaFiltrosSchema,
} from './programa.dto';

type RequestConUsuario = Request & { user?: UsuarioAutenticado };

function usuarioDe(req: RequestConUsuario): UsuarioAutenticado {
  return req.user as UsuarioAutenticado;
}

/**
 * S1/S2 (corregido L3): catálogo de programa (DER §5-§6; ADR 0011). Los
 * BLOQUES DE CONTENIDOS los escribe Preceptoría/Admin (DER §5 'Bloques
 * configurados por Preceptoría'); el PROGRAMA ANUAL y su jerarquía
 * (programa_bloque → unidad → tema) lo escribe el DOCENTE dueño de la
 * materia desde «Configuración de materias» o el ADMIN; el servicio exige
 * además la asignación vigente del docente. Lectura para cualquier usuario
 * autenticado (JwtAuthGuard global). zod se parsea en el handler ANTES del
 * servicio; 23505→409 y 23503→409/400 en la capa de acceso a datos
 * (ADR 0014).
 */

const ESCRITURA = [ROLES.ADMIN, ROLES.PRECEPTORIA] as const;
const EDICION_PROGRAMA = [ROLES.DOCENTE, ROLES.ADMIN] as const;

@ApiTags('Programa')
@Controller('bloques-contenido')
export class BloquesContenidoController {
  constructor(private readonly programa: ProgramaService) {}

  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const filtros = parsearDto(bloqueContenidoFiltrosSchema, query ?? {});
    const { data, total } = await this.programa.listarBloques(page, pageSize, filtros);
    return pagina(data, page, pageSize, total);
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.programa.bloquesContenido.detalle(id);
  }

  @Roles(...ESCRITURA)
  @Post()
  crear(@Body() body: unknown) {
    return this.programa.bloquesContenido.crear(parsearDto(crearBloqueContenidoSchema, body));
  }

  @Roles(...ESCRITURA)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.programa.bloquesContenido.actualizar(
      id,
      parsearDto(actualizarBloqueContenidoSchema, body),
    );
  }

  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.programa.bloquesContenido.eliminar(id);
  }
}

/**
 * S4 (config-materias-ajustes): importa el programa de otra división del
 * mismo materia+año+ciclo a la comisión destino (POST
 * /comisiones/:id/programa/importar). Lo pide el DOCENTE dueño de la
 * comisión destino (el servicio lo exige con exigirDuenoPrograma) o el
 * ADMIN; Preceptoría NO. 409 si la comisión ya tiene programa; 422 si el
 * origen no es una división hermana con programa.
 */
@ApiTags('Programa')
@Roles(ROLES.DOCENTE, ROLES.ADMIN)
@Controller('comisiones/:id/programa')
export class ComisionProgramaImportarController {
  constructor(private readonly programa: ProgramaService) {}

  /** Copia la estructura del programa origen a un programa nuevo de la
   * división de esta comisión; devuelve el programa creado. */
  @Post('importar')
  importar(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.programa.importarPrograma(
      usuarioDe(req),
      id,
      parsearDto(importarProgramaSchema, body),
    );
  }
}

/**
 * S2 (S3 de config-materias-ajustes): programa anual POR DIVISIÓN — lo
 * crea/edita el DOCENTE de la materia (o ADMIN); Preceptoría NO (solo sus
 * bloques). POST crea el programa (cuerpo {materiaId, divisionId,
 * cicloLectivoId}, cursoId derivado de la división; unicidad
 * materia+división+ciclo → 409); los bloques habilitados se vinculan con
 * POST /programas/:id/bloques (programa_bloque). El servicio valida la
 * propiedad contra asignacion_docente (403 'no dictás esta materia en
 * este año/ciclo').
 */
@ApiTags('Programa')
@Controller('programas')
export class ProgramasController {
  constructor(private readonly programa: ProgramaService) {}

  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const filtros = parsearDto(programaFiltrosSchema, query ?? {});
    const { data, total } = await this.programa.listarProgramas(page, pageSize, filtros);
    return pagina(data, page, pageSize, total);
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.programa.detallePrograma(id);
  }

  @Roles(...EDICION_PROGRAMA)
  @Post()
  crear(@Req() req: RequestConUsuario, @Body() body: unknown) {
    return this.programa.crearPrograma(usuarioDe(req), parsearDto(crearProgramaSchema, body));
  }

  /** Vincula (habilita) un bloque de contenidos al programa. */
  @Roles(...EDICION_PROGRAMA)
  @Post(':id/bloques')
  activarBloque(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.programa.activarBloque(usuarioDe(req), id, parsearDto(crearProgramaBloqueSchema, body));
  }

  /** Desvincula un bloque del programa; con unidades → 409 en uso. */
  @Roles(...EDICION_PROGRAMA)
  @HttpCode(204)
  @Delete(':id/bloques/:programaBloqueId')
  quitarBloque(
    @Param('id', ParseIntPipe) id: number,
    @Param('programaBloqueId', ParseIntPipe) programaBloqueId: number,
    @Req() req: RequestConUsuario,
  ) {
    return this.programa.quitarBloque(usuarioDe(req), id, programaBloqueId);
  }
}

/** S2 (corregido L3): unidades dentro de un programa_bloque (DER §6). */
@ApiTags('Programa')
@Controller('programa-bloques')
export class ProgramaBloquesController {
  constructor(private readonly programa: ProgramaService) {}

  @Roles(...EDICION_PROGRAMA)
  @Post(':id/unidades')
  crearUnidad(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.programa.crearUnidad(usuarioDe(req), id, parsearDto(crearUnidadSchema, body));
  }
}

/**
 * S2 (corregido L3): unidades del programa — las edita el docente dueño
 * (o ADMIN); el servicio resuelve la unidad hasta su programa_anual y
 * exige la asignación vigente (403 'no dictás esta materia...').
 */
@ApiTags('Programa')
@Controller('unidades')
export class UnidadesController {
  constructor(private readonly programa: ProgramaService) {}

  @Roles(...EDICION_PROGRAMA)
  @Post(':id/temas')
  crearTema(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.programa.crearTema(usuarioDe(req), id, parsearDto(crearTemaSchema, body));
  }

  @Roles(...EDICION_PROGRAMA)
  @Patch(':id')
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.programa.actualizarUnidad(
      usuarioDe(req),
      id,
      parsearDto(actualizarUnidadSchema, body),
    );
  }

  @Roles(...EDICION_PROGRAMA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    await this.programa.eliminarUnidad(usuarioDe(req), id);
  }
}

/**
 * S2 (corregido L3): temas del programa — los edita el docente dueño
 * (o ADMIN); el servicio resuelve el tema hasta su programa_anual y exige
 * la asignación vigente.
 */
@ApiTags('Programa')
@Controller('temas')
export class TemasController {
  constructor(private readonly programa: ProgramaService) {}

  @Roles(...EDICION_PROGRAMA)
  @Patch(':id')
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.programa.actualizarTema(
      usuarioDe(req),
      id,
      parsearDto(actualizarTemaSchema, body),
    );
  }

  @Roles(...EDICION_PROGRAMA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    await this.programa.eliminarTema(usuarioDe(req), id);
  }
}
