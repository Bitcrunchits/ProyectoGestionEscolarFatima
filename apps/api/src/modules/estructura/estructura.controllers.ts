import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ROLES } from '@fatima/shared';
import { Roles } from '../auth/decorators/roles.decorator';
import { parsearDto } from '../../common/validation';
import { pagina, parsearPaginacion } from '../../common/pagination';
import { EstructuraService } from './estructura.service';
import {
  actualizarAreaSchema,
  actualizarAsignacionDocenteSchema,
  asignacionDocenteFiltrosSchema,
  actualizarCicloFormativoSchema,
  actualizarCicloLectivoSchema,
  actualizarComisionSchema,
  actualizarCursoSchema,
  actualizarDivisionSchema,
  actualizarMateriaSchema,
  actualizarTurnoSchema,
  crearAreaSchema,
  crearAsignacionDocenteSchema,
  crearCicloFormativoSchema,
  crearCicloLectivoSchema,
  crearComisionSchema,
  crearCursoSchema,
  crearDivisionSchema,
  crearMateriaSchema,
  crearTurnoSchema,
  usuariosFiltrosSchema,
} from './estructura.dto';

/**
 * S1: CRUD de estructura (ADR 0009/0010). Escritura reservada a
 * Administrador y Preceptoría; lectura para cualquier usuario autenticado
 * (el JwtAuthGuard global exige sesión en todas las rutas). zod se parsea en
 * el handler ANTES del servicio; unicidad violada y FK restrict se traducen
 * a 409 problem+json en la capa de acceso a datos.
 *
 * Estructura común por recurso: GET lista paginada { data, meta } con orden
 * por id, GET :id, POST, PATCH :id y DELETE :id (ADR 0014).
 *
 * S8 (corregido L3): el ciclo lectivo lo crea Secretaría (rol diferido por
 * ADR 0009; en el piloto lo hace el ADMIN a su nombre) — sus escrituras son
 * @Roles(ADMIN) y el servicio exige un único ciclo 'abierto' a la vez.
 */

const ESCRITURA = [ROLES.ADMIN, ROLES.PRECEPTORIA] as const;
const ESCRITURA_CICLO = [ROLES.ADMIN] as const;

@ApiTags('Estructura')
@Controller('ciclos-lectivos')
export class CiclosLectivosController {
  constructor(private readonly estructura: EstructuraService) {}

  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const { data, total } = await this.estructura.ciclosLectivos.listar(page, pageSize);
    return pagina(data, page, pageSize, total);
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.estructura.ciclosLectivos.detalle(id);
  }

  @Roles(...ESCRITURA_CICLO)
  @Post()
  crear(@Body() body: unknown) {
    return this.estructura.crearCicloLectivo(parsearDto(crearCicloLectivoSchema, body));
  }

  @Roles(...ESCRITURA_CICLO)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.estructura.actualizarCicloLectivo(
      id,
      parsearDto(actualizarCicloLectivoSchema, body),
    );
  }

  @Roles(...ESCRITURA_CICLO)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.estructura.ciclosLectivos.eliminar(id);
  }
}

@ApiTags('Estructura')
@Controller('turnos')
export class TurnosController {
  constructor(private readonly estructura: EstructuraService) {}

  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const { data, total } = await this.estructura.turnos.listar(page, pageSize);
    return pagina(data, page, pageSize, total);
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.estructura.turnos.detalle(id);
  }

  @Roles(...ESCRITURA)
  @Post()
  crear(@Body() body: unknown) {
    return this.estructura.turnos.crear(parsearDto(crearTurnoSchema, body));
  }

  @Roles(...ESCRITURA)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.estructura.turnos.actualizar(id, parsearDto(actualizarTurnoSchema, body));
  }

  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.estructura.turnos.eliminar(id);
  }
}

@ApiTags('Estructura')
@Controller('ciclos-formativos')
export class CiclosFormativosController {
  constructor(private readonly estructura: EstructuraService) {}

  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const { data, total } = await this.estructura.ciclosFormativos.listar(page, pageSize);
    return pagina(data, page, pageSize, total);
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.estructura.ciclosFormativos.detalle(id);
  }

  @Roles(...ESCRITURA)
  @Post()
  crear(@Body() body: unknown) {
    return this.estructura.ciclosFormativos.crear(parsearDto(crearCicloFormativoSchema, body));
  }

  @Roles(...ESCRITURA)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.estructura.ciclosFormativos.actualizar(
      id,
      parsearDto(actualizarCicloFormativoSchema, body),
    );
  }

  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.estructura.ciclosFormativos.eliminar(id);
  }
}

@ApiTags('Estructura')
@Controller('cursos')
export class CursosController {
  constructor(private readonly estructura: EstructuraService) {}

  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const { data, total } = await this.estructura.cursos.listar(page, pageSize);
    return pagina(data, page, pageSize, total);
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.estructura.cursos.detalle(id);
  }

  @Roles(...ESCRITURA)
  @Post()
  crear(@Body() body: unknown) {
    return this.estructura.cursos.crear(parsearDto(crearCursoSchema, body));
  }

  @Roles(...ESCRITURA)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.estructura.cursos.actualizar(id, parsearDto(actualizarCursoSchema, body));
  }

  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.estructura.cursos.eliminar(id);
  }
}

@ApiTags('Estructura')
@Controller('divisiones')
export class DivisionesController {
  constructor(private readonly estructura: EstructuraService) {}

  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const { data, total } = await this.estructura.divisiones.listar(page, pageSize);
    return pagina(data, page, pageSize, total);
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.estructura.divisiones.detalle(id);
  }

  @Roles(...ESCRITURA)
  @Post()
  crear(@Body() body: unknown) {
    return this.estructura.divisiones.crear(parsearDto(crearDivisionSchema, body));
  }

  @Roles(...ESCRITURA)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.estructura.divisiones.actualizar(id, parsearDto(actualizarDivisionSchema, body));
  }

  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.estructura.divisiones.eliminar(id);
  }
}

