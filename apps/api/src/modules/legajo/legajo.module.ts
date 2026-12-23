import { Module } from '@nestjs/common';
import { LegajoController } from './legajo.controller';
import { LegajoService } from './legajo.service';

/** S2: alumnos, legajos, matrículas y nóminas (ADR 0010, DER §1). */
@Module({
  controllers: [LegajoController],
  providers: [LegajoService],
})
export class LegajoModule {}
