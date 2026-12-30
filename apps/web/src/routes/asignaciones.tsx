import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, type CSSProperties, type FormEvent } from 'react';
import { ROLES } from '@fatima/shared';
import {
  apiFetch,
  etiquetaDivision,
  leerDetalleProblema,
  type AsignacionDocenteItem,
  type AsignacionHorariaItem,
  type BloqueHorarioItem,
  type ComisionItem,
  type DivisionItem,
  type MateriaItem,
  type Pagina,
  type UsuarioItem,
} from '../lib/api';
import { useCatalogo, useSesion } from '../lib/consultas';

/**
 * S3 (preceptoria-y-edicion): «Asignaciones» de Preceptoría/Admin — crear
 * comisiones (materia + división) y asignarles docente, y administrar el
 * horario de cada comisión (bloques horarios de la división + asignación
 * horaria). La comisión ya existente se reutiliza (409 unicidad materia+
 * división): solo se asigna el docente. Los errores de la API (409 en uso,
 * 422 división distinta) se muestran verbatim.
 */
export const Route = createFileRoute('/asignaciones')({
  component: Asignaciones,
});

/** Días ISO 1 (lunes) a 7 (domingo) — CHECK de bloque_horario. */
const DIAS = [
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
] as const;

function etiquetaDia(dia: number): string {
  return DIAS[dia - 1] ?? String(dia);
}

/** '08:00:00' → '08:00' (la columna time devuelve HH:MM:SS). */
function horaCorta(hora: string): string {
  return hora.slice(0, 5);
}

function Asignaciones() {
  const me = useSesion();

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 760 }}>
      <h1>Asignaciones</h1>
      <p>
        <Link to="/">← Inicio</Link>
      </p>
      {me.isPending ? (
        <p>Cargando sesión…</p>
      ) : me.isError ? (
        <p role="alert" style={{ color: '#b00020' }}>
          No se pudo consultar la sesión: {me.error.message}
        </p>
      ) : me.data === null ? (
        <p>
          Iniciá sesión con rol Preceptoría o Administración:{' '}
          <Link to="/login">Entrar</Link>
        </p>
      ) : me.data.rol !== ROLES.PRECEPTORIA && me.data.rol !== ROLES.ADMIN ? (
        <p role="alert" style={{ color: '#b00020' }}>
          Las asignaciones las administra Preceptoría (tu rol es {me.data.rol}).
        </p>
      ) : (
        <PantallaAsignaciones />
      )}
    </div>
  );
}

