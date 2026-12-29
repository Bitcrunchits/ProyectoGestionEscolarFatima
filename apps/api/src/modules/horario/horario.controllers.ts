import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ROLES } from '@fatima/shared';
import { Roles } from '../auth/decorators/roles.decorator';
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { parsearDto } from '../../common/validation';
import { pagina, parsearPaginacion } from '../../common/pagination';
import { HorarioService } from './horario.service';
import {
  actualizarBloqueHorarioSchema,
  bloquesHorarioFiltrosSchema,
  crearAsignacionHorariaSchema,
  crearBloqueHorarioSchema,
} from './horario.dto';

type RequestConUsuario = Request & { user?: UsuarioAutenticado };

function usuarioDe(req: RequestConUsuario): UsuarioAutenticado {
  return req.user as UsuarioAutenticado;
}

/**
 * S3 (preceptoria-y-edicion): horarios. Los bloques horarios (división, día,
 * hora, duración) los escribe Preceptoría/Admin; la lectura es para cualquier
 * usuario autenticado (JwtAuthGuard global). Las asignaciones horarias de
 * una comisión las escribe Preceptoría/Admin O el docente asignado (el
 * servicio lo exige contra asignacion_docente, sin bypass de rol).
 */

const ESCRITURA = [ROLES.ADMIN, ROLES.PRECEPTORIA] as const;

@ApiTags('Horario')
@Controller('bloques-horario')
export class BloquesHorarioController {
  constructor(private readonly horario: HorarioService) {}

  @Get()
  async listar(@Query() query: Record<string, unknown> | undefined) {
    const { page, pageSize } = parsearPaginacion(query);
    const filtros = parsearDto(bloquesHorarioFiltrosSchema, query ?? {});
    const { data, total } = await this.horario.listarBloques(page, pageSize, filtros.divisionId);
    return pagina(data, page, pageSize, total);
  }

  @Get(':id')
  detalle(@Param('id', ParseIntPipe) id: number) {
    return this.horario.bloques.detalle(id);
  }

  /** Duplicado (división, día, hora) → 409 bloque_horario_division_dia_hora_uq. */
  @Roles(...ESCRITURA)
  @Post()
  crear(@Body() body: unknown) {
    return this.horario.bloques.crear(parsearDto(crearBloqueHorarioSchema, body));
  }

  @Roles(...ESCRITURA)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.horario.bloques.actualizar(
      id,
      parsearDto(actualizarBloqueHorarioSchema, body),
    );
  }

  /** Con asignaciones horarias → 409 «recurso en uso» (FK restrict). */
  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.horario.bloques.eliminar(id);
  }
}

/**
 * S3: horario de una comisión — lista (con el bloque unido) y alta. Sin
 * @Roles: el acceso (Preceptoría/Admin o docente de la comisión) lo decide
 * el servicio, como el resto de las rutas por comisión.
 */
@ApiTags('Horario')
@Controller('comisiones/:id/asignaciones-horario')
export class ComisionAsignacionesHorarioController {
  constructor(private readonly horario: HorarioService) {}

  @Get()
  listar(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    return this.horario.listarAsignacionesDeComision(usuarioDe(req), id);
  }

  @Post()
  crear(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.horario.crearAsignacion(
      usuarioDe(req),
      id,
      parsearDto(crearAsignacionHorariaSchema, body),
    );
  }
}

/** S3: borrado de una asignación horaria (mismos roles que la escritura). */
@ApiTags('Horario')
@Controller('asignaciones-horario')
export class AsignacionesHorarioController {
  constructor(private readonly horario: HorarioService) {}

  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    await this.horario.eliminarAsignacion(usuarioDe(req), id);
  }
}
