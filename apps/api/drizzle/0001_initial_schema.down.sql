-- Down manual de la migración 0001 (drizzle-kit no genera migraciones down).
-- Uso: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f drizzle/0001_initial_schema.down.sql
-- Luego re-aplicar con: bun run db:migrate (y re-sembrar con: bun run db:seed).
-- CASCADE elimina también las FK entre las tablas que se listan.

DROP TABLE IF EXISTS "public"."alumno" CASCADE;
DROP TABLE IF EXISTS "public"."area" CASCADE;
DROP TABLE IF EXISTS "public"."asignacion_docente" CASCADE;
DROP TABLE IF EXISTS "public"."asignacion_horaria" CASCADE;
DROP TABLE IF EXISTS "public"."asistencia" CASCADE;
DROP TABLE IF EXISTS "public"."audit_log" CASCADE;
DROP TABLE IF EXISTS "public"."avance_tema" CASCADE;
DROP TABLE IF EXISTS "public"."bloque_contenido" CASCADE;
DROP TABLE IF EXISTS "public"."bloque_horario" CASCADE;
DROP TABLE IF EXISTS "public"."casilla_tema_division" CASCADE;
DROP TABLE IF EXISTS "public"."casilla_unidad_division" CASCADE;
DROP TABLE IF EXISTS "public"."ciclo_formativo" CASCADE;
DROP TABLE IF EXISTS "public"."ciclo_lectivo" CASCADE;
DROP TABLE IF EXISTS "public"."clase" CASCADE;
DROP TABLE IF EXISTS "public"."clase_tema" CASCADE;
DROP TABLE IF EXISTS "public"."columna_nota" CASCADE;
DROP TABLE IF EXISTS "public"."columna_saber" CASCADE;
DROP TABLE IF EXISTS "public"."comision" CASCADE;
DROP TABLE IF EXISTS "public"."comision_saber" CASCADE;
DROP TABLE IF EXISTS "public"."corte_informe" CASCADE;
DROP TABLE IF EXISTS "public"."curso" CASCADE;
DROP TABLE IF EXISTS "public"."dia_sin_clase" CASCADE;
DROP TABLE IF EXISTS "public"."division" CASCADE;
DROP TABLE IF EXISTS "public"."estado_asistencia" CASCADE;
DROP TABLE IF EXISTS "public"."evidencia_saber" CASCADE;
DROP TABLE IF EXISTS "public"."informe_saber" CASCADE;
DROP TABLE IF EXISTS "public"."informe_trayectoria" CASCADE;
DROP TABLE IF EXISTS "public"."institucion" CASCADE;
DROP TABLE IF EXISTS "public"."legajo" CASCADE;
DROP TABLE IF EXISTS "public"."lote_importacion_notas" CASCADE;
DROP TABLE IF EXISTS "public"."materia" CASCADE;
DROP TABLE IF EXISTS "public"."matricula" CASCADE;
DROP TABLE IF EXISTS "public"."observacion_convivencia" CASCADE;
DROP TABLE IF EXISTS "public"."origen_saber" CASCADE;
DROP TABLE IF EXISTS "public"."programa_anual" CASCADE;
DROP TABLE IF EXISTS "public"."programa_bloque" CASCADE;
DROP TABLE IF EXISTS "public"."programa_division" CASCADE;
DROP TABLE IF EXISTS "public"."propuesta_saber" CASCADE;
DROP TABLE IF EXISTS "public"."refresh_token" CASCADE;
DROP TABLE IF EXISTS "public"."registro_nota" CASCADE;
DROP TABLE IF EXISTS "public"."registro_nota_revision" CASCADE;
DROP TABLE IF EXISTS "public"."resumen_asistencia_docente" CASCADE;
DROP TABLE IF EXISTS "public"."saber" CASCADE;
DROP TABLE IF EXISTS "public"."saber_requerido_corte" CASCADE;
DROP TABLE IF EXISTS "public"."saber_trabajado" CASCADE;
DROP TABLE IF EXISTS "public"."seguimiento_saber" CASCADE;
DROP TABLE IF EXISTS "public"."staging_importacion" CASCADE;
DROP TABLE IF EXISTS "public"."tema" CASCADE;
DROP TABLE IF EXISTS "public"."tema_saber" CASCADE;
DROP TABLE IF EXISTS "public"."turno" CASCADE;
DROP TABLE IF EXISTS "public"."unidad" CASCADE;
DROP TABLE IF EXISTS "public"."usuario" CASCADE;

DROP TYPE IF EXISTS "public"."estado_seguimiento";
DROP TYPE IF EXISTS "public"."origen_evidencia";
DROP TYPE IF EXISTS "public"."rol_usuario";
DROP TYPE IF EXISTS "public"."tipo_informe";

DELETE FROM drizzle.__drizzle_migrations;
