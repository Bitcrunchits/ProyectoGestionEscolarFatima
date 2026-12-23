/**
 * Fecha ISO YYYY-MM-DD del día de HOY en la zona horaria local del servidor.
 * Las columnas date de Postgres (vigencias, fechas de clase) se manejan como
 * strings YYYY-MM-DD (modo por defecto de drizzle-orm para `date`).
 */
export function hoyISO(): string {
  const ahora = new Date();
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${String(ahora.getFullYear())}-${mes}-${dia}`;
}
