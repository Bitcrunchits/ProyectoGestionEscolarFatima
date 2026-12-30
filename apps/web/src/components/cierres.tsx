import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Fragment, useState } from 'react';
import { ROLES } from '@fatima/shared';
import {
  apiFetch,
  leerDetalleProblema,
  etiquetaCorte,
  type CatalogoSaberesComision,
  type CorteComisionItem,
  type FilaBorrador,
  type ValorNotaItem,
  type VersionInformeItem,
} from '../lib/api';
import {
  useBorradorCorte,
  useCatalogoSaberesComision,
  useCortesComision,
  useValoresNota,
  useVersionesInforme,
} from '../lib/consultas';

/**
 * Cierres (T4, S5 de flujo-docente-r211): la sección «Cierres» del curso
 * (docente). Por cada corte del ciclo: el editor de saberes exigidos (S3:
 * el docente elige; en los cierres con nota SOLO prioritarios — los comunes
 * quedan deshabilitados con la aclaración), «Generar borrador» para todo el
 * curso (filas por matrícula con valoración propuesta + comentario
 * autoarmado con los exigidos pendientes + «Por revisar» cuando un exigido
 * está Sin evaluar) y «Pasar a Preceptoría» (bloqueado mientras haya filas
 * Por revisar, doc §2). El docente ajusta la valoración y edita el
 * comentario antes de pasar; lo confirmado queda para el registro de
 * Preceptoría (editable por Preceptoría con auditoría, fuera de esta
 * pantalla).
 */

/** Chip de estado de un exigido (null = sin registro → Sin evaluar). */
function chipEstado(estado: string | null): { texto: string; color: string } {
  switch (estado) {
    case 'apropiado':
      return { texto: '✓ Apropiado', color: '#0a7a0a' };
    case 'pendiente':
      return { texto: '✗ Pendiente', color: '#b00020' };
    default:
      return { texto: '· Sin evaluar', color: '#777' };
  }
}

/** Saber del catálogo aplanado para los checkboxes de exigidos. */
interface OpcionSaber {
  comisionSaberId: number;
  identificadorEstable: string;
  texto: string;
  prioritario: boolean;
  tema: string;
}

function aplanarSaberes(catalogo: CatalogoSaberesComision): OpcionSaber[] {
  const vistos = new Set<number>();
  const opciones: OpcionSaber[] = [];
  for (const b of catalogo.bloques) {
    for (const u of b.unidades) {
      for (const t of u.temas) {
        for (const s of t.saberes) {
          if (!vistos.has(s.comisionSaberId)) {
            vistos.add(s.comisionSaberId);
            opciones.push({
              comisionSaberId: s.comisionSaberId,
              identificadorEstable: s.identificadorEstable,
              texto: s.texto,
              prioritario: s.prioritario,
              tema: t.nombre,
            });
          }
        }
      }
    }
  }
  for (const s of catalogo.sinTema) {
    if (!vistos.has(s.comisionSaberId)) {
      vistos.add(s.comisionSaberId);
      opciones.push({
        comisionSaberId: s.comisionSaberId,
        identificadorEstable: s.identificadorEstable,
        texto: s.texto,
        prioritario: s.prioritario,
        tema: 'sin tema',
      });
    }
  }
  return opciones;
}

