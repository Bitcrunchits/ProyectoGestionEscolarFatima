import { sql } from 'drizzle-orm';
import { saber } from '../db/schema';
import type { Database } from '../db/client';

/** Tipo del cliente dentro de una transacción Drizzle (mismos builders). */
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
export type ClienteDb = Database | Tx;

/**
 * Identificador estable siguiente de saber: 'S' + máximo sufijo numérico
 * existente + 1, con ceros a 4 dígitos (esquema documentado en
 * SaberesService, invariante 10: la secuencia es de TODA la institución —
 * saber_identificador_estable_uq es global — y no por programa). Los
 * identificadores no numéricos (importaciones futuras) no participan del
 * conteo. Compartido por SaberesService y la importación de programa por
 * división (S4 de config-materias-ajustes), que asigna S000x NUEVOS a los
 * saberes copiados.
 */
export async function siguienteIdentificadorSaber(cliente: ClienteDb): Promise<string> {
  const [fila] = await cliente
    .select({
      maximo: sql<
        number | null
      >`max(substring(${saber.identificadorEstable} from 2)::int)`,
    })
    .from(saber)
    .where(sql`${saber.identificadorEstable} ~ '^S[0-9]+$'`);
  const siguiente = (fila?.maximo ?? 0) + 1;
  return `S${String(siguiente).padStart(4, '0')}`;
}
