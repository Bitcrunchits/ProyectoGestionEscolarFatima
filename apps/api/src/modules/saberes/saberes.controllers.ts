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
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ROLES } from '@fatima/shared';
import { Roles } from '../auth/decorators/roles.decorator';
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { parsearDto } from '../../common/validation';
import { SaberesService } from './saberes.service';
import { SeguimientoService } from './seguimiento.service';
import {
  actualizarSaberSchema,
  crearPropuestaSchema,
  crearSaberDeUnidadSchema,
  crearSaberSchema,
  registrarSeguimientoSchema,
  resolverPropuestaSchema,
} from './saberes.dto';

type RequestConUsuario = Request & { user?: UsuarioAutenticado };

function usuarioDe(req: RequestConUsuario): UsuarioAutenticado {
  return req.user as UsuarioAutenticado;
}

/**
 * T1 (S1, S7; L1/L2 + flujo-docente R2.1.1): catálogo de saberes por
 * PROGRAMA. La escritura es del DOCENTE dueño del programa (el servicio lo
 * exige, 403 'no dictás esta materia en este año/ciclo') o ADMIN — mismo
 * guard de edición que el resto de «Configuración de materias». La lectura
 * del catálogo por programa es para cualquier usuario autenticado
 * (JwtAuthGuard global). zod se parsea en el handler ANTES del servicio;
 * 23505/23503 → 409 problem+json (ADR 0014).
 */

const EDICION_PROGRAMA = [ROLES.DOCENTE, ROLES.ADMIN] as const;

/**
 * DEPRECADO (S1 de R2.1.1): alta por unidad — POST /unidades/:id/saberes,
 * consumido por la web actual de Configuración de materias. El saber se
 * crea a nivel programa y se vincula a todos los temas de la unidad; la
 * ruta nueva es POST /programas/:id/saberes con temaIds.
 */
@ApiTags('Saberes')
@Controller('unidades/:id/saberes')
export class SaberesDeUnidadController {
  constructor(private readonly saberes: SaberesService) {}

  @Roles(...EDICION_PROGRAMA)
  @Post()
  crear(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.saberes.crearSaberDeUnidad(
      usuarioDe(req),
      id,
      parsearDto(crearSaberDeUnidadSchema, body),
    );
  }
}

/**
 * S1 (R2.1.1): saber a nivel PROGRAMA — alta (opcionalmente vinculada a
 * temas vía temaIds) y catálogo con los temas de cada saber (lectura
 * autenticada).
 */
@ApiTags('Saberes')
@Controller('programas/:id/saberes')
export class SaberesDeProgramaController {
  constructor(private readonly saberes: SaberesService) {}

  @Roles(...EDICION_PROGRAMA)
  @Post()
  crear(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.saberes.crearSaber(usuarioDe(req), id, parsearDto(crearSaberSchema, body));
  }

  @Get()
  listar(@Param('id', ParseIntPipe) id: number) {
    return this.saberes.listarSaberesDePrograma(id);
  }
}

/**
 * S7 (L2) + S1 (R2.1.1): edición del saber — texto/nodal(prioritario)/
 * temaIds (reemplazo completo de los vínculos); el identificador estable
 * nunca cambia y el FK restrict responde 409 «en uso» cuando el saber ya
 * tiene seguimientos.
 */
@ApiTags('Saberes')
@Controller('saberes')
export class SaberesController {
  constructor(private readonly saberes: SaberesService) {}

  @Roles(...EDICION_PROGRAMA)
  @Patch(':id')
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.saberes.actualizarSaber(usuarioDe(req), id, parsearDto(actualizarSaberSchema, body));
  }

  @Roles(...EDICION_PROGRAMA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    await this.saberes.eliminarSaber(usuarioDe(req), id);
  }
}

