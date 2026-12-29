import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import {
  apiFetch,
  leerDetalleProblema,
  type BloqueContenidoItem,
  type Pagina,
  type SaberItem,
} from '../lib/api';
import { useMateriasDocente, useProgramaComision, useSaberesPrograma } from '../lib/consultas';

/**
 * S2/S6 (corregido L3): «Configuración de materias» del DOCENTE (DER §5) —
 * inserta el programa proyectado de SU materia: crea el programa anual
 * (materia+curso+ciclo de la comisión, ADR 0011), adjunta bloques del
 * catálogo de Preceptoría (filtrados por el ciclo de la comisión) y carga
 * unidades y temas. Preceptoría/Admin que visiten reciben los 403 de la API
 * (lectura por comisión / escritura del dueño) y se muestran tal cual.
 */
export const Route = createFileRoute('/configuracion-materias/$comisionId')({
  component: ConfiguracionMaterias,
});

function ConfiguracionMaterias() {
  const { comisionId: idParam } = Route.useParams();
  const comisionId = Number(idParam);
  const queryClient = useQueryClient();

  // Contexto de la comisión: materia/curso/ciclo desde «Mis materias»
  // (solo el docente asignado lo tiene; Preceptoría/Admin no).
  const materias = useMateriasDocente();
  const comision =
    materias.data?.data.find((m) => m.id === comisionId) ?? undefined;

  // Programa de la materia+año de la comisión (S4): bloques habilitados con
  // unidades y temas; null si todavía no hay programa cargado.
  const programa = useProgramaComision(comisionId);
  const programaId = programa.data?.programa?.id ?? null;

  // S1 (T4): saberes del programa anual (lista plana con unidad) para la
  // gestión bajo cada unidad de Configuración de materias.
  const saberes = useSaberesPrograma(programaId);
  const saberesPorUnidad = new Map<number, SaberItem[]>();
  for (const s of saberes.data ?? []) {
    const lista = saberesPorUnidad.get(s.unidad.id) ?? [];
    lista.push(s);
    saberesPorUnidad.set(s.unidad.id, lista);
  }

  const [accionError, setAccionError] = useState<string | null>(null);
  const [accionOk, setAccionOk] = useState<string | null>(null);

  function alFallar(err: Error) {
    setAccionError(err.message);
    setAccionOk(null);
  }
  function alLograr(mensaje: string) {
    setAccionOk(mensaje);
    setAccionError(null);
    queryClient.invalidateQueries({
      queryKey: ['comisiones', String(comisionId), 'programa'],
    });
    if (programaId !== null) {
      queryClient.invalidateQueries({
        queryKey: ['programas', String(programaId), 'saberes'],
      });
    }
  }

  // ── Crear programa anual (POST /programas, S2/ADR 0011) ──
  const crearPrograma = useMutation({
    mutationFn: async (dto: {
      materiaId: number;
      cursoId: number;
      cicloLectivoId: number;
    }) => {
      const res = await apiFetch('/programas', {
        method: 'POST',
        body: JSON.stringify(dto),
      });
      if (!res.ok) {
        // 403 'no dictás esta materia en este año/ciclo' / 409 unicidad:
        // detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { id: number };
    },
    onSuccess: (p) => {
      alLograr(`Programa ${String(p.id)} creado.`);
    },
    onError: alFallar,
  });

  // ── Catálogo de bloques del ciclo de la comisión (Preceptoría, S1) ──
  const cicloLectivoId = comision?.cicloLectivo.id;
  const bloquesCatalogo = useQuery({
    queryKey: ['catalogo', 'bloques-contenido', String(cicloLectivoId ?? 0)],
    enabled: cicloLectivoId !== undefined,
    queryFn: async (): Promise<BloqueContenidoItem[]> => {
      const res = await apiFetch(
        `/bloques-contenido?cicloLectivoId=${String(cicloLectivoId)}&pageSize=100`,
      );
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return ((await res.json()) as Pagina<BloqueContenidoItem>).data;
    },
    retry: false,
  });

  // Adjuntar bloque (POST /programas/:id/bloques).
  const [bloqueAdjunto, setBloqueAdjunto] = useState('');
  const adjuntarBloque = useMutation({
    mutationFn: async (dto: { programaId: number; bloqueContenidoId: number }) => {
      const res = await apiFetch(`/programas/${String(dto.programaId)}/bloques`, {
        method: 'POST',
        body: JSON.stringify({ bloqueContenidoId: dto.bloqueContenidoId }),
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
    mutationFn: async (dto: { programaId: number; programaBloqueId: number }) => {
      const res = await apiFetch(
        `/programas/${String(dto.programaId)}/bloques/${String(dto.programaBloqueId)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        // 409 «recurso en uso» si el bloque tiene unidades: verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => alLograr('Bloque quitado del programa.'),
    onError: alFallar,
  });

  // Crear unidad (POST /programa-bloques/:id/unidades, DER §6):
  // nombre + letra de jerarquía opcional.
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

  // Crear tema (POST /unidades/:id/temas): nombre.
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
      const res = await apiFetch(`/temas/${String(temaId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => alLograr('Tema eliminado.'),
    onError: alFallar,
  });

  // ── Saberes de la unidad (S1/S7, T4) ──
  // Crear saber (POST /unidades/:id/saberes): texto + nodal opcional; el
  // identificador estable lo genera la API y nunca cambia.
  const [saberTexto, setSaberTexto] = useState<Record<number, string>>({});
  const [saberNodal, setSaberNodal] = useState<Record<number, boolean>>({});
  const crearSaber = useMutation({
    mutationFn: async (dto: { unidadId: number; texto: string; nodalMinimo: boolean }) => {
      const res = await apiFetch(`/unidades/${String(dto.unidadId)}/saberes`, {
        method: 'POST',
        body: JSON.stringify({
          texto: dto.texto,
          ...(dto.nodalMinimo ? { nodalMinimo: true } : {}),
        }),
      });
      if (!res.ok) {
        // 403 dueño / 400 DTO — detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as SaberItem;
    },
    onSuccess: (s) => {
      alLograr(`Saber ${s.identificadorEstable} creado.`);
    },
    onError: alFallar,
  });

  // Editar saber (PATCH /saberes/:id): texto y nodal; el identificador
  // estable se muestra solo lectura (invariante 10) y cambiar el texto
  // sube la revisión (S7).
  const [editandoSaber, setEditandoSaber] = useState<number | null>(null);
  const [editTexto, setEditTexto] = useState('');
  const [editNodal, setEditNodal] = useState(false);
  const editarSaber = useMutation({
    mutationFn: async (dto: { saberId: number; texto: string; nodalMinimo: boolean }) => {
      const res = await apiFetch(`/saberes/${String(dto.saberId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ texto: dto.texto, nodalMinimo: dto.nodalMinimo }),
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as SaberItem;
    },
    onSuccess: (s) => {
      alLograr(
        `Saber ${s.identificadorEstable} actualizado (revisión ${String(s.revisionActual)}).`,
      );
      setEditandoSaber(null);
    },
    onError: alFallar,
  });

  // Eliminar saber (DELETE /saberes/:id); con seguimientos/comision_saber
  // → 409 «recurso en uso» verbatim.
  const eliminarSaber = useMutation({
    mutationFn: async (saberId: number) => {
      const res = await apiFetch(`/saberes/${String(saberId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => alLograr('Saber eliminado.'),
    onError: alFallar,
  });

  function onCrearPrograma() {
    setAccionError(null);
    setAccionOk(null);
    if (comision === undefined) {
      return; // sin contexto de comisión no hay programa que crear
    }
    crearPrograma.mutate({
      materiaId: comision.materia.id,
      cursoId: comision.curso.id,
      cicloLectivoId: comision.cicloLectivo.id,
    });
  }

  function onAdjuntarBloque(e: FormEvent<HTMLFormElement>, programaId: number) {
    e.preventDefault();
    setAccionError(null);
    setAccionOk(null);
    if (bloqueAdjunto === '') {
      setAccionError('Elegí un bloque de contenidos para habilitar.');
      return;
    }
    adjuntarBloque.mutate({ programaId, bloqueContenidoId: Number(bloqueAdjunto) });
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

  function onCrearSaber(unidadId: number) {
    setAccionError(null);
    setAccionOk(null);
    const texto = (saberTexto[unidadId] ?? '').trim();
    if (texto === '') {
      setAccionError('El texto del saber es obligatorio.');
      return;
    }
    crearSaber.mutate({
      unidadId,
      texto,
      nodalMinimo: saberNodal[unidadId] ?? false,
    });
    setSaberTexto((prev) => ({ ...prev, [unidadId]: '' }));
    setSaberNodal((prev) => ({ ...prev, [unidadId]: false }));
  }

  const titulo =
    comision !== undefined
      ? `${comision.materia.nombre} — Curso ${String(comision.curso.numero)} · Ciclo lectivo ${String(comision.cicloLectivo.anio)}`
      : `Comisión ${idParam}`;

  const bloques = programa.data?.bloques ?? [];
  const adjuntados = new Set(bloques.map((b) => b.codigo));
  const disponibles = (bloquesCatalogo.data ?? []).filter(
    (b) => !adjuntados.has(b.codigo),
  );

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 720 }}>
      <h1>Configuración de materias</h1>
      <p>
        <Link to="/materias">← Mis materias</Link>
      </p>
      <h2 style={{ marginBottom: '0.25rem' }}>{titulo}</h2>
      {comision !== undefined && (
        <p style={{ color: '#555' }}>
          {comision.area.nombre} · División {comision.division.nombre}
        </p>
      )}

      {programa.isPending ? (
        <p>Cargando el programa de la materia…</p>
      ) : programa.isError ? (
        <p role="alert" style={{ color: '#b00020' }}>
          {programa.error.message}
        </p>
      ) : programa.data === null ? (
        <p>
          Iniciá sesión como docente de esta comisión:{' '}
          <Link to="/login">Entrar</Link>
        </p>
      ) : programa.data.programa === null ? (
        comision === undefined ? (
          <p style={{ color: '#777' }}>
            Sin programa cargado para esta materia y año.
          </p>
        ) : (
          <section>
            <p>
              Todavía no hay programa anual para esta materia y año (ADR 0011).
              Crealo para poder adjuntar bloques, unidades y temas.
            </p>
            <button
              type="button"
              onClick={onCrearPrograma}
              disabled={crearPrograma.isPending}
            >
              {crearPrograma.isPending ? 'Creando…' : 'Crear programa'}
            </button>
          </section>
        )
      ) : (
        <div>
          <p style={{ color: '#555' }}>
            Programa anual {String(programa.data.programa.id)} (materia + curso +
            ciclo lectivo, compartido por las divisiones del año).
          </p>

          {comision !== undefined && (
            <section>
              <h3>Adjuntar bloque de contenidos</h3>
              {bloquesCatalogo.isError ? (
                <p role="alert" style={{ color: '#b00020' }}>
                  {bloquesCatalogo.error.message}
                </p>
              ) : disponibles.length === 0 ? (
                <p style={{ color: '#777' }}>
                  No quedan bloques del ciclo lectivo{' '}
                  {String(comision.cicloLectivo.anio)} sin adjuntar (los crea
                  Preceptoría en «Bloques de contenidos»).
                </p>
              ) : (
                <form onSubmit={(e) => onAdjuntarBloque(e, programa.data?.programa?.id ?? 0)}>
                  <label>
                    Bloque (catálogo de Preceptoría, ciclo{' '}
                    {String(comision.cicloLectivo.anio)})
                    <br />
                    <select
                      value={bloqueAdjunto}
                      onChange={(e) => setBloqueAdjunto(e.target.value)}
                    >
                      <option value="">elegí un bloque…</option>
                      {disponibles.map((b) => (
                        <option key={b.id} value={String(b.id)}>
                          {b.codigo} — {b.nombre} (
                          {b.cuatrimestre === 1
                            ? '1.er cuatrimestre'
                            : '2.º cuatrimestre'}
                          , ciclo {b.cicloFormativo})
                        </option>
                      ))}
                    </select>
                  </label>{' '}
                  <button type="submit" disabled={adjuntarBloque.isPending}>
                    {adjuntarBloque.isPending ? 'Habilitando…' : 'Habilitar'}
                  </button>
                </form>
              )}
            </section>
          )}

          {accionError !== null && (
            <p role="alert" style={{ color: '#b00020' }}>
              {accionError}
            </p>
          )}
          {accionOk !== null && <p style={{ color: '#0a7a0a' }}>{accionOk}</p>}

          {bloques.length === 0 ? (
            <p style={{ color: '#777' }}>
              Todavía no hay bloques habilitados en este programa.
            </p>
          ) : (
            bloques.map((pb) => (
              <section key={pb.id} style={{ marginTop: '1rem' }}>
                <h3 style={{ marginBottom: '0.25rem' }}>
                  {pb.codigo} — {pb.nombre} (
                  {pb.cuatrimestre === 1 ? '1.er cuatrimestre' : '2.º cuatrimestre'})
                </h3>
                {programaId !== null && (
                  <button
                    type="button"
                    disabled={quitarBloque.isPending}
                    onClick={() => {
                      setAccionError(null);
                      setAccionOk(null);
                      quitarBloque.mutate({
                        programaId,
                        programaBloqueId: pb.id,
                      });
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
                        {u.temas.length > 0 && (
                          <ul>
                            {u.temas.map((t) => (
                              <li key={t.id}>
                                {t.numeroJerarquia !== null
                                  ? `${String(t.numeroJerarquia)}. `
                                  : ''}
                                {t.nombre}{' '}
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
                              </li>
                            ))}
                          </ul>
                        )}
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
                          <button type="submit" disabled={crearTema.isPending}>
                            Agregar tema
                          </button>
                        </form>
                        {/* S1/S7 (T4): saberes de la unidad — identificador
                            estable + texto + nodal, alta/edición/borrado. */}
                        <div style={{ marginTop: '0.5rem' }}>
                          <strong>Saberes</strong>
                          {saberes.isPending ? (
                            <p style={{ color: '#777', margin: '0.25rem 0' }}>
                              Cargando saberes…
                            </p>
                          ) : saberes.isError ? (
                            <p role="alert" style={{ color: '#b00020', margin: '0.25rem 0' }}>
                              {saberes.error.message}
                            </p>
                          ) : (
                            <>
                              {(saberesPorUnidad.get(u.id) ?? []).length === 0 ? (
                                <p style={{ color: '#777', margin: '0.25rem 0' }}>
                                  Sin saberes todavía.
                                </p>
                              ) : (
                                <ul style={{ margin: '0.25rem 0' }}>
                                  {(saberesPorUnidad.get(u.id) ?? []).map((s) =>
                                    editandoSaber === s.id ? (
                                      <li key={s.id}>
                                        <form
                                          onSubmit={(e) => {
                                            e.preventDefault();
                                            setAccionError(null);
                                            setAccionOk(null);
                                            const texto = editTexto.trim();
                                            if (texto === '') {
                                              setAccionError(
                                                'El texto del saber es obligatorio.',
                                              );
                                              return;
                                            }
                                            editarSaber.mutate({
                                              saberId: s.id,
                                              texto,
                                              nodalMinimo: editNodal,
                                            });
                                          }}
                                        >
                                          <strong>{s.identificadorEstable}</strong>{' '}
                                          (identificador estable, no editable){' '}
                                          <input
                                            type="text"
                                            value={editTexto}
                                            onChange={(e) => setEditTexto(e.target.value)}
                                            size={32}
                                            maxLength={2000}
                                            required
                                          />{' '}
                                          <label>
                                            <input
                                              type="checkbox"
                                              checked={editNodal}
                                              onChange={(e) => setEditNodal(e.target.checked)}
                                            />{' '}
                                            nodal mínimo
                                          </label>{' '}
                                          <button
                                            type="submit"
                                            disabled={editarSaber.isPending}
                                          >
                                            Guardar
                                          </button>{' '}
                                          <button
                                            type="button"
                                            onClick={() => setEditandoSaber(null)}
                                          >
                                            Cancelar
                                          </button>
                                        </form>
                                      </li>
                                    ) : (
                                      <li key={s.id}>
                                        <strong>{s.identificadorEstable}</strong> — {s.texto}{' '}
                                        {s.nodalMinimo && (
                                          <em>[nodal mínimo]</em>
                                        )}{' '}
                                        <span style={{ color: '#777' }}>
                                          (rev. {String(s.revisionActual)})
                                        </span>{' '}
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setAccionError(null);
                                            setAccionOk(null);
                                            setEditandoSaber(s.id);
                                            setEditTexto(s.texto);
                                            setEditNodal(s.nodalMinimo);
                                          }}
                                        >
                                          Editar
                                        </button>{' '}
                                        <button
                                          type="button"
                                          disabled={eliminarSaber.isPending}
                                          onClick={() => {
                                            setAccionError(null);
                                            setAccionOk(null);
                                            eliminarSaber.mutate(s.id);
                                          }}
                                        >
                                          Eliminar
                                        </button>
                                      </li>
                                    ),
                                  )}
                                </ul>
                              )}
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  onCrearSaber(u.id);
                                }}
                              >
                                <input
                                  type="text"
                                  placeholder="nuevo saber…"
                                  value={saberTexto[u.id] ?? ''}
                                  onChange={(e) =>
                                    setSaberTexto((prev) => ({
                                      ...prev,
                                      [u.id]: e.target.value,
                                    }))
                                  }
                                  size={32}
                                  maxLength={2000}
                                />{' '}
                                <label>
                                  <input
                                    type="checkbox"
                                    checked={saberNodal[u.id] ?? false}
                                    onChange={(e) =>
                                      setSaberNodal((prev) => ({
                                        ...prev,
                                        [u.id]: e.target.checked,
                                      }))
                                    }
                                  />{' '}
                                  nodal mínimo
                                </label>{' '}
                                <button type="submit" disabled={crearSaber.isPending}>
                                  Agregar saber
                                </button>
                              </form>
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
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
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
}
