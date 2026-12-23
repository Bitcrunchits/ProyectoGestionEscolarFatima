import { useQuery } from '@tanstack/react-query';
import { apiFetch, leerDetalleProblema, type MateriaAsignada, type Pagina } from './api';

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