/**
 * T1 (S1 de R2.1.1): catálogo de saberes de la comisión (auto-provisión
 * idempotente de comision_saber) — árbol bloques → unidades → temas →
 * saberes + lista sinTema, que consumirán la matriz de evaluaciones y el
 * seguimiento. Acceso en el servicio: docente de la comisión o Preceptoría
 * (ADR 0008), sin @Roles.
 */
@ApiTags('Saberes')
@Controller('comisiones/:id/saberes')
export class ComisionSaberesController {
  constructor(private readonly saberes: SaberesService) {}

  @Get()
  catalogo(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    return this.saberes.catalogoDeComision(usuarioDe(req), id);
  }
}

/**
 * T3 (S6, DER §5 «Proponer saber»): el docente de la comisión propone un
 * saber desde el libro de aula o los Registros; el dueño del programa lo
 * revisa (listar + resolver) en Configuración de materias. Sin @Roles en el
 * alta: el servicio exige asignación vigente sobre la comisión, sin bypass.
 */
@ApiTags('Saberes')
@Controller('comisiones/:id/propuestas-saber')
export class ComisionPropuestasSaberController {
  constructor(private readonly saberes: SaberesService) {}

  @Post()
  crear(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.saberes.crearPropuesta(usuarioDe(req), id, parsearDto(crearPropuestaSchema, body));
  }
}

/** T3 (S6): propuestas del programa anual (pendientes + resueltas). */
@ApiTags('Saberes')
@Controller('programas/:id/propuestas')
export class PropuestasDeProgramaController {
  constructor(private readonly saberes: SaberesService) {}

  @Roles(...EDICION_PROGRAMA)
  @Get()
  listar(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    return this.saberes.listarPropuestas(usuarioDe(req), id);
  }
}

/**
 * T3 (S6): revisión de la propuesta — alta ('crear', con unidadId) o
 * vínculo ('vincular', con saberId) del saber en el mismo programa.
 */
@ApiTags('Saberes')
@Controller('propuestas-saber')
export class PropuestasSaberController {
  constructor(private readonly saberes: SaberesService) {}

  @Roles(...EDICION_PROGRAMA)
  @Post(':id/resolver')
  resolver(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.saberes.resolverPropuesta(
      usuarioDe(req),
      id,
      parsearDto(resolverPropuestaSchema, body),
    );
  }
}

/**
 * T2 (S5, DER §6): seguimiento por alumno. Solo el docente de la comisión
 * escribe; el servicio valida matrícula vigente, pertenencia del
 * comision_saber al catálogo y guarda historial + evidencia. Sin @Roles:
 * el acceso se decide contra asignacion_docente, sin bypass de rol.
 */
@ApiTags('Seguimiento')
@Controller('comisiones/:id/seguimiento')
export class ComisionSeguimientoController {
  constructor(private readonly seguimiento: SeguimientoService) {}

  @HttpCode(200)
  @Post()
  registrar(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.seguimiento.registrarSeguimiento(
      usuarioDe(req),
      id,
      parsearDto(registrarSeguimientoSchema, body),
    );
  }
}

/**
 * T2 (S3/S4 + S1 de R2.1.1): vista del formulario de trayectorias por
 * alumno — siempre acumulado, agrupado por bloque → unidad → tema →
 * saberes (un saber multi-tema aparece en cada tema con su ÚNICO estado de
 * seguimiento), adeudados = todos los pendientes (S4) contados por saber
 * DISTINCTO. Lectura: docente de la comisión o Preceptoría (ADR 0008).
 */
@ApiTags('Seguimiento')
@Controller('comisiones/:id/trayectoria')
export class ComisionTrayectoriaController {
  constructor(private readonly seguimiento: SeguimientoService) {}

  @Get(':matriculaId')
  trayectoria(
    @Param('id', ParseIntPipe) id: number,
    @Param('matriculaId', ParseIntPipe) matriculaId: number,
    @Req() req: RequestConUsuario,
  ) {
    return this.seguimiento.trayectoria(usuarioDe(req), id, matriculaId);
  }
}