/** Valoraciones ofrecidas según el tipo de corte (S5, tabla 1 del doc). */
function opcionesValoracion(
  tipo: CorteComisionItem['tipo'],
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
  // Cierre con nota: 7-10 del catálogo (o equivalentes activos) + ENC/AUS.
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

/** Origen visible de una versión (S1): la edición de Preceptoría se
 * etiqueta distinta usando el rol del autor. */
function etiquetaOrigen(v: VersionInformeItem): string {
  switch (v.origen) {
    case 'borrador':
      return 'Generado';
    case 'envio':
      return 'Enviado';
    default:
      return v.autorRol === ROLES.DOCENTE ? 'Edición' : 'Edición Preceptoría';
  }
}

/** Historial expandible de una fila del borrador (S5): lista compacta de
 * las versiones guardadas del informe (n.º, origen, fecha, autor,
 * valoración, comentario). */
function HistorialFila({ informeId }: { informeId: number }) {
  const versiones = useVersionesInforme(informeId);
  if (versiones.isPending) {
    return <p style={{ margin: '0.25rem 0', color: '#777' }}>Cargando historial…</p>;
  }
  if (versiones.isError) {
    return (
      <p role="alert" style={{ margin: '0.25rem 0', color: '#b00020' }}>
        {versiones.error.message}
      </p>
    );
  }
  const vs = versiones.data?.versiones ?? [];
  if (vs.length === 0) {
    return <p style={{ margin: '0.25rem 0', color: '#777' }}>Sin versiones guardadas.</p>;
  }
  return (
    <table style={{ borderCollapse: 'collapse', width: '100%', fontSize: '0.9em' }}>
      <thead>
        <tr>
          <th style={th}>N.º</th>
          <th style={th}>Origen</th>
          <th style={th}>Fecha</th>
          <th style={th}>Autor</th>
          <th style={th}>Valoración</th>
          <th style={th}>Comentario</th>
        </tr>
      </thead>
      <tbody>
        {vs.map((v) => (
          <tr key={v.nro}>
            <td style={td}>{String(v.nro)}</td>
            <td style={td}>{etiquetaOrigen(v)}</td>
            <td style={td}>{v.fecha.slice(0, 16).replace('T', ' ')}</td>
            <td style={td}>{v.autorNombre}</td>
            <td style={td}>{v.valoracion ?? '—'}</td>
            <td style={td}>{v.comentarios ?? '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function SeccionCierres({ comisionId }: { comisionId: number }) {
  const queryClient = useQueryClient();
  const cortes = useCortesComision(comisionId);
  const catalogo = useCatalogoSaberesComision(comisionId);
  const valoresNota = useValoresNota();

  const [corteSel, setCorteSel] = useState<number | null>(null);
  const corteElegido =
    cortes.data?.cortes.find((c) => c.id === corteSel) ??
    cortes.data?.cortes[0] ??
    null;

  const borrador = useBorradorCorte(comisionId, corteElegido?.id ?? null);

  // Selección de exigidos por corte: lo guardado en la API es el default
  // hasta que el docente toca un checkbox (después, lo local manda).
  const [seleccion, setSeleccion] = useState<Record<number, number[]>>({});
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [comentariosDraft, setComentariosDraft] = useState<Record<number, string>>({});
  const [historialAbierto, setHistorialAbierto] = useState<number | null>(null);

  const seleccionDe = (corte: CorteComisionItem): number[] =>
    seleccion[corte.id] ?? corte.exigidos.map((e) => e.comisionSaberId);

  function toggleExigido(corte: CorteComisionItem, comisionSaberId: number, marcado: boolean) {
    setError(null);
    setOk(null);
    const actual = seleccionDe(corte);
    const nueva = marcado
      ? [...actual, comisionSaberId]
      : actual.filter((id) => id !== comisionSaberId);
    setSeleccion((prev) => ({ ...prev, [corte.id]: nueva }));
  }

  const exigidosMutation = useMutation({
    mutationFn: async ({ corteId, comisionSaberIds }: { corteId: number; comisionSaberIds: number[] }) => {
      const res = await apiFetch(
        `/comisiones/${String(comisionId)}/cortes/${String(corteId)}/exigidos`,
        { method: 'POST', body: JSON.stringify({ comisionSaberIds }) },
      );
      if (!res.ok) {
        // 403 / 400 (comunes en cierre con nota) / 422 (ajenos) — verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as CorteComisionItem;
    },
    onSuccess: (corte) => {
      setOk(`Exigidos del corte guardados (${String(corte.comunes)} comunes, ${String(corte.prioritarios)} prioritarios).`);
      setError(null);
      setSeleccion((prev) => {
        const limpio = { ...prev };
        delete limpio[corte.id];
        return limpio;
      });
      queryClient.invalidateQueries({ queryKey: ['comisiones', String(comisionId), 'cortes'] });
    },
    onError: (err: Error) => {
      setError(err.message);
      setOk(null);
    },
  });

  const borradorMutation = useMutation({
    mutationFn: async (corteId: number) => {
      const res = await apiFetch(
        `/comisiones/${String(comisionId)}/cortes/${String(corteId)}/borrador`,
        { method: 'POST' },
      );
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { filas: FilaBorrador[] };
    },
    onSuccess: (data) => {
      setOk(`Borrador generado para todo el curso (${String(data.filas.length)} matrículas).`);
      setError(null);
      queryClient.invalidateQueries({
        queryKey: ['comisiones', String(comisionId), 'cortes', String(corteElegido?.id ?? 0), 'borrador'],
      });
    },
    onError: (err: Error) => {
      setError(err.message);
      setOk(null);
    },
  });

  const informeMutation = useMutation({
    mutationFn: async ({ informeId, cambios }: { informeId: number; cambios: { valoracion?: string; comentarios?: string } }) => {
      const res = await apiFetch(`/informes/${String(informeId)}`, {
        method: 'PATCH',
        body: JSON.stringify(cambios),
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => {
      setError(null);
      queryClient.invalidateQueries({
        queryKey: ['comisiones', String(comisionId), 'cortes', String(corteElegido?.id ?? 0), 'borrador'],
      });
      // La edición guardó una versión nueva: refresca el historial (S1).
      queryClient.invalidateQueries({ queryKey: ['informes'] });
    },
    onError: (err: Error) => {
      setError(err.message);
      setOk(null);
    },
  });

  const pasarMutation = useMutation({
    mutationFn: async (corteId: number) => {
      const res = await apiFetch(
        `/comisiones/${String(comisionId)}/cortes/${String(corteId)}/pasar`,
        { method: 'POST' },
      );
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { confirmados: number };
    },
    onSuccess: (data) => {
      setOk(`Corte pasado a Preceptoría: ${String(data.confirmados)} informe(s) confirmados.`);
      setError(null);
      queryClient.invalidateQueries({
        queryKey: ['comisiones', String(comisionId), 'cortes', String(corteElegido?.id ?? 0), 'borrador'],
      });
      // El envío guardó la versión 'envio' por fila: refresca historiales.
      queryClient.invalidateQueries({ queryKey: ['informes'] });
    },
    onError: (err: Error) => {
      setError(err.message);
      setOk(null);
    },
  });

  if (cortes.isPending) {
    return (
      <section>
        <h3>Cierres</h3>
        <p>Cargando cortes del ciclo…</p>
      </section>
    );
  }
  if (cortes.isError) {
    return (
      <section>
        <h3>Cierres</h3>
        <p role="alert" style={{ color: '#b00020' }}>
          {cortes.error.message}
        </p>
      </section>
    );
  }
  if (cortes.data === null) {
    return (
      <section>
        <h3>Cierres</h3>
        <p style={{ color: '#777' }}>Iniciá sesión para preparar los cierres.</p>
      </section>
    );
  }

  const listaCortes = cortes.data.cortes;
  const conNota = corteElegido !== null && corteElegido.tipo !== 'conceptual';
  const filas = borrador.data?.filas ?? [];
  const porRevisar = filas.filter((f) => f.porRevisar).length;

  return (
    <section>
      <h3>Cierres</h3>
      <p style={{ color: '#555' }}>
        Elegí el corte, configurá los saberes exigidos, generá el borrador
        para todo el curso y pasalo a Preceptoría. En los informes
        cualitativos cuentan los exigidos comunes y prioritarios; en los
        cierres con nota, solo los prioritarios.
      </p>

      {listaCortes.length === 0 ? (
        <p style={{ color: '#777' }}>
          El ciclo no tiene cortes configurados (los crea Preceptoría).
        </p>
      ) : (
        <>
          <label>
            Corte
            <br />
            <select
              value={corteElegido !== null ? String(corteElegido.id) : ''}
              onChange={(e) => {
                setCorteSel(e.target.value === '' ? null : Number(e.target.value));
                setError(null);
                setOk(null);
              }}
            >
              {listaCortes.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {etiquetaCorte(c)} — {c.tipo}
                </option>
              ))}
            </select>
          </label>

          {corteElegido !== null && (
            <div style={{ marginTop: '1rem', border: '1px solid #ccc', padding: '0.75rem 1rem' }}>
              <h4 style={{ margin: '0 0 0.5rem' }}>Saberes exigidos — {etiquetaCorte(corteElegido)}</h4>
              {conNota && (
                <p role="note" style={{ color: '#555', margin: '0.25rem 0' }}>
                  Cierre con nota: solo pueden exigirse saberes{' '}
                  <strong>prioritarios</strong> (⭐); los comunes pendientes
                  siguen visibles en el seguimiento.
                </p>
              )}
              {catalogo.isPending ? (
                <p>Cargando catálogo…</p>
              ) : catalogo.isError ? (
                <p role="alert" style={{ color: '#b00020' }}>
                  {catalogo.error.message}
                </p>
              ) : catalogo.data !== null ? (
                <fieldset style={{ border: '1px solid #ddd', padding: '0.5rem 1rem', maxHeight: 220, overflowY: 'auto' }}>
                  <legend>
                    Catálogo de la comisión ({String(aplanarSaberes(catalogo.data).length)}{' '}
                    saberes)
                  </legend>
                  {aplanarSaberes(catalogo.data).map((s) => {
                    const marcado = seleccionDe(corteElegido).includes(s.comisionSaberId);
                    const deshabilitado = conNota && !s.prioritario;
                    return (
                      <label
                        key={s.comisionSaberId}
                        style={{ display: 'block', color: deshabilitado ? '#999' : undefined }}
                        title={deshabilitado ? 'Cierre con nota: solo prioritarios exigibles' : undefined}
                      >
                        <input
                          type="checkbox"
                          checked={marcado}
                          disabled={deshabilitado}
                          onChange={(e) => toggleExigido(corteElegido, s.comisionSaberId, e.target.checked)}
                        />{' '}
                        <strong>{s.identificadorEstable}</strong> — {s.texto}{' '}
                        {s.prioritario ? <em>⭐ prioritario</em> : <span style={{ color: '#777' }}>(común)</span>}
                        <span style={{ color: '#777' }}> · {s.tema}</span>
                      </label>
                    );
                  })}
                </fieldset>
              ) : null}
              <p style={{ margin: '0.5rem 0 0.25rem' }}>
                Guardados: {String(corteElegido.exigidos.filter((e) => !e.prioritario).length)}{' '}
                comunes ·{' '}
                {String(corteElegido.exigidos.filter((e) => e.prioritario).length)}{' '}
                prioritarios
              </p>
              <p>
                <button
                  type="button"
                  disabled={exigidosMutation.isPending}
                  onClick={() => {
                    setOk(null);
                    setError(null);
                    exigidosMutation.mutate({
                      corteId: corteElegido.id,
                      comisionSaberIds: seleccionDe(corteElegido),
                    });
                  }}
                >
                  {exigidosMutation.isPending ? 'Guardando…' : 'Guardar exigidos'}
                </button>{' '}
                <button
                  type="button"
                  disabled={borradorMutation.isPending}
                  onClick={() => {
                    setOk(null);
                    setError(null);
                    borradorMutation.mutate(corteElegido.id);
                  }}
                >
                  {borradorMutation.isPending ? 'Generando…' : 'Generar borrador'}
                </button>{' '}
                <button
                  type="button"
                  disabled={pasarMutation.isPending || porRevisar > 0 || filas.length === 0}
                  title={
                    porRevisar > 0
                      ? `Hay ${String(porRevisar)} fila(s) Por revisar: resolvé los saberes sin evaluar y regenerá el borrador`
                      : undefined
                  }
                  onClick={() => {
                    setOk(null);
                    setError(null);
                    pasarMutation.mutate(corteElegido.id);
                  }}
                >
                  {pasarMutation.isPending ? 'Pasando…' : 'Pasar a Preceptoría'}
                </button>
              </p>
              {porRevisar > 0 && (
                <p role="alert" style={{ color: '#b00020', margin: '0.25rem 0' }}>
                  Hay {String(porRevisar)} fila(s) Por revisar: resolvé los
                  saberes sin evaluar (Registros o trayectoria), regenerá el
                  borrador y recién entonces pasá el corte.
                </p>
              )}
              {error !== null && (
                <p role="alert" style={{ color: '#b00020' }}>
                  {error}
                </p>
              )}
              {ok !== null && <p style={{ color: '#0a7a0a' }}>{ok}</p>}
            </div>
          )}

          {corteElegido !== null && (
            <div style={{ marginTop: '1rem' }}>
              <h4 style={{ marginBottom: '0.5rem' }}>Borrador — {etiquetaCorte(corteElegido)}</h4>
              {borrador.isPending ? (
                <p>Cargando borrador…</p>
              ) : borrador.isError ? (
                <p role="alert" style={{ color: '#b00020' }}>
                  {borrador.error.message}
                </p>
              ) : filas.length === 0 ? (
                <p style={{ color: '#777' }}>
                  Sin borrador todavía: configurá los exigidos y generá el
                  borrador para todo el curso.
                </p>
              ) : (
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead>
                    <tr>
                      <th style={th}>Alumno</th>
                      <th style={th}>Valoración</th>
                      <th style={th}>Comentario</th>
                      <th style={th}>Exigidos</th>
                      <th style={th}>Historial</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map((f) => {
                      const confirmado = f.estado === 'confirmado';
                      const historial = historialAbierto === f.informeId;
                      return (
                        <Fragment key={f.informeId}>
                        <tr>
                          <td style={td}>
                            {f.alumno.apellido}, {f.alumno.nombre}
                            {f.porRevisar && (
                              <span
                                style={{
                                  background: '#fff3cd',
                                  border: '1px solid #d4a017',
                                  padding: '0 0.4rem',
                                  marginLeft: '0.4rem',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                Por revisar
                              </span>
                            )}
                            {confirmado && (
                              <span style={{ color: '#0a7a0a', whiteSpace: 'nowrap' }}>
                                {' '}
                                ✔ en Preceptoría — lo edita Preceptoría con auditoría; el docente ya no puede modificarlo
                              </span>
                            )}
                          </td>
                          <td style={td}>
                            <select
                              value={f.valoracion ?? ''}
                              disabled={confirmado || informeMutation.isPending}
                              onChange={(e) => {
                                setOk(null);
                                informeMutation.mutate({
                                  informeId: f.informeId,
                                  cambios: { valoracion: e.target.value },
                                });
                              }}
                            >
                              <option value="">—</option>
                              {opcionesValoracion(corteElegido.tipo, valoresNota.data).map((o) => (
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
                              placeholder="Comentario del informe (el borrador arma el de los saberes pendientes)"
                              disabled={confirmado}
                              value={comentariosDraft[f.informeId] ?? f.comentarios ?? ''}
                              onChange={(e) =>
                                setComentariosDraft((prev) => ({
                                  ...prev,
                                  [f.informeId]: e.target.value,
                                }))
                              }
                            />
                            {!confirmado && comentariosDraft[f.informeId] !== undefined && (
                              <button
                                type="button"
                                disabled={informeMutation.isPending}
                                onClick={() => {
                                  setOk(null);
                                  informeMutation.mutate({
                                    informeId: f.informeId,
                                    cambios: { comentarios: comentariosDraft[f.informeId] ?? '' },
                                  });
                                  setComentariosDraft((prev) => {
                                    const limpio = { ...prev };
                                    delete limpio[f.informeId];
                                    return limpio;
                                  });
                                }}
                              >
                                Guardar comentario
                              </button>
                            )}
                          </td>
                          <td style={td}>
                            {f.exigidos.map((e) => {
                              const chip = chipEstado(e.estado);
                              return (
                                <span
                                  key={e.comisionSaberId}
                                  title={`${e.identificadorEstable} — ${e.texto}`}
                                  style={{
                                    display: 'inline-block',
                                    border: `1px solid ${chip.color}`,
                                    borderRadius: 8,
                                    padding: '0 0.4rem',
                                    margin: '0 0.25rem 0.25rem 0',
                                    color: chip.color,
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {chip.texto} {e.texto}
                                  {e.prioritario ? ' ⭐' : ''}
                                </span>
                              );
                            })}
                          </td>
                          <td style={td}>
                            <button
                              type="button"
                              onClick={() => setHistorialAbierto(historial ? null : f.informeId)}
                              title="Versiones guardadas del informe (generación, ediciones y envío)"
                            >
                              {historial ? '▾' : '▸'} Historial
                            </button>
                          </td>
                        </tr>
                        {historial && (
                          <tr>
                            <td colSpan={5} style={td}>
                              <HistorialFila informeId={f.informeId} />
                            </td>
                          </tr>
                        )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {corteElegido !== null && filas.length > 0 && filas.every((f) => f.estado === 'confirmado') && (
                <p style={{ color: '#0a7a0a' }}>
                  Corte confirmado y pasado al registro de Preceptoría
                  {filas[0]?.fechaCierre !== null && filas[0] !== undefined && filas[0].fechaCierre !== null
                    ? ` (${filas[0].fechaCierre.slice(0, 10)})`
                    : ''}
                  . Preceptoría puede corregir con auditoría.
                </p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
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
