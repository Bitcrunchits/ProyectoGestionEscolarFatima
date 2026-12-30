import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import {
  apiFetch,
  leerDetalleProblema,
  type DetalleClase,
  type EstadoAsistencia,
  type EstadoSeguimiento,
  type SeguimientoRegistrado,
} from '../lib/api';
import { useCatalogoSaberesComision } from '../lib/consultas';

/**
 * S6: Toma de asistencia de una clase — una fila por matrícula vigente con
 * selección de estado. Las filas ya registradas muestran su estado (los
 * ausentes de registro quedan «sin registrar» y exigen selección antes de
 * guardar). Guardar envía SOLO las filas con estado seleccionado (S4).
 */
export const Route = createFileRoute('/clases/$id')({
  component: TomaAsistencia,
});

function TomaAsistencia() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();

  const clase = useQuery({
    queryKey: ['clases', id],
    queryFn: async (): Promise<DetalleClase | null> => {
      const res = await apiFetch(`/clases/${id}`);
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        // 403 «No dictás esta comisión» / 404 — detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as DetalleClase;
    },
    retry: false,
  });

  // Catálogo real de estados (GET /estados-asistencia, ADR 0007); los
  // estados que llegan en el detalle cubren cualquier estado histórico.
  const estados = useQuery({
    queryKey: ['estados-asistencia'],
    queryFn: async (): Promise<EstadoAsistencia[]> => {
      const res = await apiFetch('/estados-asistencia');
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as EstadoAsistencia[];
    },
    staleTime: 5 * 60_000,
    retry: false,
  });

  // T2 (S5): catálogo de saberes de la comisión de la clase para el panel
  // «Registrar seguimiento» (la API lo auto-provisiona, idempotente).
  const comisionId = clase.data?.clase.comisionId ?? null;
  const catalogoSaberes = useCatalogoSaberesComision(comisionId);

  // Selección explícita por matrícula (no se preselecciona nada que mienta:
  // sin registro, la fila queda «sin registrar» hasta que el docente elija).
  const [seleccion, setSeleccion] = useState<Record<number, string>>({});
  const [guardarError, setGuardarError] = useState<string | null>(null);
  const [guardarOk, setGuardarOk] = useState<string | null>(null);

  // ── Registrar seguimiento (T2, S5): matrícula + saber + estado ──
  const [segMatricula, setSegMatricula] = useState('');
  const [segComisionSaber, setSegComisionSaber] = useState('');
  const [segEstado, setSegEstado] = useState<EstadoSeguimiento | ''>('');
  const [segError, setSegError] = useState<string | null>(null);
  const [segOk, setSegOk] = useState<string | null>(null);

  const seguimientoMutation = useMutation({
    mutationFn: async (dto: {
      matriculaId: number;
      comisionSaberId: number;
      estado: EstadoSeguimiento;
    }) => {
      const res = await apiFetch(`/comisiones/${String(comisionId)}/seguimiento`, {
        method: 'POST',
        body: JSON.stringify(dto),
      });
      if (!res.ok) {
        // 403 (no dictás) / 422 (matrícula o saber fuera de la comisión) /
        // 400 (DTO): detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as SeguimientoRegistrado;
    },
    onSuccess: (seg) => {
      setSegOk(
        `Seguimiento guardado (${seg.estado}) — evidencia del historial conservada.`,
      );
      setSegError(null);
      queryClient.invalidateQueries({
        queryKey: ['comisiones', String(comisionId), 'trayectoria'],
      });
    },
    onError: (err: Error) => {
      setSegError(err.message);
      setSegOk(null);
    },
  });

  function onRegistrarSeguimiento() {
    setSegError(null);
    setSegOk(null);
    if (segMatricula === '' || segComisionSaber === '' || segEstado === '') {
      setSegError('Elegí matrícula, saber y estado para registrar el seguimiento.');
      return;
    }
    seguimientoMutation.mutate({
      matriculaId: Number(segMatricula),
      comisionSaberId: Number(segComisionSaber),
      estado: segEstado,
    });
  }

  const filas = clase.data?.asistencia ?? [];

  // Opciones del select: catálogo real (ADR 0007) + estados presentes en
  // el detalle (cubre estados históricos si el catálogo cambiara).
  const opciones = useMemo(() => {
    type Opcion = Pick<EstadoAsistencia, 'id' | 'codigo' | 'nombre'>;
    const porId = new Map<number, Opcion>();
    for (const e of estados.data ?? []) {
      porId.set(e.id, e);
    }
    for (const fila of filas) {
      if (fila.estado !== null) {
        porId.set(fila.estado.id, fila.estado);
      }
    }
    return [...porId.values()];
  }, [estados.data, filas]);

  function valorDe(matriculaId: number, estadoId: number | null): string {
    if (seleccion[matriculaId] !== undefined) {
      return seleccion[matriculaId] as string;
    }
    return estadoId !== null ? String(estadoId) : '';
  }

  function onCambiar(matriculaId: number, valor: string) {
    setSeleccion((prev) => ({ ...prev, [matriculaId]: valor }));
    setGuardarOk(null);
  }

  const registros = filas
    .map((fila) => ({
      matriculaId: fila.matriculaId,
      estadoId: valorDe(fila.matriculaId, fila.estado?.id ?? null),
    }))
    .filter((r) => r.estadoId !== '');

  const guardarMutation = useMutation({
    mutationFn: async (regs: Array<{ matriculaId: number; estadoId: number }>) => {
      const res = await apiFetch(`/clases/${id}/asistencia`, {
        method: 'POST',
        body: JSON.stringify({ registros: regs }),
      });
      if (!res.ok) {
        // 400/422 problem+json (matrícula fuera de división, estado
        // inexistente): el detalle llega verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { creados: number; actualizados: number };
    },
    onSuccess: (r) => {
      setGuardarOk(
        `Asistencia guardada: ${String(r.creados)} nuevas, ${String(r.actualizados)} corregidas.`,
      );
      setGuardarError(null);
      // Se suelta la selección manual y se refetchea la clase: la grilla
      // vuelve a reflejar el estado real del servidor.
      setSeleccion({});
      queryClient.invalidateQueries({ queryKey: ['clases', id] });
    },
    onError: (err: Error) => {
      setGuardarError(err.message);
      setGuardarOk(null);
    },
  });

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 720 }}>
      <h1>Toma de asistencia</h1>
      <p>
        <Link to="/materias">← Mis materias</Link>
      </p>

      {clase.isPending ? (
        <p>Cargando clase…</p>
      ) : clase.isError ? (
        <p role="alert" style={{ color: '#b00020' }}>
          {clase.error.message}
        </p>
      ) : clase.data === null ? (
        <p>
          Iniciá sesión para ver la clase: <Link to="/login">Entrar</Link>
        </p>
      ) : (
        <div>
          <h2 style={{ marginBottom: '0.25rem' }}>
            Clase {String(clase.data.clase.numero)} — {clase.data.clase.fecha}{' '}
            {clase.data.clase.firma ? '✔ firmada' : '· sin firma'}
          </h2>
          <p style={{ color: '#555' }}>
            {clase.data.comision !== null
              ? `${clase.data.comision.materia.nombre} — Curso ${String(clase.data.comision.curso.numero)} · División ${clase.data.comision.division.nombre}`
              : `Comisión ${String(clase.data.clase.comisionId)}`}
            {clase.data.clase.duracionEfectiva !== null
              ? ` · ${String(clase.data.clase.duracionEfectiva)} min`
              : ''}
            {clase.data.clase.actividadRealizada !== null
              ? ` · ${clase.data.clase.actividadRealizada}`
              : ''}
          </p>
          {(clase.data.clase.bloque !== null || clase.data.clase.unidad !== null) && (
            <p style={{ color: '#333' }}>
              {clase.data.clase.bloque !== null && (
                <>
                  Bloque {clase.data.clase.bloque.codigo} — {clase.data.clase.bloque.nombre}
                </>
              )}
              {clase.data.clase.unidad !== null && (
                <>
                  {clase.data.clase.bloque !== null ? ' · ' : ''}
                  Unidad {clase.data.clase.unidad.nombre}
                </>
              )}
              {clase.data.clase.temas.length > 0 && (
                <>
                  {' · Temas: '}
                  {clase.data.clase.temas.map((t) => t.nombre).join(', ')}
                </>
              )}
            </p>
          )}
          <p>
            <Link to="/comisiones/$id" params={{ id: String(clase.data.clase.comisionId) }}>
              ← Volver al curso
            </Link>
          </p>

          <table style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', borderBottom: '1px solid #999', padding: '0.25rem' }}>
                  Alumno
                </th>
                <th style={{ textAlign: 'left', borderBottom: '1px solid #999', padding: '0.25rem' }}>
                  Estado
                </th>
              </tr>
            </thead>
            <tbody>
              {filas.map((fila) => {
                const valor = valorDe(fila.matriculaId, fila.estado?.id ?? null);
                return (
                  <tr key={fila.matriculaId}>
                    <td style={{ padding: '0.25rem' }}>
                      {fila.alumno.apellido}, {fila.alumno.nombre}
                      {fila.corregidoPorId !== null && (
                        <span style={{ color: '#777' }}> (corregida)</span>
                      )}
                    </td>
                    <td style={{ padding: '0.25rem' }}>
                      <select
                        name={`estado-${String(fila.matriculaId)}`}
                        value={valor}
                        onChange={(e) => onCambiar(fila.matriculaId, e.target.value)}
                        style={valor === '' ? { color: '#a06000' } : undefined}
                      >
                        <option value="">
                          {fila.estado === null ? 'sin registrar…' : '—'}
                        </option>
                        {opciones.map((o) => (
                          <option key={o.id} value={String(o.id)}>
                            {o.nombre}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p>
            <button
              type="button"
              disabled={guardarMutation.isPending || registros.length === 0}
              onClick={() => {
                setGuardarError(null);
                setGuardarOk(null);
                guardarMutation.mutate(
                  registros.map((r) => ({
                    matriculaId: r.matriculaId,
                    estadoId: Number(r.estadoId),
                  })),
                );
              }}
            >
              {guardarMutation.isPending ? 'Guardando…' : 'Guardar asistencia'}
            </button>{' '}
            {registros.length === 0 && (
              <span style={{ color: '#a06000' }}>
                Seleccioná al menos un estado para guardar.
              </span>
            )}
          </p>
          {guardarError !== null && (
            <p role="alert" style={{ color: '#b00020' }}>
              {guardarError}
            </p>
          )}
          {guardarOk !== null && <p style={{ color: '#0a7a0a' }}>{guardarOk}</p>}

          {/* T2 (S5): registro rápido de seguimiento de un saber para una */}
          {/* matrícula de la clase — el mismo POST que el formulario de */}
          {/* trayectorias; deja historial con evidencia fechada. */}
          <hr />
          <section>
            <h3>Registrar seguimiento</h3>
            {catalogoSaberes.isPending ? (
              <p>Cargando el catálogo de saberes de la comisión…</p>
            ) : catalogoSaberes.isError ? (
              <p role="alert" style={{ color: '#b00020' }}>
                {catalogoSaberes.error.message}
              </p>
            ) : catalogoSaberes.data === null ? (
              <p style={{ color: '#777' }}>Iniciá sesión para registrar seguimiento.</p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onRegistrarSeguimiento();
                }}
              >
                <p>
                  <label>
                    Matrícula
                    <br />
                    <select
                      value={segMatricula}
                      onChange={(e) => setSegMatricula(e.target.value)}
                    >
                      <option value="">elegí una matrícula…</option>
                      {filas.map((fila) => (
                        <option key={fila.matriculaId} value={String(fila.matriculaId)}>
                          {fila.alumno.apellido}, {fila.alumno.nombre}
                        </option>
                      ))}
                    </select>
                  </label>
                </p>
                <p>
                  <label>
                    Saber (catálogo de la comisión)
                    <br />
                    <select
                      value={segComisionSaber}
                      onChange={(e) => setSegComisionSaber(e.target.value)}
                    >
                      <option value="">elegí un saber…</option>
                      {(catalogoSaberes.data?.bloques ?? []).flatMap((b) =>
                        b.unidades.flatMap((u) =>
                          u.temas.flatMap((t) =>
                            t.saberes.map((s) => (
                              <option
                                key={String(s.comisionSaberId) + '-' + String(t.id)}
                                value={String(s.comisionSaberId)}
                              >
                                {t.nombre} — {s.texto} ({s.identificadorEstable})
                                {s.prioritario ? ' ⭐ Saber prioritario' : ''}
                              </option>
                            )),
                          ),
                        ),
                      )}
                      {(catalogoSaberes.data?.sinTema ?? []).map((s) => (
                        <option key={s.comisionSaberId} value={String(s.comisionSaberId)}>
                          sin tema — {s.texto} ({s.identificadorEstable})
                          {s.prioritario ? ' ⭐ Saber prioritario' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                </p>
                <p>
                  <label>
                    Estado
                    <br />
                    <select
                      value={segEstado}
                      onChange={(e) =>
                        setSegEstado(e.target.value as EstadoSeguimiento | '')
                      }
                    >
                      <option value="">elegí un estado…</option>
                      <option value="apropiado">Apropiado</option>
                      <option value="pendiente">Pendiente</option>
                      <option value="sin_evaluar">Sin evaluar</option>
                    </select>
                  </label>
                </p>
                {segError !== null && (
                  <p role="alert" style={{ color: '#b00020' }}>
                    {segError}
                  </p>
                )}
                {segOk !== null && <p style={{ color: '#0a7a0a' }}>{segOk}</p>}
                <button
                  type="submit"
                  disabled={seguimientoMutation.isPending}
                >
                  {seguimientoMutation.isPending ? 'Guardando…' : 'Guardar seguimiento'}
                </button>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
