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
} from '../lib/api';
import {
  useCatalogoSaberesComision,
  useColumnasComision,
  useMatrizRegistros,
  useProgramaComision,
  useValoresNota,
} from '../lib/consultas';

/**
 * Registros v2 (T3, S4 de flujo-docente-r211; DER §4): la planilla de
 * evaluación. Columnas con encabezado + fecha + HORA opcional + bloque
 * (CB1) + tags de saberes del catálogo (agrupados por tema, texto visible);
 * celdas con el catálogo valor_nota (NE, B, MB, OP, AUS, 7-10, AP, EXE,
 * LIB…) y chips por saber que el docente marca A MANO (L2: la nota nunca
 * toca los saberes). «Acreditar tema completo» aplica el estado a todos
 * los saberes taggeados de un tema (acreditarTema del POST); la
 * «Acreditación parcial» son los chips. El filtro «Solo saberes
 * adeudados» refetea la matriz con ?soloPendientes=true — el filtrado
 * automático por alumno de los recuperatorios («1.4»). Guardado por fila:
 * un POST por celda cambiada; al guardar se invalida la trayectoria para
 * que el formulario final refleje las marcas en vivo (S5).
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

/** '09:30:00' → '09:30' (la API devuelve time de Postgres con segundos). */
function horaCorta(hora: string | null): string {
  return hora === null ? '' : hora.slice(0, 5);
}

/**
 * Opción de saber del formulario de columna (S4): etiqueta visible
 * «tema — texto (S000x)»; los saberes sin tema van como «sin tema — …».
 */
interface OpcionSaber {
  comisionSaberId: number;
  identificadorEstable: string;
  texto: string;
  tema: string;
}

/** Saberes del catálogo aplanados para los checkboxes del formulario. */
function aplanarSaberes(catalogo: CatalogoSaberesComision): OpcionSaber[] {
  const porTema = catalogo.bloques.flatMap((b) =>
    b.unidades.flatMap((u) =>
      u.temas.flatMap((t) =>
        t.saberes.map((s) => ({
          comisionSaberId: s.comisionSaberId,
          identificadorEstable: s.identificadorEstable,
          texto: s.texto,
          tema: t.nombre,
        })),
      ),
    ),
  );
  const sinTema = catalogo.sinTema.map((s) => ({
    comisionSaberId: s.comisionSaberId,
    identificadorEstable: s.identificadorEstable,
    texto: s.texto,
    tema: 'sin tema',
  }));
  return [...porTema, ...sinTema];
}

/** Tema → comisionSaberIds del catálogo (para acreditar tema completo). */
function sabersPorTema(catalogo: CatalogoSaberesComision): Map<number, Set<number>> {
  const mapa = new Map<number, Set<number>>();
  for (const b of catalogo.bloques) {
    for (const u of b.unidades) {
      for (const t of u.temas) {
        const ids = mapa.get(t.id) ?? new Set<number>();
        for (const s of t.saberes) {
          ids.add(s.comisionSaberId);
        }
        mapa.set(t.id, ids);
      }
    }
  }
  return mapa;
}

/** Borrador de una celda con cambios sin guardar. */
interface CeldaDraft {
  valor: string;
  /** Marcas cicladas por el docente (solo las cambiadas). */
  marks: Record<number, EstadoSeguimiento>;
  /** Tema a acreditar completo (S4): un tema por celda-guardado. */
  acreditarTema: number | null;
}

interface FormularioColumna {
  encabezado: string;
  fecha: string;
  hora: string;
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
  const valoresNota = useValoresNota();
  const columnas = useColumnasComision(comisionId);

  /* S4: filtro «Solo saberes adeudados» — refetea la matriz con
     ?soloPendientes=true (recuperatorios, «1.4»). */
  const [soloPendientes, setSoloPendientes] = useState(false);
  const matriz = useMatrizRegistros(comisionId, soloPendientes);

  const sinSesion =
    columnas.data === null ||
    matriz.data === null ||
    programa.data === null ||
    saberesCatalogo.data === null;

  const bloques = programa.data?.bloques ?? [];
  const saberesPlanos =
    saberesCatalogo.data !== undefined && saberesCatalogo.data !== null
      ? aplanarSaberes(saberesCatalogo.data)
      : [];
  const sabersPorTemaCatalogo =
    saberesCatalogo.data !== undefined && saberesCatalogo.data !== null
      ? sabersPorTema(saberesCatalogo.data)
      : new Map<number, Set<number>>();
  const valoresActivos = (valoresNota.data ?? []).filter((v) => v.activo);

  /* ── Crear columna (S1 + S4: fecha + hora) ── */
  const [alta, setAlta] = useState<FormularioColumna>({
    encabezado: '',
    fecha: hoyISO(),
    hora: '',
    bloqueId: '',
    saberIds: [],
  });
  const [altaError, setAltaError] = useState<string | null>(null);
  const [altaOk, setAltaOk] = useState<string | null>(null);

