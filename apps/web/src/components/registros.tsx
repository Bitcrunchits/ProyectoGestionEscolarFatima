import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import {
  apiFetch,
  leerDetalleProblema,
  hoyISO,
  type CatalogoSaberesComision,
  type CeldaGuardada,
  type ColumnaItem,
  type EstadoSeguimiento,
  type ValorNota,
} from '../lib/api';
import { useCatalogoSaberesComision, useColumnasComision, useMatrizRegistros, useProgramaComision } from '../lib/consultas';

/**
 * Registros (T2, S4; DER §4): la tercera pantalla del docente — la
 * planilla de evaluación. Columnas con encabezado + fecha + bloque (CB1) y
 * tags de saberes; celdas con nota (1-10 / ENC / Ausente) y chips
 * rojo/verde por saber taggeado que el docente marca A MANO (L2: la nota
 * nunca toca los saberes). Guardado por fila: un POST por celda cambiada;
 * al guardar se invalida la trayectoria para que el formulario final
 * refleje las marcas en vivo (S5). Estilos inline, sin restyle.
 */

/** Ciclo manual del chip: · → verde → rojo → · (decisión del usuario). */
const CICLO: Record<EstadoSeguimiento, EstadoSeguimiento> = {
  sin_evaluar: 'apropiado',
  apropiado: 'pendiente',
  pendiente: 'sin_evaluar',
};

function chipSaber(estado: EstadoSeguimiento): { texto: string; estilo: Record<string, string> } {
  switch (estado) {
    case 'apropiado':
      return {
        texto: '✓',
        estilo: { background: '#0a7a0a', color: '#fff' },
      };
    case 'pendiente':
      return {
        texto: '✗',
        estilo: { background: '#b00020', color: '#fff' },
      };
    default:
      return {
        texto: '·',
        estilo: { background: '#eee', color: '#777' },
      };
  }
}

/** Saberes del catálogo aplanados para los checkboxes del formulario. */
function aplanarSaberes(catalogo: CatalogoSaberesComision) {
  return catalogo.bloques.flatMap((b) =>
    b.unidades.flatMap((u) =>
      u.saberes.map((s) => ({
        comisionSaberId: s.comisionSaberId,
        identificadorEstable: s.identificadorEstable,
        texto: s.texto,
        unidad: u.nombre,
      })),
    ),
  );
}

/** Borrador de una celda con cambios sin guardar. */
interface CeldaDraft {
  valor: string;
  /** Marcas cicladas por el docente (solo las cambiadas). */
  marks: Record<number, EstadoSeguimiento>;
}

interface FormularioColumna {
  encabezado: string;
  fecha: string;
  bloqueId: string;
  saberIds: number[];
}

const celdaKey = (matriculaId: number, columnaId: number) =>
  `${String(matriculaId)}:${String(columnaId)}`;

