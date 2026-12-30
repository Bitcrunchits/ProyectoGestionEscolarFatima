import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { ROLES } from '@fatima/shared';
import {
  apiFetch,
  leerDetalleProblema,
  etiquetaCorte,
  type CierreGrupoItem,
  type CorteItem,
  type ValorNotaItem,
} from '../lib/api';
import {
  useCatalogo,
  useCicloActivo,
  useCierresPreceptoria,
  useCortesCiclo,
  useSesion,
  useValoresNota,
} from '../lib/consultas';

/**
 * T4 (S5 de flujo-docente-r211): «Cierres de informes y cuatrimestres —
 * Preceptoría». (a) «Cortes del ciclo»: las instancias configurables (4
 * sembradas + crear la 5.ª «período complementario», tipo final — su
 * planilla especial se diseña aparte, L2); (b) el «registro de
 * Preceptoría»: los cierres confirmados por ciclo con sus filas
 * (valoración/comentario) y la corrección inline con auditoría
 * ('edicion_informe_preceptoria'). La publicación del boletín es un paso
 * posterior, fuera de esta feature.
 */
export const Route = createFileRoute('/cierres-preceptoria')({
  component: CierresPreceptoria,
});

function CierresPreceptoria() {
  const me = useSesion();

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 900 }}>
      <h1>Cierres — Preceptoría</h1>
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
          Los cierres los administra Preceptoría (tu rol es {me.data.rol}).
        </p>
      ) : (
        <PantallaCierres />
      )}
    </div>
  );
}

function PantallaCierres() {
  const cicloActivo = useCicloActivo();
  const ciclos = useCatalogo<{ id: number; anio: number; estado: string }>('/ciclos-lectivos');
  const [cicloSel, setCicloSel] = useState<number | null>(null);

  const cicloId =
    cicloSel ?? cicloActivo.data?.id ?? ciclos.data?.[0]?.id ?? null;
  const cortes = useCortesCiclo(cicloId);

  return (
    <>
      <SeccionCortesDelCiclo
        cicloId={cicloId}
        ciclos={ciclos.data ?? null}
        cicloSel={cicloSel}
        onCicloSel={setCicloSel}
        cortes={cortes}
      />
      <hr />
      <SeccionRegistroPreceptoria cicloId={cicloId} />
    </>
  );
}

/* ── Cortes del ciclo (gestión de instancias, L2) ─────────────────────── */

type CortesQuery = ReturnType<typeof useCortesCiclo>;