  const crearMutation = useMutation({
    mutationFn: async (dto: {
      encabezado: string;
      fecha: string;
      hora?: string;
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
      setAlta({ encabezado: '', fecha: hoyISO(), hora: '', bloqueId: '', saberIds: [] });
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
      ...(alta.hora !== '' ? { hora: alta.hora } : {}),
      programaBloqueId: Number(alta.bloqueId),
      ...(alta.saberIds.length > 0 ? { saberIds: alta.saberIds } : {}),
    });
  }

  /* ── Editar / borrar columna (S1 + S4: hora editable) ── */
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
        hora?: string | null;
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
      hora: horaCorta(columna.hora),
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
        // hora: '' limpia la hora de la columna (S4: se reedita).
        hora: edicion.hora === '' ? null : edicion.hora,
        programaBloqueId: Number(edicion.bloqueId),
        // saberIds presente reemplaza los tags por completo (espejo backend).
        saberIds: edicion.saberIds,
      },
    });
  }

  /* ── La matriz (S2/S4) y su guardado por fila (S3) ── */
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
    if (draft.acreditarTema !== null) {
      // Siempre es un cambio: el POST re-acredita el tema (S4).
      return { ...drafts, [clave]: draft };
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
        (t) =>
          (draft.marks[t.comisionSaberId] ?? 'sin_evaluar') ===
          (marksOriginales[t.comisionSaberId] ?? 'sin_evaluar'),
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
        acreditarTema: previo?.acreditarTema ?? null,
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
    // Marca manual sobre un saber del tema a acreditar → la parcial gana:
    // se retira la acreditación completa (los demás marks quedan manuales).
    let acreditarTema = previo?.acreditarTema ?? null;
    if (acreditarTema !== null) {
      const sabersDelTema = sabersPorTemaCatalogo.get(acreditarTema);
      if (sabersDelTema?.has(comisionSaberId) === true) {
        acreditarTema = null;
      }
    }
    setDrafts(
      normalizarDraft(matriculaId, columna, {
        valor: previo?.valor ?? valorActual(matriculaId, columna),
        marks,
        acreditarTema,
      }),
    );
  }

  /**
   * S4 («Acreditar tema completo»): marca todos los saberes taggeados del
   * tema como apropiados en el borrador y registra el tema para el
   * acreditarTema del POST (la «Acreditación parcial» son los chips).
   */
  function onAcreditarTema(matriculaId: number, columna: ColumnaItem, temaId: number) {
    setGuardarOk(null);
    const clave = celdaKey(matriculaId, columna.id);
    const previo = drafts[clave];
    const marks = { ...(previo?.marks ?? {}) };
    const sabersDelTema = sabersPorTemaCatalogo.get(temaId) ?? new Set<number>();
    for (const tag of columna.saberes) {
      if (sabersDelTema.has(tag.comisionSaberId)) {
        marks[tag.comisionSaberId] = 'apropiado';
      }
    }
    setDrafts(
      normalizarDraft(matriculaId, columna, {
        valor: previo?.valor ?? valorActual(matriculaId, columna),
        marks,
        acreditarTema: temaId,
      }),
    );
  }

  const guardarCelda = async (
    matriculaId: number,
    columnaId: number,
    valor: string,
    saberes?: Array<{ comisionSaberId: number; estado: EstadoSeguimiento }>,
    acreditarTema?: { temaId: number; estado: 'apropiado' },
  ): Promise<CeldaGuardada> => {
    const res = await apiFetch(`/comisiones/${id}/registros`, {
      method: 'POST',
      body: JSON.stringify({
        columnaId,
        matriculaId,
        valor,
        ...(saberes !== undefined && saberes.length > 0 ? { saberes } : {}),
        ...(acreditarTema !== undefined ? { acreditarTema } : {}),
      }),
    });
    if (!res.ok) {
      // 403 / 422 (matrícula, columna, saberes sin tag o tema no derivado) /
      // 400 (valor fuera del catálogo).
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
        const valor = draft.valor.trim();
        if (valor === '') {
          throw new Error(
            `Celda de ${columna.encabezado}: elegí un valor del catálogo para guardar (o dejá la celda sin cambios).`,
          );
        }
        // Las marcas de los saberes del tema a acreditar van por
        // acreditarTema (una transición cada una, S4); el resto son las
        // marcas manuales de la acreditación parcial.
        const sabersDelTema =
          draft.acreditarTema !== null
            ? (sabersPorTemaCatalogo.get(draft.acreditarTema) ?? new Set<number>())
            : new Set<number>();
        const marks = Object.entries(draft.marks)
          .filter(([comisionSaberId]) => !sabersDelTema.has(Number(comisionSaberId)))
          .map(([comisionSaberId, estado]) => ({
            comisionSaberId: Number(comisionSaberId),
            estado,
          }));
        await guardarCelda(
          matriculaId,
          celda.columnaId,
          valor,
          marks,
          draft.acreditarTema !== null
            ? { temaId: draft.acreditarTema, estado: 'apropiado' }
            : undefined,
        );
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
        (evaluaciones, prácticos, orales o recuperatorios). Cada columna se
        etiqueta al bloque del cuatrimestre y a los saberes que evalúa; el
        valor de la celda sale del catálogo institucional y nunca toca los
        saberes — los chips verde/rojo se marcan a mano (verde = acreditado,
        rojo = adeudado) y alimentan el formulario de trayectorias.
      </p>

      {sinSesion ? (
        <p>
          Iniciá sesión para ver los registros: <Link to="/login">Entrar</Link>
        </p>
      ) : (
        <>
          {/* ── Alta de columna (S1, CB1 + S4: fecha + hora) ── */}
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
                    Fecha * (podés crear la columna solo con la fecha y
                    reeditarla después)
                    <br />
                    <input
                      type="date"
                      value={alta.fecha}
                      onChange={(e) => setAlta({ ...alta, fecha: e.target.value })}
                      required
                    />
                  </label>{' '}
                  <label>
                    Hora del examen (opcional)
                    <br />
                    <input
                      type="time"
                      value={alta.hora}
                      onChange={(e) => setAlta({ ...alta, hora: e.target.value })}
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
                    <legend>
                      Saberes que evalúa esta columna (tags opcionales, texto
                      visible por tema)
                    </legend>
                    {saberesPlanos.map((s) => (
                      <label key={`${String(s.comisionSaberId)}-${s.tema}`} style={{ display: 'block' }}>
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
                        {s.tema} — {s.texto} ({s.identificadorEstable})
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
                      {horaCorta(c.hora) !== '' && ` ${horaCorta(c.hora)} hs`}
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
                      {c.temas.length > 0 &&
                        ` · temas: ${c.temas.map((t) => t.nombre).join(', ')}`}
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
                              </label>{' '}
                              <label>
                                Hora (vacía = sin hora)
                                <br />
                                <input
                                  type="time"
                                  value={edicion.hora}
                                  onChange={(e) =>
                                    setEdicion({ ...edicion, hora: e.target.value })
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
                                  <label key={`${String(s.comisionSaberId)}-${s.tema}`} style={{ display: 'block' }}>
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
                                    {s.tema} — {s.texto} ({s.identificadorEstable})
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

          {/* ── La matriz (S2/S3/S4) ── */}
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
              {/* S4: filtro de recuperatorios — el sistema filtra por alumno
                  los saberes que ya acreditó («1.4»). */}
              <label>
                <input
                  type="checkbox"
                  checked={soloPendientes}
                  onChange={(e) => setSoloPendientes(e.target.checked)}
                />{' '}
                Solo saberes adeudados
              </label>{' '}
              <span style={{ color: '#777' }}>
                (recuperatorios: cada alumno muestra únicamente lo que aún
                debe acreditar)
              </span>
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
                        <span style={{ color: '#555' }}>
                          {c.fecha}
                          {horaCorta(c.hora) !== '' && ` ${horaCorta(c.hora)} hs`}
                        </span>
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
                        {c.temas.length > 0 && (
                          <span style={{ color: '#555' }}>
                            <br />
                            {c.temas.map((t) => t.nombre).join(' · ')}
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
                          const celda = fila.celdas.find((c) => c.columnaId === columna.id);
                          const temasTaggeados = columna.temas;
                          return (
                            <td
                              key={columna.id}
                              style={{ border: '1px solid #999', padding: '0.35rem 0.5rem' }}
                            >
                              {/* S4: el valor de la celda sale del catálogo
                                  valor_nota (código + nombre). */}
                              <select
                                value={valorActual(fila.matriculaId, columna)}
                                onChange={(e) =>
                                  onCambiarValor(fila.matriculaId, columna, e.target.value)
                                }
                              >
                                <option value="">— sin registrar</option>
                                {valoresActivos.map((v) => (
                                  <option key={v.id} value={v.codigo}>
                                    {v.codigo} — {v.nombre}
                                  </option>
                                ))}
                              </select>
                              <div>
                                {(celda?.saberes ?? []).map((s) => {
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
                              {/* S4: «Acreditar tema completo» — aplica
                                  apropiado a todos los saberes taggeados
                                  del tema; «Parcial» = los chips de arriba. */}
                              {temasTaggeados.length > 0 && (
                                <div style={{ marginTop: '0.25rem' }}>
                                  <select
                                    value=""
                                    title="Acreditar tema completo: marca todos sus saberes taggeados como apropiados"
                                    onChange={(e) => {
                                      if (e.target.value !== '') {
                                        onAcreditarTema(fila.matriculaId, columna, Number(e.target.value));
                                      }
                                    }}
                                  >
                                    <option value="">✚ Acreditar tema completo…</option>
                                    {temasTaggeados.map((t) => (
                                      <option key={t.id} value={String(t.id)}>
                                        {t.nombre} (parcial: usá los chips)
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}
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
