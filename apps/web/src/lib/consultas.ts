import { useQuery } from '@tanstack/react-query';
import {
  apiFetch,
  leerDetalleProblema,
  type CicloLectivoItem,
  type MateriaAsignada,
  type Pagina,
  type ProgramaComision,
  type UsuarioSesion,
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
