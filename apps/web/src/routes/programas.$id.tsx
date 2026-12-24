import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import {
  apiFetch,
  leerDetalleProblema,
  type BloqueContenidoItem,
  type CicloLectivoItem,
  type CursoItem,
  type DetallePrograma,
  type MateriaItem,
} from '../lib/api';
import { useCatalogo, useSesion } from '../lib/consultas';
import { ROLES } from '@fatima/shared';

/**
 * S6 (corregido L3): jerarquía de un programa anual (ADR 0011) — bloques
 * habilitados (programa_bloque), unidades y temas. Desde L3 la edita el
 * DOCENTE dueño de la materia (la pantalla del docente es
 * /configuracion-materias/:comisionId) o el ADMIN; Preceptoría ya no puede
 * escribir (la API responde 403 y el detalle se muestra tal cual). Los 409
 * «recurso en uso» también se muestran tal cual.
 */
export const Route = createFileRoute('/programas/$id')({
  component: Programa,
});

function Programa() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const me = useSesion();

  const detalle = useQuery({
    queryKey: ['programas', id],
    queryFn: async (): Promise<DetallePrograma | null> => {
      const res = await apiFetch(`/programas/${id}`);
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as DetallePrograma;
    },
    retry: false,
  });

  const bloques = useCatalogo<BloqueContenidoItem>('/bloques-contenido');
  const materias = useCatalogo<MateriaItem>('/materias');
  const cursos = useCatalogo<CursoItem>('/cursos');
  const ciclos = useCatalogo<CicloLectivoItem>('/ciclos-lectivos');

  const puedeEditar =
    me.data !== null &&
    me.data !== undefined &&
    (me.data.rol === ROLES.DOCENTE || me.data.rol === ROLES.ADMIN);

  // ── Acciones (los errores/oks se muestran en un solo lugar, verbatim) ──
  const [accionError, setAccionError] = useState<string | null>(null);
  const [accionOk, setAccionOk] = useState<string | null>(null);

  function alFallar(err: Error) {
    setAccionError(err.message);
    setAccionOk(null);
  }
  function alLograr(mensaje: string) {
    setAccionOk(mensaje);
    setAccionError(null);
    queryClient.invalidateQueries({ queryKey: ['programas', id] });
  }

  // Adjuntar bloque del catálogo (POST /programas/:id/bloques).
  const [bloqueAdjunto, setBloqueAdjunto] = useState('');
  const adjuntarBloque = useMutation({
    mutationFn: async (bloqueContenidoId: number) => {
      const res = await apiFetch(`/programas/${id}/bloques`, {
        method: 'POST',
        body: JSON.stringify({ bloqueContenidoId }),
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { id: number };
    },
    onSuccess: (pb) => {
      alLograr(`Bloque habilitado (${String(pb.id)}).`);
      setBloqueAdjunto('');
    },
    onError: alFallar,
  });

  // Quitar bloque del programa (DELETE /programas/:id/bloques/:pbId).
  const quitarBloque = useMutation({
    mutationFn: async (programaBloqueId: number) => {
      const res = await apiFetch(
        `/programas/${id}/bloques/${String(programaBloqueId)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => alLograr('Bloque quitado del programa.'),
    onError: alFallar,
  });

  // Crear unidad (POST /programa-bloques/:id/unidades, DER §6).
  const [unidadNombre, setUnidadNombre] = useState<Record<number, string>>({});
  const [unidadLetra, setUnidadLetra] = useState<Record<number, string>>({});
  const crearUnidad = useMutation({
    mutationFn: async (dto: {
      programaBloqueId: number;
      nombre: string;
      letraJerarquia?: string;
    }) => {
      const res = await apiFetch(
        `/programa-bloques/${String(dto.programaBloqueId)}/unidades`,
        { method: 'POST', body: JSON.stringify(dto) },
      );
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { id: number };
    },
    onSuccess: (u) => {
      alLograr(`Unidad creada (${String(u.id)}).`);
    },
    onError: alFallar,
  });

  // Eliminar unidad (DELETE /unidades/:id; con temas → 409 verbatim).
  const eliminarUnidad = useMutation({
    mutationFn: async (unidadId: number) => {
      const res = await apiFetch(`/unidades/${String(unidadId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => alLograr('Unidad eliminada.'),
    onError: alFallar,
  });

  // Crear tema (POST /unidades/:id/temas).
  const [temaNombre, setTemaNombre] = useState<Record<number, string>>({});
  const crearTema = useMutation({
    mutationFn: async (dto: { unidadId: number; nombre: string }) => {
      const res = await apiFetch(`/unidades/${String(dto.unidadId)}/temas`, {
        method: 'POST',
        body: JSON.stringify(dto),
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { id: number };
    },
    onSuccess: (t) => {
      alLograr(`Tema creado (${String(t.id)}).`);
    },
    onError: alFallar,
  });

  // Eliminar tema (DELETE /temas/:id; usado por una clase → 409 verbatim).
  const eliminarTema = useMutation({
    mutationFn: async (temaId: number) => {
      const res = await apiFetch(`/temas/${String(temaId)}`, { method: 'DELETE' });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => alLograr('Tema eliminado.'),
    onError: alFallar,
  });

  function onAdjuntarBloque(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAccionError(null);
    setAccionOk(null);
    if (bloqueAdjunto === '') {
      setAccionError('Elegí un bloque de contenidos para habilitar.');
      return;
    }
    adjuntarBloque.mutate(Number(bloqueAdjunto));
  }

  function onCrearUnidad(pbId: number) {
    setAccionError(null);
    setAccionOk(null);
    const nombre = (unidadNombre[pbId] ?? '').trim();
    if (nombre === '') {
      setAccionError('El nombre de la unidad es obligatorio.');
      return;
    }
    const letra = (unidadLetra[pbId] ?? '').trim();
    crearUnidad.mutate({
      programaBloqueId: pbId,
      nombre,
      ...(letra !== '' ? { letraJerarquia: letra } : {}),
    });
    setUnidadNombre((prev) => ({ ...prev, [pbId]: '' }));
    setUnidadLetra((prev) => ({ ...prev, [pbId]: '' }));
  }

  function onCrearTema(unidadId: number) {
    setAccionError(null);
    setAccionOk(null);
    const nombre = (temaNombre[unidadId] ?? '').trim();
    if (nombre === '') {
      setAccionError('El nombre del tema es obligatorio.');
      return;
    }
    crearTema.mutate({ unidadId, nombre });
    setTemaNombre((prev) => ({ ...prev, [unidadId]: '' }));
  }

  const nombreMateria = new Map(
    (materias.data ?? []).map((m) => [m.id, m.nombre] as const),
  );
  const numeroCurso = new Map(
    (cursos.data ?? []).map((c) => [c.id, c.numero] as const),
  );
  const anioCiclo = new Map(
    (ciclos.data ?? []).map((c) => [c.id, c.anio] as const),
  );

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 720 }}>
      <h1>Programa anual</h1>
      <p>
        <Link to="/">← Inicio</Link>
      </p>

      {detalle.isPending ? (
        <p>Cargando programa…</p>
      ) : detalle.isError ? (
        <p role="alert" style={{ color: '#b00020' }}>
          {detalle.error.message}
        </p>
      ) : detalle.data === null ? (
        <p>
          Iniciá sesión con rol Preceptoría o Administración:{' '}
          <Link to="/login">Entrar</Link>
        </p>
      ) : (
        <div>
          <h2 style={{ marginBottom: '0.25rem' }}>
            Programa {String(detalle.data.programa.id)} —{' '}
            {nombreMateria.get(detalle.data.programa.materiaId) ??
              `materia ${String(detalle.data.programa.materiaId)}`}{' '}
            · curso{' '}
            {numeroCurso.get(detalle.data.programa.cursoId) ??
              String(detalle.data.programa.cursoId)}{' '}
            · ciclo{' '}
            {anioCiclo.get(detalle.data.programa.cicloLectivoId) ??
              String(detalle.data.programa.cicloLectivoId)}
          </h2>

          {puedeEditar && (
            <form onSubmit={onAdjuntarBloque}>
              <label>
                Habilitar bloque de contenidos
                <br />
                <select
                  value={bloqueAdjunto}
                  onChange={(e) => setBloqueAdjunto(e.target.value)}
                >
                  <option value="">elegí un bloque…</option>
                  {(bloques.data ?? []).map((b) => (
                    <option key={b.id} value={String(b.id)}>
                      {b.codigo} — {b.nombre} (cuatrimestre {String(b.cuatrimestre)})
                    </option>
                  ))}
                </select>
              </label>{' '}
              <button type="submit" disabled={adjuntarBloque.isPending}>
                {adjuntarBloque.isPending ? 'Habilitando…' : 'Habilitar'}
              </button>
            </form>
          )}
          {accionError !== null && (
            <p role="alert" style={{ color: '#b00020' }}>
              {accionError}
            </p>
          )}
          {accionOk !== null && <p style={{ color: '#0a7a0a' }}>{accionOk}</p>}

          {detalle.data.bloques.length === 0 ? (
            <p style={{ color: '#777' }}>
              Todavía no hay bloques habilitados en este programa.
            </p>
          ) : (
            detalle.data.bloques.map((pb) => (
              <section key={pb.id} style={{ marginTop: '1rem' }}>
                <h3 style={{ marginBottom: '0.25rem' }}>
                  {pb.bloqueContenido.codigo} — {pb.bloqueContenido.nombre}{' '}
                  (cuatrimestre {String(pb.bloqueContenido.cuatrimestre)})
                </h3>
                {puedeEditar && (
                  <button
                    type="button"
                    disabled={quitarBloque.isPending}
                    onClick={() => {
                      setAccionError(null);
                      setAccionOk(null);
                      quitarBloque.mutate(pb.id);
                    }}
                  >
                    Quitar del programa
                  </button>
                )}
                {pb.unidades.length === 0 ? (
                  <p style={{ color: '#777' }}>Sin unidades todavía.</p>
                ) : (
                  <ul style={{ listStyle: 'none', paddingLeft: 0 }}>
                    {pb.unidades.map((u) => (
                      <li
                        key={u.id}
                        style={{
                          border: '1px solid #ddd',
                          padding: '0.5rem 1rem',
                          marginBottom: '0.5rem',
                        }}
                      >
                        <strong>
                          {u.letraJerarquia !== null && u.letraJerarquia !== ''
                            ? `${u.letraJerarquia} — `
                            : ''}
                          {u.nombre}
                        </strong>{' '}
                        {puedeEditar && (
                          <button
                            type="button"
                            disabled={eliminarUnidad.isPending}
                            onClick={() => {
                              setAccionError(null);
                              setAccionOk(null);
                              eliminarUnidad.mutate(u.id);
                            }}
                          >
                            Eliminar unidad
                          </button>
                        )}
                        {u.temas.length > 0 && (
                          <ul>
                            {u.temas.map((t) => (
                              <li key={t.id}>
                                {t.numeroJerarquia !== null
                                  ? `${String(t.numeroJerarquia)}. `
                                  : ''}
                                {t.nombre}{' '}
                                {puedeEditar && (
                                  <button
                                    type="button"
                                    disabled={eliminarTema.isPending}
                                    onClick={() => {
                                      setAccionError(null);
                                      setAccionOk(null);
                                      eliminarTema.mutate(t.id);
                                    }}
                                  >
                                    Eliminar
                                  </button>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {puedeEditar && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              onCrearTema(u.id);
                            }}
                          >
                            <input
                              type="text"
                              placeholder="nuevo tema…"
                              value={temaNombre[u.id] ?? ''}
                              onChange={(e) =>
                                setTemaNombre((prev) => ({
                                  ...prev,
                                  [u.id]: e.target.value,
                                }))
                              }
                              size={28}
                              maxLength={200}
                            />{' '}
                            <button
                              type="submit"
                              disabled={crearTema.isPending}
                            >
                              Agregar tema
                            </button>
                          </form>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {puedeEditar && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onCrearUnidad(pb.id);
                    }}
                  >
                    <input
                      type="text"
                      placeholder="nombre de la unidad…"
                      value={unidadNombre[pb.id] ?? ''}
                      onChange={(e) =>
                        setUnidadNombre((prev) => ({
                          ...prev,
                          [pb.id]: e.target.value,
                        }))
                      }
                      size={28}
                      maxLength={200}
                    />{' '}
                    <input
                      type="text"
                      placeholder="letra (opcional)"
                      value={unidadLetra[pb.id] ?? ''}
                      onChange={(e) =>
                        setUnidadLetra((prev) => ({
                          ...prev,
                          [pb.id]: e.target.value,
                        }))
                      }
                      size={10}
                      maxLength={10}
                    />{' '}
                    <button type="submit" disabled={crearUnidad.isPending}>
                      Agregar unidad
                    </button>
                  </form>
                )}
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
}
