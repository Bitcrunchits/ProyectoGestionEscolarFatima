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
import { CierresService } from './cierres.service';
import {
  actualizarCorteSchema,
  crearCorteSchema,
  exigidosSchema,
  informePatchSchema,
} from './cierres.dto';

type RequestConUsuario = Request & { user?: UsuarioAutenticado };

function usuarioDe(req: RequestConUsuario): UsuarioAutenticado {
  return req.user as UsuarioAutenticado;
}

/** Escritura de instancias de corte: Preceptoría/Administración (L2). */
const GESTION_CORTES = [ROLES.ADMIN, ROLES.PRECEPTORIA] as const;

/**
 * T4 (S5 de flujo-docente-r211): cierres de informes y cuatrimestres.
 * Instancias de corte configurables por Preceptoría («4, 5 o los que
 * quieran», L2 — la 5.ª «período complementario» se crea acá), saberes
 * exigidos por corte a cargo del docente (S3), borrador + confirmación +
 * «PASAR NOTAS A INFORMES DE PRECEPTORÍA» y el registro de Preceptoría con
 * auditoría. zod se parsea en el handler ANTES del servicio; 23505/23503 →
 * 409 problem+json (ADR 0014).
 */

@ApiTags('Cierres')
@Controller('ciclos/:id/cortes')
export class CortesDeCicloController {
  constructor(private readonly cierres: CierresService) {}

  /** Cortes del ciclo (lectura autenticada, JwtAuthGuard global). */
  @Get()
  listar(@Param('id', ParseIntPipe) id: number) {
    return this.cierres.listarCortesDeCiclo(id);
  }

  @Roles(...GESTION_CORTES)
  @Post()
  crear(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.cierres.crearCorte(id, parsearDto(crearCorteSchema, body));
  }

  @Roles(...GESTION_CORTES)
  @Patch(':corteId')
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Param('corteId', ParseIntPipe) corteId: number,
    @Body() body: unknown,
  ) {
    return this.cierres.actualizarCorte(id, corteId, parsearDto(actualizarCorteSchema, body));
  }

  @Roles(...GESTION_CORTES)
  @Delete(':corteId')
  @HttpCode(204)
  async borrar(
    @Param('id', ParseIntPipe) id: number,
    @Param('corteId', ParseIntPipe) corteId: number,
  ): Promise<void> {
    await this.cierres.borrarCorte(id, corteId);
  }
}

/**
 * Cortes de la comisión (docente): exigidos por corte, borrador, edición y
 * «PASAR NOTAS A INFORMES DE PRECEPTORÍA». Lectura compartida con
 * Preceptoría (ADR 0008); la escritura la exige el servicio (403 «No dictás
 * esta comisión», sin bypass de rol).
 */
@ApiTags('Cierres')
@Controller('comisiones/:id/cortes')
export class ComisionCortesController {
  constructor(private readonly cierres: CierresService) {}

  /** Cortes del ciclo de la comisión con sus exigidos resueltos (S3). */
  @Get()
  cortes(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    return this.cierres.cortesDeComision(usuarioDe(req), id);
  }

  /** El borrador del corte (filas por matrícula + exigidos con estado). */
  @Get(':corteId')
  borrador(
    @Param('id', ParseIntPipe) id: number,
    @Param('corteId', ParseIntPipe) corteId: number,
    @Req() req: RequestConUsuario,
  ) {
    return this.cierres.borradorDeCorte(usuarioDe(req), id, corteId);
  }

  /** Reemplaza los exigidos del corte para esta comisión (S3/L2). */
  @Post(':corteId/exigidos')
  exigidos(
    @Param('id', ParseIntPipe) id: number,
    @Param('corteId', ParseIntPipe) corteId: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.cierres.reemplazarExigidos(
      usuarioDe(req),
      id,
      corteId,
      parsearDto(exigidosSchema, body),
    );
  }

  /** Genera/refresca el borrador para todo el curso (doc §2). */
  @Post(':corteId/borrador')
  @HttpCode(200)
  generar(
    @Param('id', ParseIntPipe) id: number,
    @Param('corteId', ParseIntPipe) corteId: number,
    @Req() req: RequestConUsuario,
  ) {
    return this.cierres.generarBorrador(usuarioDe(req), id, corteId);
  }

  /** «PASAR NOTAS A INFORMES DE PRECEPTORÍA» (doc §2): confirma el corte. */
  @Post(':corteId/pasar')
  @HttpCode(200)
  pasar(
    @Param('id', ParseIntPipe) id: number,
    @Param('corteId', ParseIntPipe) corteId: number,
    @Req() req: RequestConUsuario,
  ) {
    return this.cierres.pasarAPreceptoria(usuarioDe(req), id, corteId);
  }
}

/**
 * Edición de un informe de trayectoria: el docente mientras esté en
 * borrador; Preceptoría/Admin sobre los confirmados (con audit_log
 * 'edicion_informe_preceptoria', doc §2 «con registro de quién hizo cada
 * cambio y cuándo»).
 */
@ApiTags('Cierres')
@Controller('informes')
export class InformesController {
  constructor(private readonly cierres: CierresService) {}

  @Patch(':id')
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.cierres.actualizarInforme(usuarioDe(req), id, parsearDto(informePatchSchema, body));
  }

  /** Historial de versiones del informe (S4): docente de la comisión o
   * ADMIN — la privacidad de los exigidos (S3) se extiende a la
   * trazabilidad; el servicio responde 403 al resto. */
  @Get(':id/versiones')
  versiones(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    return this.cierres.versionesDeInforme(usuarioDe(req), id);
  }
}

/**
 * Registro de Preceptoría: cierres confirmados por ciclo (la publicación
 * del boletín es un paso posterior, fuera de esta feature, S5).
 */
@ApiTags('Cierres')
@Roles(ROLES.ADMIN, ROLES.PRECEPTORIA)
@Controller('preceptoria')
export class PreceptoriaCierresController {
  constructor(private readonly cierres: CierresService) {}

  @Get('cierres')
  listarCierres(
    @Req() req: RequestConUsuario,
    @Query('cicloLectivoId') cicloLectivoId?: string,
  ) {
    const ciclo =
      cicloLectivoId !== undefined && cicloLectivoId !== ''
        ? Number.parseInt(cicloLectivoId, 10)
        : undefined;
    return this.cierres.cierresPreceptoria(usuarioDe(req), ciclo);
  }
}
