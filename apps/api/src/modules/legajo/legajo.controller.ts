import { Body, Controller, Get, Param, ParseIntPipe, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ROLES } from '@fatima/shared';
import type { Request } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import type { UsuarioAutenticado } from '../auth/auth.constants';
import { parsearDto } from '../../common/validation';
import { pagina } from '../../common/pagination';
import { LegajoService } from './legajo.service';
import { crearAlumnoSchema, nominaQuerySchema } from './legajo.dto';

type RequestConUsuario = Request & { user?: UsuarioAutenticado };

/**
 * S2: alumnos y nóminas (ADR 0010: alta manual por Preceptoría/Admin).
 * Tag 'Legajos' por dominio (ADR 0014).
 */
@ApiTags('Legajos')
@Controller()
export class LegajoController {
  constructor(private readonly legajo: LegajoService) {}

  /**
   * POST /alumnos: alumno + legajo + matrícula en una transacción, con
   * auditoría 'alta_alumno'. El DNI del DTO no se persiste (sin columna
   * en el modelo; ver legajo.dto).
   */
  @Roles(ROLES.ADMIN, ROLES.PRECEPTORIA)
  @Post('alumnos')
  crear(@Body() body: unknown, @Req() req: RequestConUsuario) {
    const data = parsearDto(crearAlumnoSchema, body);
    return this.legajo.crearAlumno((req.user as UsuarioAutenticado).id, data);
  }

  /** GET /divisiones/:id/nomina: matrículas vigentes + búsqueda ?q= (DER §1). */
  @Get('divisiones/:id/nomina')
  async nomina(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: Record<string, unknown> | undefined,
  ) {
    const { page, pageSize, q } = parsearDto(nominaQuerySchema, query);
    const { data, total } = await this.legajo.nomina(id, page, pageSize, q);
    return pagina(data, page, pageSize, total);
  }
}
