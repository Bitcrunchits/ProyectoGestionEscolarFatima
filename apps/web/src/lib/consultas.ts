import { useQuery } from '@tanstack/react-query';
import {
  apiFetch,
  leerDetalleProblema,
  type BorradorCorte,
  type CatalogoSaberesComision,
  type CierresPreceptoria,
  type CicloLectivoItem,
  type ColumnaItem,
  type CorteItem,
  type CortesComision,
  type MateriaAsignada,
  type MatrizRegistros,
  type Pagina,
  type ProgramaComision,
  type SaberItem,
type Trayectoria,
  type UsuarioSesion,
  type ValorNotaItem,
  type VersionesInforme,
} from './api';

/**
 * «Mis materias» (S3): comisiones del docente autenticado vía
 * /me/materias. 401 → null (sin sesión); lo comparten /materias y
 * /comisiones/$id (título y división de la nómina).
 */
export function useMateriasDocente() {
  return useQuery({
    queryKey: ['me', 'materias'],
    queryFn: async (): Promise<Pagina<MateriaAsignada> | null> => {
      const res = await apiFetch('/me/materias');
      if (res.status === 401) {
        return null; // sin sesión: cada pantalla ofrece el acceso al login
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as Pagina<MateriaAsignada>;
    },
    retry: false,
  });
}

/**
 * `me` es la fuente de verdad de la sesión (cookies httpOnly, sin estado
 * local). 401 → null (sin sesión). Lo comparten las pantallas que necesitan
 * saber quién está logueado (inicio, configuración de Preceptoría).
 */
export function useSesion() {
  return useQuery({
    queryKey: ['me'],
    queryFn: async (): Promise<UsuarioSesion | null> => {
      const res = await apiFetch('/auth/me');
      if (res.status === 401) {
        return null; // sin sesión: cada pantalla ofrece el acceso al login
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return ((await res.json()) as { usuario: UsuarioSesion }).usuario;
    },
    retry: false,
  });
}

/**
 * Catálogo de programa de una comisión (S4, GET /comisiones/:id/programa):
 * bloques habilitados con unidades y temas, para los selects dependientes
 * de «Abrir clase» (S5). 401 → null; 403/404 → error con detalle verbatim.
 */
export function useProgramaComision(comisionId: number) {
  return useQuery({
    queryKey: ['comisiones', String(comisionId), 'programa'],
    queryFn: async (): Promise<ProgramaComision | null> => {
      const res = await apiFetch(`/comisiones/${String(comisionId)}/programa`);
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as ProgramaComision;
    },
    retry: false,
  });
}

/**
 * Catálogo de solo lectura completo (pageSize=100, S1): una llamada por ruta.
 * Lo comparten los selects de configuración (ciclos, materias, cursos,
 * bloques) y el detalle de programa. 401 → null (sesión vencida).
 */
export function useCatalogo<T>(ruta: string) {
  return useQuery({
    queryKey: ['catalogo', ruta],
    queryFn: async (): Promise<T[] | null> => {
      const res = await apiFetch(`${ruta}?pageSize=100`);
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return ((await res.json()) as Pagina<T>).data;
    },
    retry: false,
  });
}

/**
 * S8: ciclo lectivo activo (GET /ciclo-activo) — el 'abierto' vigente que
 * heredan por defecto los formularios (bloques de Preceptoría y
 * configuración de materias del docente). null si no hay ninguno abierto o
 * sin sesión (401).
 */
export function useCicloActivo() {
  return useQuery({
    queryKey: ['ciclo-activo'],
    queryFn: async (): Promise<CicloLectivoItem | null> => {
      const res = await apiFetch('/ciclo-activo');
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as CicloLectivoItem | null;
    },
    retry: false,
  });
}

/**
 * S1 (T4): saberes del programa anual (GET /programas/:id/saberes), lista
 * plana con la unidad de cada uno. 401 → null (sin sesión); 404 → error
 * con detalle verbatim. Lo consume la gestión de saberes en Configuración
 * de materias.
 */
export function useSaberesPrograma(programaId: number | null) {
  return useQuery({
    queryKey: ['programas', String(programaId ?? 0), 'saberes'],
    enabled: programaId !== null,
    queryFn: async (): Promise<SaberItem[] | null> => {
      const res = await apiFetch(`/programas/${String(programaId)}/saberes`);
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as SaberItem[];
    },
    retry: false,
  });
}

/**
 * T1 (T4): catálogo de saberes de la comisión (GET /comisiones/:id/saberes)
 * — bloques → unidades → saberes con comisionSaberId (auto-provisionado por
 * la API). 401 → null. Lo consumen el panel de seguimiento de la clase y la
 * vista de trayectoria.
 */
export function useCatalogoSaberesComision(comisionId: number | null) {
  return useQuery({
    queryKey: ['comisiones', String(comisionId ?? 0), 'saberes'],
    enabled: comisionId !== null,
    queryFn: async (): Promise<CatalogoSaberesComision | null> => {
      const res = await apiFetch(`/comisiones/${String(comisionId)}/saberes`);
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        // 403 «No dictás esta comisión» — detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as CatalogoSaberesComision;
    },
    retry: false,
  });
}

/**
 * T2 (T4): trayectoria de una matrícula (GET /comisiones/:id/trayectoria/:m)
 * — el formulario de trayectorias, siempre acumulado (S3) con el resumen
 * de adeudados (S4). Solo con matrícula elegida; 401 → null.
 */
export function useTrayectoria(comisionId: number, matriculaId: number | null) {
  return useQuery({
    queryKey: [
      'comisiones',
      String(comisionId),
      'trayectoria',
      String(matriculaId ?? 0),
    ],
    enabled: matriculaId !== null,
    queryFn: async (): Promise<Trayectoria | null> => {
      const res = await apiFetch(
        `/comisiones/${String(comisionId)}/trayectoria/${String(matriculaId)}`,
      );
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        // 403 / 422 (matrícula de otra división) — detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as Trayectoria;
    },
    retry: false,
  });
}

/**
 * T2 (S1): columnas de evaluación de la comisión (GET
 * /comisiones/:id/columnas) con sus tags de saberes y bloque. 401 → null
 * (sin sesión); 403/404 → error con detalle verbatim. La consume la
 * sección Registros (creación/edición/borrado de columnas).
 */
export function useColumnasComision(comisionId: number) {
  return useQuery({
    queryKey: ['comisiones', String(comisionId), 'columnas'],
    queryFn: async (): Promise<ColumnaItem[] | null> => {
      const res = await apiFetch(`/comisiones/${String(comisionId)}/columnas`);
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as ColumnaItem[];
    },
    retry: false,
  });
}

/**
 * T2 (S2) + S4 (R2.1.1): la matriz de la comisión (GET
 * /comisiones/:id/registros) — columnas + una fila por matrícula vigente
 * con valor y estados por saber taggeado. Con soloPendientes cada celda
 * trae SOLO los saberes adeudados (recuperatorios, «1.4"). 401 → null;
 * 403/404 → error con detalle verbatim.
 */
export function useMatrizRegistros(comisionId: number, soloPendientes = false) {
  return useQuery({
    queryKey: ['comisiones', String(comisionId), 'registros', soloPendientes],
    queryFn: async (): Promise<MatrizRegistros | null> => {
      const res = await apiFetch(
        `/comisiones/${String(comisionId)}/registros${soloPendientes ? '?soloPendientes=true' : ''}`,
      );
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as MatrizRegistros;
    },
    retry: false,
  });
}

/**
 * S4 (R2.1.1 «1.4», T2/S2): catálogo valor_nota (GET /valores-nota) —
 * el SELECT de la celda ofrece los ACTIVOS (código + nombre). 401 → null.
 */
export function useValoresNota() {
  return useQuery({
    queryKey: ['catalogo', 'valores-nota'],
    queryFn: async (): Promise<ValorNotaItem[] | null> => {
      const res = await apiFetch('/valores-nota');
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as ValorNotaItem[];
    },
    retry: false,
  });
}

/* ── Cierres (T4, S5 de flujo-docente-r211) ──────────────────────────── */

/**
 * S5: cortes del ciclo de la comisión con sus exigidos resueltos (GET
 * /comisiones/:id/cortes). 401 → null; 403/404 → detalle verbatim.
 */
export function useCortesComision(comisionId: number) {
  return useQuery({
    queryKey: ['comisiones', String(comisionId), 'cortes'],
    queryFn: async (): Promise<CortesComision | null> => {
      const res = await apiFetch(`/comisiones/${String(comisionId)}/cortes`);
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as CortesComision;
    },
    retry: false,
  });
}

/**
 * S5: borrador del corte (GET /comisiones/:id/cortes/:corteId) — filas por
 * matrícula con valoración, comentario, Por revisar y los exigidos con su
 * estado. Solo con corte elegido; 401 → null.
 */
export function useBorradorCorte(comisionId: number, corteId: number | null) {
  return useQuery({
    queryKey: ['comisiones', String(comisionId), 'cortes', String(corteId ?? 0), 'borrador'],
    enabled: corteId !== null,
    queryFn: async (): Promise<BorradorCorte | null> => {
      const res = await apiFetch(
        `/comisiones/${String(comisionId)}/cortes/${String(corteId)}`,
      );
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as BorradorCorte;
    },
    retry: false,
  });
}

/**
 * S5: cortes de un ciclo (GET /ciclos/:id/cortes) — gestión de instancias
 * de Preceptoría. 401 → null.
 */
export function useCortesCiclo(cicloLectivoId: number | null) {
  return useQuery({
    queryKey: ['ciclos', String(cicloLectivoId ?? 0), 'cortes'],
    enabled: cicloLectivoId !== null,
    queryFn: async (): Promise<CorteItem[] | null> => {
      const res = await apiFetch(`/ciclos/${String(cicloLectivoId)}/cortes`);
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as CorteItem[];
    },
    retry: false,
  });
}

/**
 * S5: cierres confirmados del ciclo para el registro de Preceptoría (GET
 * /preceptoria/cierres?cicloLectivoId=…). 401 → null; 403 → verbatim.
 */
export function useCierresPreceptoria(cicloLectivoId: number | null) {
  return useQuery({
    queryKey: ['preceptoria', 'cierres', String(cicloLectivoId ?? 0)],
    enabled: cicloLectivoId !== null,
    queryFn: async (): Promise<CierresPreceptoria | null> => {
      const res = await apiFetch(
        `/preceptoria/cierres?cicloLectivoId=${String(cicloLectivoId)}`,
      );
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as CierresPreceptoria;
    },
    retry: false,
  });
}

/**
 * S4/S5: historial de versiones de un informe (GET /informes/:id/versiones) —
 * la trazabilidad (borrador generado, ediciones y envío). Privado del
 * docente de la comisión/ADMIN; 401 → null, 403 → verbatim en pantalla.
 */
export function useVersionesInforme(informeId: number) {
  return useQuery({
    queryKey: ['informes', String(informeId), 'versiones'],
    queryFn: async (): Promise<VersionesInforme | null> => {
      const res = await apiFetch(`/informes/${String(informeId)}/versiones`);
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as VersionesInforme;
    },
    retry: false,
  });
}
