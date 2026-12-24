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
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ROLES } from '@fatima/shared';
import { Roles } from '../auth/decorators/roles.decorator';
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
  programaFiltrosSchema,
} from './programa.dto';

/**
 * S1/S2: catálogo de programa (DER §5-§6; ADR 0011). Escritura reservada a
 * Administrador y Preceptoría; lectura para cualquier usuario autenticado
 * (JwtAuthGuard global). zod se parsea en el handler ANTES del servicio;
 * 23505→409 y 23503→409/400 en la capa de acceso a datos (ADR 0014).
 */

const ESCRITURA = [ROLES.ADMIN, ROLES.PRECEPTORIA] as const;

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
 * S2: programa anual compartido por materia+año (ADR 0011). POST crea el
 * programa (unicidad materia+curso+ciclo → 409); los bloques habilitados se
 * vinculan con POST /programas/:id/bloques (programa_bloque).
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

  @Roles(...ESCRITURA)
  @Post()
  crear(@Body() body: unknown) {
    return this.programa.crearPrograma(parsearDto(crearProgramaSchema, body));
  }

  /** Vincula (habilita) un bloque de contenidos al programa. */
  @Roles(...ESCRITURA)
  @Post(':id/bloques')
  activarBloque(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.programa.activarBloque(id, parsearDto(crearProgramaBloqueSchema, body));
  }

  /** Desvincula un bloque del programa; con unidades → 409 en uso. */
  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id/bloques/:programaBloqueId')
  quitarBloque(
    @Param('id', ParseIntPipe) id: number,
    @Param('programaBloqueId', ParseIntPipe) programaBloqueId: number,
  ) {
    return this.programa.quitarBloque(id, programaBloqueId);
  }
}

/** S2: unidades dentro de un programa_bloque (DER §6). */
@ApiTags('Programa')
@Controller('programa-bloques')
export class ProgramaBloquesController {
  constructor(private readonly programa: ProgramaService) {}

  @Roles(...ESCRITURA)
  @Post(':id/unidades')
  crearUnidad(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.programa.crearUnidad(id, parsearDto(crearUnidadSchema, body));
  }
}

@ApiTags('Programa')
@Controller('unidades')
export class UnidadesController {
  constructor(private readonly programa: ProgramaService) {}

  @Roles(...ESCRITURA)
  @Post(':id/temas')
  crearTema(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.programa.crearTema(id, parsearDto(crearTemaSchema, body));
  }

  @Roles(...ESCRITURA)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.programa.unidades.actualizar(id, parsearDto(actualizarUnidadSchema, body));
  }

  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.programa.unidades.eliminar(id);
  }
}

@ApiTags('Programa')
@Controller('temas')
export class TemasController {
  constructor(private readonly programa: ProgramaService) {}

  @Roles(...ESCRITURA)
  @Patch(':id')
  actualizar(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.programa.temas.actualizar(id, parsearDto(actualizarTemaSchema, body));
  }

  @Roles(...ESCRITURA)
  @HttpCode(204)
  @Delete(':id')
  async eliminar(@Param('id', ParseIntPipe) id: number) {
    await this.programa.temas.eliminar(id);
  }
}
