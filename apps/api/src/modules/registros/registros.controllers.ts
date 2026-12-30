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
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { parsearDto } from '../../common/validation';
import { RegistrosService } from './registros.service';
import { actualizarColumnaSchema, crearColumnaSchema, guardarCeldaSchema } from './registros.dto';

type RequestConUsuario = Request & { user?: UsuarioAutenticado };

function usuarioDe(req: RequestConUsuario): UsuarioAutenticado {
  return req.user as UsuarioAutenticado;
}

/**
 * Registros (DER §4; T1 de registros-matriz): la planilla de evaluación.
 * Sin @Roles en ninguna ruta: el acceso se decide en el servicio contra
 * asignacion_docente (escritura solo para el docente de la comisión, sin
 * bypass de rol) y lectura para el docente o Preceptoría (ADR 0008).
 * zod se parsea en el handler ANTES del servicio; 23503/23505 → 409
 * problem+json (ADR 0014).
 */

/**
 * S1 (L1/CB1): columnas de evaluación de la comisión — alta (docente de
 * la comisión, 403 para el resto) y listado con tags de saberes + bloque
 * (docente o Preceptoría).
 */
@ApiTags('Registros')
@Controller('comisiones/:id/columnas')
export class ComisionColumnasController {
  constructor(private readonly registros: RegistrosService) {}

  @Post()
  crear(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.registros.crearColumna(usuarioDe(req), id, parsearDto(crearColumnaSchema, body));
  }

  @Get()
  listar(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    return this.registros.listarColumnas(usuarioDe(req), id);
  }
}

/**
 * S1: edición/eliminación de una columna — solo el docente de su comisión.
 * El borrado con registros existentes responde 409 «recurso en uso» (FK
 * restrict de registro_nota, 23503).
 */
@ApiTags('Registros')
@Controller('columnas')
export class ColumnasController {
  constructor(private readonly registros: RegistrosService) {}

  @Patch(':id')
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.registros.actualizarColumna(
      usuarioDe(req),
      id,
      parsearDto(actualizarColumnaSchema, body),
    );
  }

  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number, @Req() req: RequestConUsuario) {
    await this.registros.eliminarColumna(usuarioDe(req), id);
  }
}

/**
 * S2/S3 (DER §4, L2) + S4 (R2.1.1): la matriz de la comisión y el
 * guardado de celda. La matriz la lee el docente de la comisión o
 * Preceptoría; el guardado es del docente (nota + marcas manuales de
 * saberes en UNA transacción, con las evidencias que alimentan la
 * trayectoria, S5).
 *
 * S4 (recuperatorios): GET ?soloPendientes=true — cada celda muestra
 * SOLO los saberes adeudados (estado !== 'apropiado'): el filtrado
 * automático por alumno que pide el documento («1.4»), para no revisar
 * qué ya acredito en una evaluación recuperatoria.
 */
@ApiTags('Registros')
@Controller('comisiones/:id/registros')
export class ComisionRegistrosController {
  constructor(private readonly registros: RegistrosService) {}

  @Get()
  matriz(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Query('soloPendientes') soloPendientes?: string,
  ) {
    return this.registros.matriz(usuarioDe(req), id, soloPendientes === 'true');
  }

  /** Guardado de celda: valor + marcas de saberes; 200 con la celda. */
  @HttpCode(200)
  @Post()
  guardar(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: RequestConUsuario,
    @Body() body: unknown,
  ) {
    return this.registros.guardarCelda(usuarioDe(req), id, parsearDto(guardarCeldaSchema, body));
  }
}