function PantallaAsignaciones() {
  const queryClient = useQueryClient();

  const materias = useCatalogo<MateriaItem>('/materias');
  const divisiones = useCatalogo<DivisionItem>('/divisiones');
  const comisiones = useQuery({
    queryKey: ['comisiones', 'pagina'],
    queryFn: async (): Promise<Pagina<ComisionItem> | null> => {
      const res = await apiFetch('/comisiones?pageSize=50');
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as Pagina<ComisionItem>;
    },
    retry: false,
  });

  const docentes = useQuery({
    queryKey: ['usuarios', 'DOCENTE'],
    queryFn: async (): Promise<UsuarioItem[] | null> => {
      const res = await apiFetch('/usuarios?rol=DOCENTE&pageSize=100');
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return ((await res.json()) as Pagina<UsuarioItem>).data;
    },
    retry: false,
  });

  // Asignaciones docentes de todas las comisiones (pilot: pageSize 100) para
  // mostrar el docente de cada comisión de la tabla.
  const asignacionesDocente = useQuery({
    queryKey: ['asignaciones-docente', 'todas'],
    queryFn: async (): Promise<AsignacionDocenteItem[] | null> => {
      const res = await apiFetch('/asignaciones-docente?pageSize=100');
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return ((await res.json()) as Pagina<AsignacionDocenteItem>).data;
    },
    retry: false,
  });

  const docentePorId = new Map((docentes.data ?? []).map((d) => [d.id, d] as const));
  const docentesDeComision = (comisionId: number): string[] =>
    (asignacionesDocente.data ?? [])
      .filter((a) => a.comisionId === comisionId)
      .map((a) => {
        const docente = docentePorId.get(a.usuarioId);
        return docente === undefined
          ? `usuario ${String(a.usuarioId)}`
          : `${docente.apellido}, ${docente.nombre}`;
      });

  // ── Sección A: crear comisión + asignar docente ──
  const [formMateria, setFormMateria] = useState('');
  const [formDivision, setFormDivision] = useState('');
  const [formDocente, setFormDocente] = useState('');
  const [asignError, setAsignError] = useState<string | null>(null);
  const [asignOk, setAsignOk] = useState<string | null>(null);

  function invalidarComisiones() {
    queryClient.invalidateQueries({ queryKey: ['comisiones', 'pagina'] });
    queryClient.invalidateQueries({ queryKey: ['asignaciones-docente', 'todas'] });
  }

  const crearComisionYAsignar = useMutation({
    mutationFn: async (dto: {
      materiaId: number;
      divisionId: number;
      usuarioId: number;
    }) => {
      // 1) Crear la comisión (materia + división). Si ya existe (409
      // comision_materia_division_uq) se reutiliza y solo se asigna docente.
      let comisionId: number;
      const res = await apiFetch('/comisiones', {
        method: 'POST',
        body: JSON.stringify({ materiaId: dto.materiaId, divisionId: dto.divisionId }),
      });
      if (res.ok) {
        comisionId = ((await res.json()) as { id: number }).id;
      } else if (res.status === 409) {
        const listRes = await apiFetch('/comisiones?pageSize=100');
        if (!listRes.ok) {
          throw new Error(await leerDetalleProblema(res));
        }
        const pagina = (await listRes.json()) as Pagina<ComisionItem>;
        const existente = pagina.data.find(
          (c) => c.materiaId === dto.materiaId && c.divisionId === dto.divisionId,
        );
        if (existente === undefined) {
          throw new Error(await leerDetalleProblema(res));
        }
        comisionId = existente.id;
      } else {
        throw new Error(await leerDetalleProblema(res));
      }

      // 2) Asignar el docente (vigencia desde hoy, default de la API).
      const res2 = await apiFetch('/asignaciones-docente', {
        method: 'POST',
        body: JSON.stringify({ usuarioId: dto.usuarioId, comisionId }),
      });
      if (!res2.ok) {
        // 409 ya asignado / 400 DTO — detalle verbatim.
        throw new Error(await leerDetalleProblema(res2));
      }
      return { comisionId, reutilizada: res.status === 409 } as const;
    },
    onSuccess: ({ comisionId, reutilizada }) => {
      setAsignOk(
        reutilizada
          ? `Comisión ${String(comisionId)} ya existía: docente asignado.`
          : `Comisión ${String(comisionId)} creada y docente asignado.`,
      );
      setAsignError(null);
      setFormMateria('');
      setFormDivision('');
      setFormDocente('');
      invalidarComisiones();
    },
    onError: (err: Error) => {
      setAsignError(err.message);
      setAsignOk(null);
    },
  });

  function onCrearComision(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAsignError(null);
    setAsignOk(null);
    if (formMateria === '' || formDivision === '' || formDocente === '') {
      setAsignError('Materia, división y docente son obligatorios.');
      return;
    }
    crearComisionYAsignar.mutate({
      materiaId: Number(formMateria),
      divisionId: Number(formDivision),
      usuarioId: Number(formDocente),
    });
  }

  // ── Sección B: horarios de la comisión seleccionada ──
  const [comisionSeleccionada, setComisionSeleccionada] = useState<number | null>(null);
  const comision =
    comisiones.data?.data.find((c) => c.id === comisionSeleccionada) ?? null;

  const [horError, setHorError] = useState<string | null>(null);
  const [horOk, setHorOk] = useState<string | null>(null);

  const horario = useQuery({
    queryKey: ['comisiones', String(comisionSeleccionada ?? 0), 'asignaciones-horario'],
    enabled: comisionSeleccionada !== null,
    queryFn: async (): Promise<AsignacionHorariaItem[]> => {
      const res = await apiFetch(
        `/comisiones/${String(comisionSeleccionada)}/asignaciones-horario`,
      );
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as AsignacionHorariaItem[];
    },
    retry: false,
  });

  function invalidarHorario(comisionId: number) {
    queryClient.invalidateQueries({
      queryKey: ['comisiones', String(comisionId), 'asignaciones-horario'],
    });
  }

  const [hDia, setHDia] = useState('1');
  const [hHora, setHHora] = useState('');
  const [hDuracion, setHDuracion] = useState('');

  const crearHorario = useMutation({
    mutationFn: async (dto: {
      comisionId: number;
      divisionId: number;
      diaSemana: number;
      horaInicio: string;
      duracionMinutos: number;
    }) => {
      // 1) Crear el bloque horario de la división; si el turno ya existe
      // (409 bloque_horario_division_dia_hora_uq) se reutiliza el bloque.
      let bloqueHorarioId: number;
      const res = await apiFetch('/bloques-horario', {
        method: 'POST',
        body: JSON.stringify({
          divisionId: dto.divisionId,
          diaSemana: dto.diaSemana,
          horaInicio: dto.horaInicio,
          duracionMinutos: dto.duracionMinutos,
        }),
      });
      if (res.ok) {
        bloqueHorarioId = ((await res.json()) as BloqueHorarioItem).id;
      } else if (res.status === 409) {
        const listRes = await apiFetch(
          `/bloques-horario?divisionId=${String(dto.divisionId)}&pageSize=100`,
        );
        if (!listRes.ok) {
          throw new Error(await leerDetalleProblema(res));
        }
        const pagina = (await listRes.json()) as Pagina<BloqueHorarioItem>;
        const existente = pagina.data.find(
          (b) =>
            b.diaSemana === dto.diaSemana && horaCorta(b.horaInicio) === dto.horaInicio.slice(0, 5),
        );
        if (existente === undefined) {
          throw new Error(await leerDetalleProblema(res));
        }
        bloqueHorarioId = existente.id;
      } else {
        throw new Error(await leerDetalleProblema(res));
      }

      // 2) Asignar la comisión al bloque (vigencia desde hoy).
      const res2 = await apiFetch(
        `/comisiones/${String(dto.comisionId)}/asignaciones-horario`,
        {
          method: 'POST',
          body: JSON.stringify({ bloqueHorarioId }),
        },
      );
      if (!res2.ok) {
        // 409 ya asignada / 422 división distinta — detalle verbatim.
        throw new Error(await leerDetalleProblema(res2));
      }
      return (await res2.json()) as { id: number };
    },
    onSuccess: (a) => {
      setHorOk(`Asignación horaria ${String(a.id)} creada.`);
      setHorError(null);
      setHHora('');
      setHDuracion('');
      if (comisionSeleccionada !== null) {
        invalidarHorario(comisionSeleccionada);
      }
    },
    onError: (err: Error) => {
      setHorError(err.message);
      setHorOk(null);
    },
  });

  const eliminarHorario = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiFetch(`/asignaciones-horario/${String(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => {
      setHorOk('Asignación horaria eliminada.');
      setHorError(null);
      if (comisionSeleccionada !== null) {
        invalidarHorario(comisionSeleccionada);
      }
    },
    onError: (err: Error) => {
      setHorError(err.message);
      setHorOk(null);
    },
  });

  function onCrearHorario(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setHorError(null);
    setHorOk(null);
    if (comision === null) {
      setHorError('Elegí primero una comisión de la tabla.');
      return;
    }
    if (hHora === '' || hDuracion === '' || Number(hDuracion) <= 0) {
      setHorError('Día, hora de inicio y duración (en minutos) son obligatorios.');
      return;
    }
    crearHorario.mutate({
      comisionId: comision.id,
      divisionId: comision.divisionId,
      diaSemana: Number(hDia),
      horaInicio: hHora,
      duracionMinutos: Number(hDuracion),
    });
  }

  return (
    <div>
      {/* ── Sección A: materias y divisiones ── */}
      <section>
        <h2>Materias y divisiones</h2>
        <p style={{ color: '#555' }}>
          Crear comisión (materia + división) y asignarle el docente.
        </p>
        {materias.data === null || divisiones.data === null || docentes.data === null ? (
          <p>Cargando catálogos… (¿sesión vigente?)</p>
        ) : materias.isError || divisiones.isError || docentes.isError ? (
          <p role="alert" style={{ color: '#b00020' }}>
            {materias.error?.message ?? divisiones.error?.message ?? docentes.error?.message}
          </p>
        ) : (
          <form onSubmit={onCrearComision}>
            <label>
              Materia
              <br />
              <select value={formMateria} onChange={(e) => setFormMateria(e.target.value)}>
                <option value="">elegí…</option>
                {(materias.data ?? []).map((m) => (
                  <option key={m.id} value={String(m.id)}>
                    {m.nombre}
                  </option>
                ))}
              </select>
            </label>{' '}
            <label>
              División
              <br />
              <select value={formDivision} onChange={(e) => setFormDivision(e.target.value)}>
                <option value="">elegí…</option>
                {(divisiones.data ?? []).map((d) => (
                  <option key={d.id} value={String(d.id)}>
                    {etiquetaDivision(d)}
                  </option>
                ))}
              </select>
            </label>{' '}
            <label>
              Docente
              <br />
              <select value={formDocente} onChange={(e) => setFormDocente(e.target.value)}>
                <option value="">elegí…</option>
                {(docentes.data ?? []).map((d) => (
                  <option key={d.id} value={String(d.id)}>
                    {d.apellido}, {d.nombre} (DNI {d.dni})
                  </option>
                ))}
              </select>
            </label>
            <p>
              <button type="submit" disabled={crearComisionYAsignar.isPending}>
                {crearComisionYAsignar.isPending ? 'Asignando…' : 'Crear y asignar'}
              </button>
            </p>
          </form>
        )}
        {asignError !== null && (
          <p role="alert" style={{ color: '#b00020' }}>
            {asignError}
          </p>
        )}
        {asignOk !== null && <p style={{ color: '#0a7a0a' }}>{asignOk}</p>}

        {comisiones.isPending ? (
          <p>Cargando comisiones…</p>
        ) : comisiones.isError ? (
          <p role="alert" style={{ color: '#b00020' }}>
            {comisiones.error.message}
          </p>
        ) : comisiones.data === null ? (
          <p>
            Iniciá sesión para ver las comisiones: <Link to="/login">Entrar</Link>
          </p>
        ) : (
          <table style={{ borderCollapse: 'collapse', marginTop: '1rem' }}>
            <thead>
              <tr>
                <th style={th}>Comisión</th>
                <th style={th}>Materia</th>
                <th style={th}>Curso y división</th>
                <th style={th}>Docentes</th>
                <th style={th} />
              </tr>
            </thead>
            <tbody>
              {comisiones.data.data.map((c) => (
                <tr key={c.id}>
                  <td style={td}>{String(c.id)}</td>
                  <td style={td}>{c.materia.nombre}</td>
                  <td style={td}>
                    Curso {String(c.division.curso.numero)}.º · División {c.division.nombre} ·{' '}
                    {String(c.division.cicloLectivo.anio)}
                  </td>
                  <td style={td}>{docentesDeComision(c.id).join('; ') || '—'}</td>
                  <td style={td}>
                    <button
                      type="button"
                      onClick={() => {
                        setComisionSeleccionada(c.id);
                        setHorError(null);
                        setHorOk(null);
                      }}
                    >
                      {comisionSeleccionada === c.id ? '✓ Horarios' : 'Horarios'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* ── Sección B: horarios ── */}
      <section style={{ marginTop: '2rem' }}>
        <h2>Horarios</h2>
        {comision === null ? (
          <p style={{ color: '#555' }}>
            Elegí una comisión de la tabla para administrar su horario.
          </p>
        ) : (
          <>
            <h3 style={{ marginBottom: '0.25rem' }}>
              {comision.materia.nombre} — Curso {String(comision.division.curso.numero)}.º ·
              División {comision.division.nombre} · Ciclo{' '}
              {String(comision.division.cicloLectivo.anio)}
            </h3>
            {horario.isPending ? (
              <p>Cargando horario…</p>
            ) : horario.isError ? (
              <p role="alert" style={{ color: '#b00020' }}>
                {horario.error.message}
              </p>
            ) : (
              <table style={{ borderCollapse: 'collapse', marginTop: '0.5rem' }}>
                <thead>
                  <tr>
                    <th style={th}>Día</th>
                    <th style={th}>Hora inicio</th>
                    <th style={th}>Duración</th>
                    <th style={th}>Vigencia desde</th>
                    <th style={th} />
                  </tr>
                </thead>
                <tbody>
                  {horario.data.length === 0 ? (
                    <tr>
                      <td style={td} colSpan={5}>
                        Sin horario asignado todavía.
                      </td>
                    </tr>
                  ) : (
                    horario.data.map((a) => (
                      <tr key={a.id}>
                        <td style={td}>{etiquetaDia(a.bloque.diaSemana)}</td>
                        <td style={td}>{horaCorta(a.bloque.horaInicio)}</td>
                        <td style={td}>{String(a.bloque.duracionMinutos)} min</td>
                        <td style={td}>{a.vigenciaDesde}</td>
                        <td style={td}>
                          <button
                            type="button"
                            disabled={eliminarHorario.isPending}
                            onClick={() => {
                              setHorError(null);
                              setHorOk(null);
                              eliminarHorario.mutate(a.id);
                            }}
                          >
                            Eliminar
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            <form onSubmit={onCrearHorario} style={{ marginTop: '0.75rem' }}>
              <label>
                Día
                <br />
                <select value={hDia} onChange={(e) => setHDia(e.target.value)}>
                  {DIAS.map((nombre, i) => (
                    <option key={nombre} value={String(i + 1)}>
                      {nombre}
                    </option>
                  ))}
                </select>
              </label>{' '}
              <label>
                Hora inicio
                <br />
                <input
                  type="time"
                  value={hHora}
                  onChange={(e) => setHHora(e.target.value)}
                  required
                />
              </label>{' '}
              <label>
                Duración (minutos)
                <br />
                <input
                  type="number"
                  min={1}
                  value={hDuracion}
                  onChange={(e) => setHDuracion(e.target.value)}
                  size={5}
                  required
                />
              </label>
              <p>
                <button type="submit" disabled={crearHorario.isPending}>
                  {crearHorario.isPending ? 'Asignando…' : 'Asignar horario'}
                </button>
              </p>
            </form>
            {horError !== null && (
              <p role="alert" style={{ color: '#b00020' }}>
                {horError}
              </p>
            )}
            {horOk !== null && <p style={{ color: '#0a7a0a' }}>{horOk}</p>}
          </>
        )}
      </section>
    </div>
  );
}

const th: CSSProperties = {
  textAlign: 'left',
  border: '1px solid #ddd',
  padding: '0.25rem 0.5rem',
};
const td: CSSProperties = {
  border: '1px solid #ddd',
  padding: '0.25rem 0.5rem',
};
