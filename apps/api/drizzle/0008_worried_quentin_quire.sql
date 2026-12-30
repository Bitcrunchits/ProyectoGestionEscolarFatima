ALTER TABLE "programa_anual" ADD COLUMN "division_id" integer;--> statement-breakpoint
ALTER TABLE "programa_anual" ADD CONSTRAINT "programa_anual_division_id_division_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."division"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
-- Backfill S3 (config-materias-ajustes): cada programa existente pasa a la
-- primera división (MIN) del mismo materia+curso+ciclo que tenga comisión;
-- el programa compartido del año queda anclado a UNA división y las demás
-- quedan sin programa (la web ofrecerá importarlo).
UPDATE programa_anual p SET division_id = (SELECT MIN(c.division_id) FROM comision c JOIN division d ON d.id = c.division_id WHERE c.materia_id = p.materia_id AND d.curso_id = p.curso_id AND d.turno_id IN (SELECT t.id FROM turno t WHERE t.ciclo_lectivo_id = p.ciclo_lectivo_id));--> statement-breakpoint
ALTER TABLE "programa_anual" ALTER COLUMN "division_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "programa_anual" DROP CONSTRAINT "programa_anual_materia_curso_ciclo_uq";--> statement-breakpoint
ALTER TABLE "programa_anual" ADD CONSTRAINT "programa_anual_materia_division_ciclo_uq" UNIQUE("materia_id","division_id","ciclo_lectivo_id");