export function SeccionRegistros({ comisionId }: { comisionId: number }) {
  const id = String(comisionId);
  const queryClient = useQueryClient();

  const programa = useProgramaComision(comisionId);
  const saberesCatalogo = useCatalogoSaberesComision(comisionId);
  const columnas = useColumnasComision(comisionId);
  const matriz = useMatrizRegistros(comisionId);

  const sinSesion =
    columnas.data === null ||
    matriz.data === null ||
    programa.data === null ||
    saberesCatalogo.data === null;

  const bloques = programa.data?.bloques ?? [];
  const saberesPlanos = saberesCatalogo.data !== undefined && saberesCatalogo.data !== null
    ? aplanarSaberes(saberesCatalogo.data)
    : [];

  /* ── Crear columna (S1) ── */
  const [alta, setAlta] = useState<FormularioColumna>({
    encabezado: '',
    fecha: hoyISO(),
    bloqueId: '',
    saberIds: [],
  });
  const [altaError, setAltaError] = useState<string | null>(null);
  const [altaOk, setAltaOk] = useState<string | null>(null);

  const crearMutation = useMutation({
    mutationFn: async (dto: {
      encabezado: string;
      fecha: string;
      programaBloqueId: number;
      saberIds?: number[];
    }) => {
      const res = await apiFetch(`/comisiones/${id}/columnas`, {
        method: 'POST',
        body: JSON.stringify(dto),
      });
      if (!res.ok) {
        // 403 / 422 (bloque o saberes que no son de la comisión) / 400.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as ColumnaItem;
    },
    onSuccess: (columna) => {
      setAltaOk(`Columna ${columna.identificadorEstable} creada.`);
      setAltaError(null);
      setAlta({ encabezado: '', fecha: hoyISO(), bloqueId: '', saberIds: [] });
      void queryClient.invalidateQueries({ queryKey: ['comisiones', id, 'columnas'] });
      void queryClient.invalidateQueries({ queryKey: ['comisiones', id, 'registros'] });
    },
    onError: (err: Error) => {
      setAltaError(err.message);
      setAltaOk(null);
    },
  });

  function onCrearColumna(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAltaError(null);
    setAltaOk(null);
    const encabezadoTrim = alta.encabezado.trim();
    if (encabezadoTrim === '' || alta.fecha === '') {
      setAltaError('El encabezado y la fecha son obligatorios.');
      return;
    }
    if (alta.bloqueId === '') {
      // Espejo del backend CB1: sin bloque no hay columna (sin preselección).
      setAltaError('El bloque del programa es obligatorio (CB1).');
      return;
    }
    crearMutation.mutate({
      encabezado: encabezadoTrim,
      fecha: alta.fecha,
      programaBloqueId: Number(alta.bloqueId),
      ...(alta.saberIds.length > 0 ? { saberIds: alta.saberIds } : {}),
    });
  }

  /* ── Editar / borrar columna (S1) ── */
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [edicion, setEdicion] = useState<FormularioColumna | null>(null);
  const [edicionError, setEdicionError] = useState<string | null>(null);
  const [edicionOk, setEdicionOk] = useState<string | null>(null);
  const [borrarError, setBorrarError] = useState<string | null>(null);

  const actualizarMutation = useMutation({
    mutationFn: async (args: {
      columnaId: number;
      dto: {
        encabezado?: string;
        fecha?: string;
        programaBloqueId?: number;
        saberIds?: number[];
      };
    }) => {
      const res = await apiFetch(`/columnas/${String(args.columnaId)}`, {
        method: 'PATCH',
        body: JSON.stringify(args.dto),
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as ColumnaItem;
    },
    onSuccess: (columna) => {
      setEdicionOk(`Columna ${columna.identificadorEstable} actualizada.`);
      setEdicionError(null);
      setEditandoId(null);
      setEdicion(null);
      void queryClient.invalidateQueries({ queryKey: ['comisiones', id, 'columnas'] });
      void queryClient.invalidateQueries({ queryKey: ['comisiones', id, 'registros'] });
    },
    onError: (err: Error) => {
      setEdicionError(err.message);
      setEdicionOk(null);
    },
  });

  const eliminarMutation = useMutation({
    mutationFn: async (columnaId: number) => {
      const res = await apiFetch(`/columnas/${String(columnaId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        // 409 «recurso en uso» cuando ya tiene registros — verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return res.status;
    },
    onSuccess: () => {
      setBorrarError(null);
      void queryClient.invalidateQueries({ queryKey: ['comisiones', id, 'columnas'] });
      void queryClient.invalidateQueries({ queryKey: ['comisiones', id, 'registros'] });
    },
    onError: (err: Error) => {
      setBorrarError(err.message);
    },
  });

  function onAbrirEdicion(columna: ColumnaItem) {
    setBorrarError(null);
    setEdicionError(null);
    setEdicionOk(null);
    setEditandoId(columna.id);
    setEdicion({
      encabezado: columna.encabezado,
      fecha: columna.fecha,
      bloqueId: String(columna.programaBloqueId),
      saberIds: columna.saberes.map((s) => s.comisionSaberId),
    });
  }

  function onGuardarEdicion(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (edicion === null) {
      return;
    }
    setEdicionError(null);
    setEdicionOk(null);
    if (edicion.encabezado.trim() === '' || edicion.fecha === '') {
      setEdicionError('El encabezado y la fecha son obligatorios.');
      return;
    }
    if (edicion.bloqueId === '') {
      setEdicionError('El bloque del programa es obligatorio (CB1).');
      return;
    }
    actualizarMutation.mutate({
      columnaId: editandoId as number,
      dto: {
        encabezado: edicion.encabezado.trim(),
        fecha: edicion.fecha,
        programaBloqueId: Number(edicion.bloqueId),
        // saberIds presente reemplaza los tags por completo (espejo backend).
        saberIds: edicion.saberIds,
      },
    });
  }

  /* ── La matriz (S2) y su guardado por fila (S3) ── */
  const [drafts, setDrafts] = useState<Record<string, CeldaDraft>>({});
  const [guardarError, setGuardarError] = useState<string | null>(null);
  const [guardarOk, setGuardarOk] = useState<string | null>(null);

  function celdaOriginal(matriculaId: number, columna: ColumnaItem) {
    const fila = matriz.data?.filas.find((f) => f.matriculaId === matriculaId);
    const celda = fila?.celdas.find((c) => c.columnaId === columna.id);
    return celda ?? null;
  }

  function estadoActual(
    matriculaId: number,
    columna: ColumnaItem,
    comisionSaberId: number,
  ): EstadoSeguimiento {
    const draft = drafts[celdaKey(matriculaId, columna.id)];
    if (draft !== undefined && draft.marks[comisionSaberId] !== undefined) {
      return draft.marks[comisionSaberId];
    }
    const celda = celdaOriginal(matriculaId, columna);
    return (
      celda?.saberes.find((s) => s.comisionSaberId === comisionSaberId)?.estado ?? 'sin_evaluar'
    );
  }

  function valorActual(matriculaId: number, columna: ColumnaItem): string {
    const draft = drafts[celdaKey(matriculaId, columna.id)];
    if (draft !== undefined) {
      return draft.valor;
    }
    return celdaOriginal(matriculaId, columna)?.valor ?? '';
  }

  /** ¿El borrador quedó igual al estado guardado? → se descarta. */
  function normalizarDraft(
    matriculaId: number,
    columna: ColumnaItem,
    draft: CeldaDraft | undefined,
  ): Record<string, CeldaDraft> {
    const clave = celdaKey(matriculaId, columna.id);
    if (draft === undefined) {
      const { [clave]: _descartada, ...resto } = drafts;
      return resto;
    }
    const celda = celdaOriginal(matriculaId, columna);
    const valorOriginal = celda?.valor ?? '';
    const marksOriginales: Record<number, EstadoSeguimiento> = {};
    for (const s of celda?.saberes ?? []) {
      marksOriginales[s.comisionSaberId] = s.estado;
    }
    const sinCambios =
      draft.valor === valorOriginal &&
      columna.saberes.every(
        (t) => (draft.marks[t.comisionSaberId] ?? 'sin_evaluar') === (marksOriginales[t.comisionSaberId] ?? 'sin_evaluar'),
      );
    if (sinCambios) {
      const { [clave]: _descartada, ...resto } = drafts;
      return resto;
    }
    return { ...drafts, [clave]: draft };
  }

  function onCambiarValor(matriculaId: number, columna: ColumnaItem, valor: string) {
    setGuardarOk(null);
    const clave = celdaKey(matriculaId, columna.id);
    const previo = drafts[clave];
    setDrafts(
      normalizarDraft(matriculaId, columna, {
        valor,
        marks: previo?.marks ?? {},
      }),
    );
  }

  function onCiclarSaber(
    matriculaId: number,
    columna: ColumnaItem,
    comisionSaberId: number,
  ) {
    setGuardarOk(null);
    const clave = celdaKey(matriculaId, columna.id);
    const previo = drafts[clave];
    const marks = { ...(previo?.marks ?? {}) };
    marks[comisionSaberId] = CICLO[estadoActual(matriculaId, columna, comisionSaberId)];
    setDrafts(normalizarDraft(matriculaId, columna, { valor: previo?.valor ?? valorActual(matriculaId, columna), marks }));
  }

  /** Parsea el texto de la celda al valor del backend (S2/L2). */
  function parsearValor(texto: string): ValorNota | null {
    const trim = texto.trim();
    if (trim === '') {
      return null;
    }
    if (trim === 'ENC' || trim === 'Ausente') {
      return trim;
    }
    const numero = Number(trim);
    if (Number.isInteger(numero) && numero >= 1 && numero <= 10) {
      return numero;
    }
    return null;
  }

  const guardarCelda = async (
    matriculaId: number,
    columnaId: number,
    valor: ValorNota,
    saberes?: Array<{ comisionSaberId: number; estado: EstadoSeguimiento }>,
  ): Promise<CeldaGuardada> => {
    const res = await apiFetch(`/comisiones/${id}/registros`, {
      method: 'POST',
      body: JSON.stringify({
        columnaId,
        matriculaId,
        valor,
        ...(saberes !== undefined && saberes.length > 0 ? { saberes } : {}),
      }),
    });
    if (!res.ok) {
      // 403 / 422 (matrícula, columna o saberes sin tag) / 400 (valor).
      throw new Error(await leerDetalleProblema(res));
    }
    return (await res.json()) as CeldaGuardada;
  };

  async function onGuardarFila(matriculaId: number, fila: { celdas: Array<{ columnaId: number }> }) {
    setGuardarError(null);
    setGuardarOk(null);
    const pendientes = fila.celdas.filter((c) => drafts[celdaKey(matriculaId, c.columnaId)] !== undefined);
    if (pendientes.length === 0) {
      return;
    }
    try {
      for (const celda of pendientes) {
        const columna = (matriz.data?.columnas ?? []).find((c) => c.id === celda.columnaId);
        if (columna === undefined) {
          continue;
        }
        const draft = drafts[celdaKey(matriculaId, celda.columnaId)];
        if (draft === undefined) {
          continue;
        }
        const valor = parsearValor(draft.valor);
        if (valor === null) {
          throw new Error(
            `Celda de ${columna.encabezado}: la nota es obligatoria (1-10, ENC o Ausente).`,
          );
        }
        const marks = Object.entries(draft.marks).map(([comisionSaberId, estado]) => ({
          comisionSaberId: Number(comisionSaberId),
          estado,
        }));
        await guardarCelda(matriculaId, celda.columnaId, valor, marks);
      }
      // S5: la trayectoria refleja las marcas en vivo.
      void queryClient.invalidateQueries({ queryKey: ['comisiones', id, 'trayectoria'] });
      await queryClient.invalidateQueries({ queryKey: ['comisiones', id, 'registros'] });
      setDrafts((prev) => {
        const resto: Record<string, CeldaDraft> = {};
        for (const [clave, draft] of Object.entries(prev)) {
          if (!clave.startsWith(`${String(matriculaId)}:`)) {
            resto[clave] = draft;
          }
        }
        return resto;
      });
      setGuardarOk(`Fila de matrícula ${String(matriculaId)} guardada.`);
    } catch (err) {
      setGuardarError(err instanceof Error ? err.message : String(err));
    }
  }

  const columnasLista = columnas.data ?? [];
  const datos = matriz.data ?? null;

  return (
    <section>
      <h3>Registros</h3>
      <p style={{ color: '#555' }}>
        La planilla de evaluación: filas (matrículas vigentes) × columnas
        (evaluaciones). Cada columna se etiqueta al bloque del cuatrimestre y
        a los saberes que evalúa; la nota no toca los saberes — los chips
        verde/rojo se marcan a mano (verde = acreditado, rojo = adeudado) y
        alimentan el formulario de trayectorias.
      </p>

      {sinSesion ? (
        <p>
          Iniciá sesión para ver los registros: <Link to="/login">Entrar</Link>
        </p>
      ) : (
        <>
          {/* ── Alta de columna (S1, CB1) ── */}
          {programa.isPending || saberesCatalogo.isPending ? (
            <p>Cargando catálogos…</p>
          ) : programa.data?.programa === null ? (
            <p style={{ color: '#777' }}>
              Sin programa configurado para esta materia y año: no se pueden
              crear columnas de evaluación.
            </p>
          ) : (
            <form onSubmit={onCrearColumna}>
              <fieldset style={{ border: '1px solid #ccc', padding: '0.5rem 1rem' }}>
                <legend>Nueva columna de evaluación</legend>
                <p>
                  <label>
                    Encabezado *
                    <br />
                    <input
                      type="text"
                      value={alta.encabezado}
                      onChange={(e) => setAlta({ ...alta, encabezado: e.target.value })}
                      size={30}
                      maxLength={200}
                      required
                    />
                  </label>
                </p>
                <p>
                  <label>
                    Fecha *
                    <br />
                    <input
                      type="date"
                      value={alta.fecha}
                      onChange={(e) => setAlta({ ...alta, fecha: e.target.value })}
                      required
                    />
                  </label>
                </p>
                <p>
                  <label>
                    Bloque del programa * (CB1, sin preselección)
                    <br />
                    <select
                      value={alta.bloqueId}
                      onChange={(e) => setAlta({ ...alta, bloqueId: e.target.value })}
                    >
                      <option value="">elegí un bloque…</option>
                      {bloques.map((b) => (
                        <option key={b.id} value={String(b.id)}>
                          {b.codigo} — {b.nombre} (cuatrimestre {String(b.cuatrimestre)})
                        </option>
                      ))}
                    </select>
                  </label>
                </p>
                {saberesPlanos.length > 0 && (
                  <fieldset style={{ border: '1px solid #ccc', padding: '0.5rem 1rem' }}>
                    <legend>Saberes que evalúa esta columna (tags opcionales)</legend>
                    {saberesPlanos.map((s) => (
                      <label key={s.comisionSaberId} style={{ display: 'block' }}>
                        <input
                          type="checkbox"
                          checked={alta.saberIds.includes(s.comisionSaberId)}
                          onChange={(e) =>
                            setAlta({
                              ...alta,
                              saberIds: e.target.checked
                                ? [...alta.saberIds, s.comisionSaberId]
                                : alta.saberIds.filter((x) => x !== s.comisionSaberId),
                            })
                          }
                        />{' '}
                        <strong>{s.identificadorEstable}</strong> — {s.texto} ({s.unidad})
                      </label>
                    ))}
                  </fieldset>
                )}
                {altaError !== null && (
                  <p role="alert" style={{ color: '#b00020' }}>
                    {altaError}
                  </p>
                )}
                {altaOk !== null && <p style={{ color: '#0a7a0a' }}>{altaOk}</p>}
                <button type="submit" disabled={crearMutation.isPending}>
                  {crearMutation.isPending ? 'Creando…' : 'Crear columna'}
                </button>
              </fieldset>
            </form>
          )}

          {/* ── Columnas existentes: editar / borrar (S1) ── */}
          {columnas.isPending ? (
            <p>Cargando columnas…</p>
          ) : columnas.isError ? (
            <p role="alert" style={{ color: '#b00020' }}>
              {columnas.error.message}
            </p>
          ) : (
            <div style={{ marginTop: '1rem' }}>
              <h4 style={{ marginBottom: '0.25rem' }}>Columnas de evaluación</h4>
              {columnasLista.length === 0 ? (
                <p style={{ color: '#777' }}>Todavía no hay columnas creadas.</p>
              ) : (
                <ul style={{ margin: 0 }}>
                  {columnasLista.map((c) => (
                    <li key={c.id} style={{ marginBottom: '0.4rem' }}>
                      <strong>{c.identificadorEstable}</strong> — {c.encabezado} ·{' '}
                      {c.fecha}
                      {c.bloque !== null && (
                        <span
                          style={{
                            background: '#e8e8f8',
                            border: '1px solid #556',
                            padding: '0 0.35rem',
                          }}
                        >
                          {' '}
                          {c.bloque.codigo}{' '}
                        </span>
                      )}
                      {c.saberes.length > 0 &&
                        ` · saberes: ${c.saberes.map((s) => s.identificadorEstable).join(', ')}`}{' '}
                      <button type="button" onClick={() => onAbrirEdicion(c)}>
                        Editar
                      </button>{' '}
                      <button
                        type="button"
                        disabled={eliminarMutation.isPending}
                        onClick={() => eliminarMutation.mutate(c.id)}
                      >
                        Eliminar
                      </button>
                      {editandoId === c.id && edicion !== null && (
                        <form onSubmit={onGuardarEdicion}>
                          <fieldset style={{ border: '1px solid #ccc', padding: '0.5rem 1rem' }}>
                            <legend>Editar {c.identificadorEstable}</legend>
                            <p>
                              <label>
                                Encabezado *
                                <br />
                                <input
                                  type="text"
                                  value={edicion.encabezado}
                                  onChange={(e) =>
                                    setEdicion({ ...edicion, encabezado: e.target.value })
                                  }
                                  size={30}
                                  maxLength={200}
                                />
                              </label>
                            </p>
                            <p>
                              <label>
                                Fecha *
                                <br />
                                <input
                                  type="date"
                                  value={edicion.fecha}
                                  onChange={(e) =>
                                    setEdicion({ ...edicion, fecha: e.target.value })
                                  }
                                />
                              </label>
                            </p>
                            <p>
                              <label>
                                Bloque *
                                <br />
                                <select
                                  value={edicion.bloqueId}
                                  onChange={(e) =>
                                    setEdicion({ ...edicion, bloqueId: e.target.value })
                                  }
                                >
                                  <option value="">elegí un bloque…</option>
                                  {bloques.map((b) => (
                                    <option key={b.id} value={String(b.id)}>
                                      {b.codigo} — {b.nombre}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </p>
                            {saberesPlanos.length > 0 && (
                              <fieldset style={{ border: '1px solid #ccc', padding: '0.5rem 1rem' }}>
                                <legend>Saberes que evalúa</legend>
                                {saberesPlanos.map((s) => (
                                  <label key={s.comisionSaberId} style={{ display: 'block' }}>
                                    <input
                                      type="checkbox"
                                      checked={edicion.saberIds.includes(s.comisionSaberId)}
                                      onChange={(e) =>
                                        setEdicion({
                                          ...edicion,
                                          saberIds: e.target.checked
                                            ? [...edicion.saberIds, s.comisionSaberId]
                                            : edicion.saberIds.filter(
                                                (x) => x !== s.comisionSaberId,
                                              ),
                                        })
                                      }
                                    />{' '}
                                    <strong>{s.identificadorEstable}</strong> — {s.texto}
                                  </label>
                                ))}
                              </fieldset>
                            )}
                            {edicionError !== null && (
                              <p role="alert" style={{ color: '#b00020' }}>
                                {edicionError}
                              </p>
                            )}
                            {edicionOk !== null && <p style={{ color: '#0a7a0a' }}>{edicionOk}</p>}
                            <button type="submit" disabled={actualizarMutation.isPending}>
                              {actualizarMutation.isPending ? 'Guardando…' : 'Guardar cambios'}
                            </button>{' '}
                            <button
                              type="button"
                              onClick={() => {
                                setEditandoId(null);
                                setEdicion(null);
                                setEdicionError(null);
                              }}
                            >
                              Cancelar
                            </button>
                          </fieldset>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {borrarError !== null && (
                <p role="alert" style={{ color: '#b00020' }}>
                  {borrarError}
                </p>
              )}
            </div>
          )}

          {/* ── La matriz (S2/S3) ── */}
          {matriz.isPending ? (
            <p>Cargando la planilla…</p>
          ) : matriz.isError ? (
            <p role="alert" style={{ color: '#b00020' }}>
              {matriz.error.message}
            </p>
          ) : datos !== null && datos.columnas.length === 0 ? (
            <p style={{ color: '#777' }}>
              Creá una columna de evaluación para armar la planilla.
            </p>
          ) : datos !== null && (
            <div style={{ overflowX: 'auto', marginTop: '1rem' }}>
              <table style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th
                      style={{
                        border: '1px solid #999',
                        padding: '0.35rem 0.5rem',
                        textAlign: 'left',
                      }}
                    >
                      Alumno
                    </th>
                    {datos.columnas.map((c) => (
                      <th
                        key={c.id}
                        style={{
                          border: '1px solid #999',
                          padding: '0.35rem 0.5rem',
                          textAlign: 'left',
                          verticalAlign: 'top',
                        }}
                      >
                        {c.encabezado}
                        <br />
                        <span style={{ color: '#555' }}>{c.fecha}</span>
                        {c.bloque !== null && (
                          <span
                            style={{
                              background: '#e8e8f8',
                              border: '1px solid #556',
                              padding: '0 0.35rem',
                            }}
                          >
                            {' '}
                            {c.bloque.codigo}{' '}
                          </span>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {datos.filas.map((fila) => {
                    const pendientes = fila.celdas.filter(
                      (c) => drafts[celdaKey(fila.matriculaId, c.columnaId)] !== undefined,
                    ).length;
                    return (
                      <tr key={fila.matriculaId}>
                        <td style={{ border: '1px solid #999', padding: '0.35rem 0.5rem' }}>
                          {fila.alumno.apellido}, {fila.alumno.nombre}
                        </td>
                        {datos.columnas.map((columna) => {
                          return (
                            <td
                              key={columna.id}
                              style={{ border: '1px solid #999', padding: '0.35rem 0.5rem' }}
                            >
                              <input
                                type="text"
                                size={4}
                                maxLength={7}
                                value={valorActual(fila.matriculaId, columna)}
                                placeholder="1-10 / ENC"
                                onChange={(e) =>
                                  onCambiarValor(fila.matriculaId, columna, e.target.value)
                                }
                              />
                              <div>
                                {columna.saberes.map((s) => {
                                  const estado = estadoActual(
                                    fila.matriculaId,
                                    columna,
                                    s.comisionSaberId,
                                  );
                                  const chip = chipSaber(estado);
                                  return (
                                    <button
                                      key={s.comisionSaberId}
                                      type="button"
                                      title={`${s.identificadorEstable} — ${s.texto} (${estado}; clic para cambiar)`}
                                      style={{
                                        ...chip.estilo,
                                        border: 'none',
                                        borderRadius: '4px',
                                        padding: '0.05rem 0.4rem',
                                        marginRight: '0.25rem',
                                        cursor: 'pointer',
                                        fontWeight: 'bold',
                                      }}
                                      onClick={() =>
                                        onCiclarSaber(fila.matriculaId, columna, s.comisionSaberId)
                                      }
                                    >
                                      {s.identificadorEstable} {chip.texto}
                                    </button>
                                  );
                                })}
                              </div>
                            </td>
                          );
                        })}
                        <td style={{ border: '1px solid #999', padding: '0.35rem 0.5rem' }}>
                          <button
                            type="button"
                            disabled={pendientes === 0}
                            onClick={() => void onGuardarFila(fila.matriculaId, fila)}
                          >
                            {pendientes === 0
                              ? 'Guardar fila'
                              : `Guardar fila (${String(pendientes)})`}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {guardarError !== null && (
                <p role="alert" style={{ color: '#b00020' }}>
                  {guardarError}
                </p>
              )}
              {guardarOk !== null && <p style={{ color: '#0a7a0a' }}>{guardarOk}</p>}
            </div>
          )}
        </>
      )}
    </section>
  );
}
