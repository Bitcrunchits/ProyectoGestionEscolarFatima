import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ROLES } from '@fatima/shared';
import { Roles } from '../auth/decorators/roles.decorator';
import { parsearDto } from '../../common/validation';
import { ValorNotaService } from './valor-nota.service';
import { actualizarValorNotaSchema, crearValorNotaSchema } from './valor-nota.dto';

/**
 * T2 (S2 de flujo-docente-r211): catálogo valor_nota — la escala de la
 * celda de Registros (NE, B, MB, OP, AUS, 7-10, AP, EXE, LIB + los que la
 * institución agregue). GET para cualquier autenticado (dropdowns de la
 * celda); escritura para ADMIN/PRECEPTORÍA (renombrar/desactivar/agregar).
 * DELETE: suave (200 con la fila, activo=false) si el código ya se usó en
 * celdas; físico (204) si nunca se usó. zod se parsea en el handler ANTES
 * del servicio; 23505 → 409 problem+json (ADR 0014).
 */
const EDICION = [ROLES.ADMIN, ROLES.PRECEPTORIA] as const;

@ApiTags('Valores de nota')
@Controller('valores-nota')
export class ValoresNotaController {
  constructor(private readonly valoresNota: ValorNotaService) {}

  @Get()
  listar() {
    return this.valoresNota.listar();
  }

  @Roles(...EDICION)
  @Post()
  crear(@Body() body: unknown) {
    return this.valoresNota.crear(parsearDto(crearValorNotaSchema, body));
  }

  @Roles(...EDICION)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.valoresNota.actualizar(id, parsearDto(actualizarValorNotaSchema, body));
  }

  /**
   * Borrado dinámico: 200 + fila con activo=false (suave, referido) o 204
   * (físico, nunca usado). Con @Res passthrough el filtro global sigue
   * serializando problem+json en los errores.
   */
  @Roles(...EDICION)
  @Delete(':id')
  async eliminar(
    @Param('id', ParseIntPipe) id: number,
    @Res({ passthrough: true }) res: Response,
  ) {
    const resultado = await this.valoresNota.eliminar(id);
    if (resultado.soft) {
      res.status(200);
      return resultado.valor;
    }
    res.status(204);
    return;
  }
}