function SeccionCortesDelCiclo({
  cicloId,
  ciclos,
  cicloSel,
  onCicloSel,
  cortes,
}: {
  cicloId: number | null;
  ciclos: Array<{ id: number; anio: number; estado: string }> | null;
  cicloSel: number | null;
  onCicloSel: (id: number | null) => void;
  cortes: CortesQuery;
}) {
  const queryClient = useQueryClient();
  const [numero, setNumero] = useState('');
  const [tipo, setTipo] = useState<'conceptual' | 'cuatrimestral' | 'final'>('final');
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const crearMutation = useMutation({
    mutationFn: async (dto: { numero: number; tipo: 'conceptual' | 'cuatrimestral' | 'final' }) => {
      const res = await apiFetch(`/ciclos/${String(cicloId)}/cortes`, {
        method: 'POST',
        body: JSON.stringify(dto),
      });
      if (!res.ok) {
        // 400 (DTO) / 409 (duplicado) — detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as CorteItem;
    },
    onSuccess: (corte) => {
      setOk(`Corte n.º ${String(corte.numero)} (${corte.tipo}) creado.`);
      setError(null);
      setNumero('');
      queryClient.invalidateQueries({ queryKey: ['ciclos', String(cicloId), 'cortes'] });
    },
    onError: (err: Error) => {
      setError(err.message);
      setOk(null);
    },
  });

  const borrarMutation = useMutation({
    mutationFn: async (corteId: number) => {
      const res = await apiFetch(`/ciclos/${String(cicloId)}/cortes/${String(corteId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        // 409 «en uso» — detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => {
      setOk('Corte eliminado.');
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['ciclos', String(cicloId), 'cortes'] });
    },
    onError: (err: Error) => {
      setError(err.message);
      setOk(null);
    },
  });

  return (
    <section>
      <h2>Cortes del ciclo</h2>
      <p style={{ color: '#555' }}>
        Las instancias de cierre son configurables: las 4 oficiales vienen
        sembradas y podés crear más (la 5.ª «período complementario», tipo
        final). Un corte en uso (con exigidos o informes) no se puede borrar.
      </p>
      <label>
        Ciclo lectivo
        <br />
        <select
          value={cicloId !== null ? String(cicloId) : ''}
          onChange={(e) => onCicloSel(e.target.value === '' ? null : Number(e.target.value))}
        >
          {(ciclos ?? []).map((c) => (
            <option key={c.id} value={String(c.id)}>
              {String(c.anio)} {c.estado === 'abierto' ? '(activo)' : ''}
            </option>
          ))}
        </select>
      </label>

      {cicloId === null ? (
        <p style={{ color: '#777' }}>Sin ciclos lectivos cargados.</p>
      ) : cortes.isPending ? (
        <p>Cargando cortes…</p>
      ) : cortes.isError ? (
        <p role="alert" style={{ color: '#b00020' }}>
          {cortes.error.message}
        </p>
      ) : (
        <ul style={{ marginTop: '0.5rem' }}>
          {(cortes.data ?? []).map((c) => (
            <li key={c.id} style={{ marginBottom: '0.3rem' }}>
              {etiquetaCorte(c)} — <em>{c.tipo}</em>{' '}
              <button
                type="button"
                disabled={borrarMutation.isPending}
                onClick={() => {
                  setOk(null);
                  setError(null);
                  borrarMutation.mutate(c.id);
                }}
              >
                Borrar
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        style={{ marginTop: '0.75rem' }}
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          setOk(null);
          const n = Number.parseInt(numero, 10);
          if (Number.isNaN(n) || n <= 0) {
            setError('El número de corte debe ser un entero positivo.');
            return;
          }
          crearMutation.mutate({ numero: n, tipo });
        }}
      >
        <label>
          Nuevo corte — n.º{' '}
          <input
            type="number"
            min={1}
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
            size={4}
          />{' '}
          tipo{' '}
          <select value={tipo} onChange={(e) => setTipo(e.target.value as typeof tipo)}>
            <option value="final">final (período complementario)</option>
            <option value="conceptual">conceptual (informe cualitativo)</option>
            <option value="cuatrimestral">cuatrimestral (cierre con nota)</option>
          </select>{' '}
          <button type="submit" disabled={crearMutation.isPending || cicloId === null}>
            {crearMutation.isPending ? 'Creando…' : 'Crear corte'}
          </button>
        </label>
      </form>
      {error !== null && (
        <p role="alert" style={{ color: '#b00020' }}>
          {error}
        </p>
      )}
      {ok !== null && <p style={{ color: '#0a7a0a' }}>{ok}</p>}
    </section>
  );
}

/* ── Registro de Preceptoría (cierres confirmados) ────────────────────── */

function SeccionRegistroPreceptoria({ cicloId }: { cicloId: number | null }) {
  const queryClient = useQueryClient();
  const cierres = useCierresPreceptoria(cicloId);
  const valoresNota = useValoresNota();
  const [abierto, setAbierto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [edicion, setEdicion] = useState<Record<number, { valoracion?: string; comentarios?: string }>>({});

  const editarMutation = useMutation({
    mutationFn: async ({
      informeId,
      cambios,
    }: {
      informeId: number;
      cambios: { valoracion?: string; comentarios?: string };
    }) => {
      const res = await apiFetch(`/informes/${String(informeId)}`, {
        method: 'PATCH',
        body: JSON.stringify(cambios),
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => {
      setOk('Informe corregido (queda registrado en la auditoría).');
      setError(null);
      queryClient.invalidateQueries({ queryKey: ['preceptoria', 'cierres', String(cicloId)] });
    },
    onError: (err: Error) => {
      setError(err.message);
      setOk(null);
    },
  });

  if (cicloId === null) {
    return null;
  }

  return (
    <section>
      <h2>Registro de Preceptoría — cierres confirmados</h2>
      <p style={{ color: '#555' }}>
        Lo que el docente pasó con «PASAR NOTAS A INFORMES DE PRECEPTORÍA».
        Editable según permisos; cada corrección queda en la auditoría
        (quién, cuándo y el valor anterior). El boletín se publica en un paso
        posterior.
      </p>
      {cierres.isPending ? (
        <p>Cargando cierres…</p>
      ) : cierres.isError ? (
        <p role="alert" style={{ color: '#b00020' }}>
          {cierres.error.message}
        </p>
      ) : (cierres.data?.cierres.length ?? 0) === 0 ? (
        <p style={{ color: '#777' }}>
          Todavía no hay cierres confirmados en este ciclo.
        </p>
      ) : (
        (cierres.data?.cierres ?? []).map((g: CierreGrupoItem) => {
          const clave = `${String(g.comisionId)}:${String(g.corteId)}`;
          const expandido = abierto === clave;
          return (
            <div key={clave} style={{ border: '1px solid #ccc', padding: '0.5rem 1rem', margin: '0.5rem 0' }}>
              <button type="button" onClick={() => setAbierto(expandido ? null : clave)}>
                {expandido ? '▾' : '▸'} {g.comision.materia} — División{' '}
                {g.comision.division} · {etiquetaCorte(g.corte)} ·{' '}
                {String(g.total)} informe(s)
              </button>
              {expandido && (
                <table style={{ borderCollapse: 'collapse', width: '100%', marginTop: '0.5rem' }}>
                  <thead>
                    <tr>
                      <th style={th}>Alumno</th>
                      <th style={th}>Valoración</th>
                      <th style={th}>Comentario</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.filas.map((f) => {
                      const edit = edicion[f.informeId] ?? {};
                      return (
                        <tr key={f.informeId}>
                          <td style={td}>
                            {f.alumno.apellido}, {f.alumno.nombre}
                          </td>
                          <td style={td}>
                            <select
                              value={edit.valoracion ?? f.valoracion ?? ''}
                              disabled={editarMutation.isPending}
                              onChange={(e) =>
                                setEdicion((prev) => ({
                                  ...prev,
                                  [f.informeId]: { ...prev[f.informeId], valoracion: e.target.value },
                                }))
                              }
                            >
                              <option value="">—</option>
                              {opcionesNota(g.corte.tipo, valoresNota.data).map((o) => (
                                <option key={o.codigo} value={o.codigo}>
                                  {o.nombre}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td style={td}>
                            <textarea
                              rows={2}
                              style={{ width: '100%' }}
                              value={edit.comentarios ?? f.comentarios ?? ''}
                              onChange={(e) =>
                                setEdicion((prev) => ({
                                  ...prev,
                                  [f.informeId]: { ...prev[f.informeId], comentarios: e.target.value },
                                }))
                              }
                            />
                            {edicion[f.informeId] !== undefined && (
                              <button
                                type="button"
                                disabled={editarMutation.isPending}
                                onClick={() => {
                                  setOk(null);
                                  setError(null);
                                  editarMutation.mutate({
                                    informeId: f.informeId,
                                    cambios: {
                                      ...(edit.valoracion !== undefined ? { valoracion: edit.valoracion } : {}),
                                      ...(edit.comentarios !== undefined ? { comentarios: edit.comentarios } : {}),
                                    },
                                  });
                                  setEdicion((prev) => {
                                    const limpio = { ...prev };
                                    delete limpio[f.informeId];
                                    return limpio;
                                  });
                                }}
                              >
                                Guardar corrección
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          );
        })
      )}
      {error !== null && (
        <p role="alert" style={{ color: '#b00020' }}>
          {error}
        </p>
      )}
      {ok !== null && <p style={{ color: '#0a7a0a' }}>{ok}</p>}
    </section>
  );
}

/** Valoraciones de la corrección de Preceptoría según el tipo de corte. */
function opcionesNota(
  tipo: 'conceptual' | 'cuatrimestral' | 'final',
  valores: ValorNotaItem[] | null | undefined,
): Array<{ codigo: string; nombre: string }> {
  if (tipo === 'conceptual') {
    return [
      { codigo: 'B', nombre: 'B — Bien' },
      { codigo: 'MB', nombre: 'MB — Muy bien' },
      { codigo: 'O', nombre: 'O — Óptimo' },
      { codigo: 'ENC', nombre: 'ENC — En curso' },
    ];
  }
  const notas = (valores ?? [])
    .filter(
      (v) =>
        v.activo &&
        v.equivalenciaNumerica !== null &&
        v.equivalenciaNumerica >= 7 &&
        v.equivalenciaNumerica <= 10,
    )
    .map((v) => ({ codigo: v.codigo, nombre: `${v.codigo} — ${v.nombre}` }));
  const fijas: Array<{ codigo: string; nombre: string }> = [
    { codigo: 'ENC', nombre: 'ENC — En curso' },
  ];
  if (!notas.some((n) => n.codigo === 'AUS')) {
    fijas.push({ codigo: 'AUS', nombre: 'AUS — Ausente' });
  }
  return [...notas, ...fijas];
}

const th: Record<string, string | number> = {
  border: '1px solid #ccc',
  padding: '0.3rem 0.5rem',
  textAlign: 'left',
  background: '#f5f5f5',
};

const td: Record<string, string | number> = {
  border: '1px solid #ccc',
  padding: '0.3rem 0.5rem',
  verticalAlign: 'top',
};