@ApiTags('Estructura')
@Controller('areas')
export class AreasController {
  constructor(private readonly estructura: EstructuraService) {}

  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const { data, total } = await this.estructura.areas.listar(page, pageSize);
    return pagina(data, page, pageSize, total);
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.estructura.areas.detalle(id);
  }

  @Roles(...ESCRITURA)
  @Post()
  crear(@Body() body: unknown) {
    return this.estructura.areas.crear(parsearDto(crearAreaSchema, body));
  }

  @Roles(...ESCRITURA)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.estructura.areas.actualizar(id, parsearDto(actualizarAreaSchema, body));
  }

  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.estructura.areas.eliminar(id);
  }
}

@ApiTags('Estructura')
@Controller('materias')
export class MateriasController {
  constructor(private readonly estructura: EstructuraService) {}

  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const { data, total } = await this.estructura.materias.listar(page, pageSize);
    return pagina(data, page, pageSize, total);
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.estructura.materias.detalle(id);
  }

  @Roles(...ESCRITURA)
  @Post()
  crear(@Body() body: unknown) {
    return this.estructura.materias.crear(parsearDto(crearMateriaSchema, body));
  }

  @Roles(...ESCRITURA)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.estructura.materias.actualizar(id, parsearDto(actualizarMateriaSchema, body));
  }

  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.estructura.materias.eliminar(id);
  }
}

/**
 * S3 (preceptoria-y-edicion): catálogo de usuarios activos por rol para el
 * select de docentes de la pantalla de asignaciones. Solo Preceptoría/Admin
 * (el listado de personas no es público); sin hash ni flags de credenciales.
 */
const LECTURA_USUARIOS = [ROLES.ADMIN, ROLES.PRECEPTORIA] as const;

@ApiTags('Estructura')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly estructura: EstructuraService) {}

  @Roles(...LECTURA_USUARIOS)
  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const filtros = parsearDto(usuariosFiltrosSchema, query ?? {});
    const { data, total } = await this.estructura.listarUsuarios(
      page,
      pageSize,
      filtros.rol,
    );
    return pagina(data, page, pageSize, total);
  }
}

@ApiTags('Estructura')
@Controller('comisiones')
export class ComisionesController {
  constructor(private readonly estructura: EstructuraService) {}

  /** S3: con materia y división unidas (nombre legible para Asignaciones). */
  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const { data, total } = await this.estructura.listarComisiones(page, pageSize);
    return pagina(data, page, pageSize, total);
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.estructura.comisiones.detalle(id);
  }

  /** Comisión = materia + división (inv. 9); duplicada → 409 comision_materia_division_uq. */
  @Roles(...ESCRITURA)
  @Post()
  crear(@Body() body: unknown) {
    return this.estructura.comisiones.crear(parsearDto(crearComisionSchema, body));
  }

  @Roles(...ESCRITURA)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.estructura.comisiones.actualizar(id, parsearDto(actualizarComisionSchema, body));
  }

  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.estructura.comisiones.eliminar(id);
  }
}

/**
 * S8: ciclo lectivo activo (el 'abierto') para los defaults de la web —
 * los formularios de Preceptoría y docente preseleccionan el ciclo vigente.
 * Lectura para autenticados; null si no hay ninguno abierto.
 */
@ApiTags('Estructura')
@Controller('ciclo-activo')
export class CicloActivoController {
  constructor(private readonly estructura: EstructuraService) {}

  @Get()
  cicloActivo() {
    return this.estructura.cicloActivo();
  }
}

/**
 * Catálogo de estados de asistencia sembrado (ADR 0007). Solo lectura para
 * autenticados: la grilla de toma de asistencia lo consume en lugar de una
 * constante hardcodeada del frontend.
 */
@ApiTags('Estructura')
@Controller('estados-asistencia')
export class EstadosAsistenciaController {
  constructor(private readonly estructura: EstructuraService) {}

  @Get()
  listar() {
    return this.estructura.estadosAsistencia();
  }
}

@ApiTags('Estructura')
@Controller('asignaciones-docente')
export class AsignacionesDocenteController {
  constructor(private readonly estructura: EstructuraService) {}

  /** S3: filtrable por comisión (docente de cada comisión en Asignaciones). */
  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const filtros = parsearDto(asignacionDocenteFiltrosSchema, query ?? {});
    const { data, total } = await this.estructura.listarAsignacionesDocente(
      page,
      pageSize,
      filtros.comisionId,
    );
    return pagina(data, page, pageSize, total);
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.estructura.asignacionesDocente.detalle(id);
  }

  /**
   * Alta de asignación (ADR 0010: Preceptoría vincula docente ↔ comisión).
   * vigenciaDesde por defecto hoy para que «Mis materias» la vea de inmediato.
   */
  @Roles(...ESCRITURA)
  @Post()
  crear(@Body() body: unknown) {
    const data = parsearDto(crearAsignacionDocenteSchema, body);
    return this.estructura.asignacionesDocente.crear({
      ...data,
      vigenciaDesde: this.estructura.vigenciaPorDefecto(data.vigenciaDesde),
    });
  }

  @Roles(...ESCRITURA)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.estructura.asignacionesDocente.actualizar(
      id,
      parsearDto(actualizarAsignacionDocenteSchema, body),
    );
  }

  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.estructura.asignacionesDocente.eliminar(id);
  }
}
