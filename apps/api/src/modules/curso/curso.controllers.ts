import {
  Body,
  Controller,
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
import { parsearDto } from '../../common/validation';
import { pagina, parsearPaginacion } from '../../common/pagination';
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { CursoService } from './curso.service';
import { actualizarClaseSchema, crearClaseSchema, registrarAsistenciaSchema } from './curso.dto';

type RequestConUsuario = Request & { user?: UsuarioAutenticado };

function usuarioDe(req: RequestConUsuario): UsuarioAutenticado {
  return req.user as UsuarioAutenticado;
}

/**
 * S3/S4: curso del docente (DER §2-§3), tag 'Curso' por dominio (ADR 0014).
 * Ninguna ruta declara @Roles: el acceso se decide en el servicio contra
 * asignacion_docente (y Preceptoría para lectura), sin bypass de rol.
 */

@ApiTags('Curso')
@Controller('me')
export class MeController {
  constructor(private readonly curso: CursoService) {}

  /**
   * «Mis materias»: comisiones del docente autenticado vía asignación
   * vigente. Filtrado por el usuario del JWT; otro usuario sin asignaciones
   * ve una lista vacía.
   */
  @Get('materias')
  async materias(@Req() req: RequestConUsuario, @Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const { data, total } = await this.curso.materiasDelDocente(usuarioDe(req).id, page, pageSize);
    return pagina(data, page, pageSize, total);
  }
}

@ApiTags('Curso')
@Controller('comisiones/:id/clases')
export class ComisionClasesController {
  constructor(private readonly curso: CursoService) {}

  /** Libro de aula: alta de clase (número siguiente propuesto por servicio). */
  @Post()
  crear(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: unknown,
    @Req() req: RequestConUsuario,
  ) {
    const data = parsearDto(crearClaseSchema, body);
    return this.curso.crearClase(usuarioDe(req).id, id, data);
  }

  /** Clases de la comisión, paginadas, más reciente primero (S4). */
  @Get()
  async listar(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Query() query: Record<string, unknown> | undefined,
  ) {
    const { page, pageSize } = parsearPaginacion(query);
    const { data, total } = await this.curso.listarClases(usuarioDe(req), id, page, pageSize);
    return pagina(data, page, pageSize, total);
  }
}

@ApiTags('Curso')
@Controller('comisiones/:id/programa')
export class ComisionProgramaController {
  constructor(private readonly curso: CursoService) {}

  /**
   * S4: catálogo de programa de la comisión (bloques habilitados con
   * unidades y temas) para los selects dependientes del libro de aula.
   * Tag 'Programa' por dominio; acceso en el servicio (docente/Preceptoría).
   */
  @ApiTags('Programa')
  @Get()
  programa(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    return this.curso.programaDeComision(usuarioDe(req), id);
  }
}

@ApiTags('Curso')
@Controller('clases')
export class ClasesController {
  constructor(private readonly curso: CursoService) {}

  /**
   * S3 (DER §3: «la selección se puede completar más tarde»): completa una
   * clase borrador — bloque/unidad/temas y campos del libro de aula. Solo el
   * docente asignado (el servicio lo exige, sin bypass de rol).
   */
  @Patch(':id')
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: unknown,
    @Req() req: RequestConUsuario,
  ) {
    const data = parsearDto(actualizarClaseSchema, body);
    return this.curso.actualizarClase(usuarioDe(req), id, data);
  }

  /** Toma de asistencia en batch por matrícula (DER §3, ADR 0007). */
  @HttpCode(200)
  @Post(':id/asistencia')
  registrar(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: unknown,
    @Req() req: RequestConUsuario,
  ) {
    const data = parsearDto(registrarAsistenciaSchema, body);
    return this.curso.registrarAsistencia(usuarioDe(req), id, data);
  }

  /** Toma de lista: clase + comisión + estado por matrícula vigente. */
  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    return this.curso.detalleClase(usuarioDe(req), id);
  }
}
