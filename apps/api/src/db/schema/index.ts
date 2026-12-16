/**
 * Schema Drizzle del piloto (fuente de verdad física de docs/architecture/data-model.md).
 * Mapa de las 11 invariantes a constraints:
 *  1. registro_nota_vigente_uq (índice único parcial matricula+columna WHERE vigente)
 *  2. asistencia_matricula_clase_uq (única matricula+clase)
 *  3. seguimiento_saber_vigente_uq (índice único parcial matricula+comision_saber WHERE vigente)
 *  4. informe_trayectoria_matricula_comision_corte_uq (única matricula+comision+corte)
 *  5. INSTITUCION fila única (check id=1, ADR 0005): toda división y legajo pertenecen a ella
 *  6. FKs compuestas por division_id en columna_nota/registro_nota hacia comision/matricula
 *  7. FKs compuestas por division_id en asistencia hacia matricula/clase (clase replica la
 *     división de su comisión con clase_comision_division_fk)
 *  8. clase_unidad_bloque_fk (unidad pertenece al bloque) + check unidad requiere bloque;
 *     habilitación del bloque por comisión y fecha queda en la capa de servicio
 *  9. comision_materia_division_uq (comisión = materia + división)
 * 10. saber_identificador_estable_uq
 * 11. programa_anual_materia_curso_ciclo_uq + programa_division_*_curso_fk (misma división/año)
 */
export * from './common';
export * from './estructura';
export * from './legajo';
export * from './comision';
export * from './usuarios';
export * from './programa';
export * from './clases';
export * from './practicas';
export * from './asistencia';
export * from './evaluacion';
export * from './seguimiento';
export * from './informes';
export * from './convivencia';
