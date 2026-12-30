import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, type CSSProperties, type FormEvent, type MouseEvent } from 'react';
import {
  apiFetch,
  leerDetalleProblema,
  hoyISO,
  type AsignacionHorariaItem,
  type ClaseItem,
  type ColumnaItem,
  type EstadoSeguimiento,
  type Pagina,
  type RegistroNomina,
} from '../lib/api';
import {
  useColumnasComision,
  useMateriasDocente,
  useProgramaComision,
  useSesion,
  useTrayectoria,
} from '../lib/consultas';
import {
  CalendarioSemanal,
  DIAS_CORTOS,
  MESES,
  capitalizar,
  celdasDelMes,
  diaISODe,
  fechaISODe,
  horaCorta,
  semanasDe,
} from '../components/calendario';
import { SeccionRegistros } from '../components/registros';
import { SeccionCierres } from '../components/cierres';

/** Tope de temas por clase — espejo del backend (curso.dto, DER §3). */
const TEMAS_MAX = 20;

/** S6 (b, §2): estilo de los botones de navegación del curso. */
const ESTILO_BOTON: CSSProperties = {
  display: 'inline-block',
  border: '1px solid #556',
  background: '#e8e8f8',
  padding: '0.35rem 0.9rem',
  borderRadius: '4px',
  textDecoration: 'none',
  color: '#112',
};

/**
 * T2 (S4): chip de estado del saber en el formulario de trayectorias.
 * Sin registro (null) se muestra como «Sin evaluar» (S3/S4).
 */
function estadoChip(estado: EstadoSeguimiento | null): { texto: string; color: string } {
  switch (estado) {
    case 'apropiado':
      return { texto: '✓ Apropiado', color: '#0a7a0a' };
    case 'pendiente':
      return { texto: '✗ Pendiente', color: '#b00020' };
    default:
      return { texto: '· Sin evaluar', color: '#777' };
  }
}

/**
 * S6: Curso de una comisión — nómina, lista de clases (libro de aula) y
 * «Abrir clase». Solo el docente asignado entra (la API responde 403
 * «No dictás esta comisión»; se muestra el detalle tal cual).
 * S5: «Abrir clase» v2 con selects dependientes Bloque → Unidad → Temas
 * (multi-etiqueta) del programa de la materia+año (ADR 0011); bloque y
 * unidad obligatorios (espejo del backend S3).
 */
export const Route = createFileRoute('/comisiones/$id')({
  component: Curso,
});

function Curso() {
  const { id } = Route.useParams();
  const comisionId = Number(id);
  const queryClient = useQueryClient();

  // Título y división de la nómina: la comisión debe estar en «Mis materias».
  const materias = useMateriasDocente();
  const comision =
    materias.data?.data.find((m) => m.id === comisionId) ?? undefined;

  const clases = useQuery({
    queryKey: ['comisiones', id, 'clases'],
    queryFn: async (): Promise<Pagina<ClaseItem> | null> => {
      const res = await apiFetch(`/comisiones/${id}/clases`);
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        // 403 «No dictás esta comisión» / 404 — problem+json, detalle tal cual.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as Pagina<ClaseItem>;
    },
    retry: false,
  });

  // Nómina de la división (S2): solo si la comisión es del docente logueado.
  const nomina = useQuery({
    queryKey: ['divisiones', comision?.division.id ?? 0, 'nomina'],
    enabled: comision !== undefined,
    queryFn: async (): Promise<Pagina<RegistroNomina>> => {
      const res = await apiFetch(
        `/divisiones/${String(comision?.division.id)}/nomina?pageSize=100`,
      );
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as Pagina<RegistroNomina>;
    },
    retry: false,
  });

  // Catálogo de programa de la comisión (S4) para los selects dependientes.
  const programa = useProgramaComision(comisionId);

  // ── Trayectoria (T2, S3/S4): el formulario de trayectorias por matrícula ──
  const [matriculaSel, setMatriculaSel] = useState('');
  const trayectoria = useTrayectoria(
    comisionId,
    matriculaSel === '' ? null : Number(matriculaSel),
  );
  const sinPrograma =
    programa.data !== null && programa.data !== undefined
      ? programa.data.programa === null
      : false;
  const bloques = programa.data?.bloques ?? [];

  // ── Abrir clase (S4/S5): POST /comisiones/:id/clases ──
  const [fecha, setFecha] = useState(hoyISO());
  const [duracion, setDuracion] = useState('');
  const [actividad, setActividad] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [firma, setFirma] = useState(false);
  const [bloqueId, setBloqueId] = useState('');
  const [unidadId, setUnidadId] = useState('');
  const [temasSel, setTemasSel] = useState<number[]>([]);
  const [abrirError, setAbrirError] = useState<string | null>(null);
  const [abrirOk, setAbrirOk] = useState<string | null>(null);

  const bloqueElegido = bloques.find((b) => String(b.id) === bloqueId);
  const unidades = bloqueElegido?.unidades ?? [];
  const unidadElegida = unidades.find((u) => String(u.id) === unidadId);
  const temas = unidadElegida?.temas ?? [];

  // ── S6 (b): docente del curso — es el propio docente logueado (useSesion);
  // /me/materias no devuelve el nombre y no hace falta backend: la comisión
  // ya está filtrada por las asignaciones del docente. ──
  const me = useSesion();

  // ── S6 (b): horario semanal de la comisión (GET /comisiones/:id/
  // asignaciones-horario — lectura habilitada para el docente de la
  // comisión; el servicio lo exige contra asignacion_docente). ──
  const horario = useQuery({
    queryKey: ['comisiones', id, 'asignaciones-horario'],
    queryFn: async (): Promise<AsignacionHorariaItem[] | null> => {
      const res = await apiFetch(`/comisiones/${id}/asignaciones-horario`);
      if (res.status === 401) {
        return null;
      }
      if (!res.ok) {
        // 403 «No dictás esta comisión» — detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as AsignacionHorariaItem[];
    },
    retry: false,
  });

  // ── S6 (c): columnas de evaluación (fecha + hora) para las etiquetas del
  // calendario mensual — misma queryKey que la sección Registros (dedup). ──
  const columnas = useColumnasComision(comisionId);

  const bloquesHorario = (horario.data ?? []).map((a) => a.bloque);
  const diasConHorario = new Set(bloquesHorario.map((b) => b.diaSemana));
  const clasesPorFecha = new Map<string, ClaseItem[]>();
  for (const c of clases.data?.data ?? []) {
    const lista = clasesPorFecha.get(c.fecha) ?? [];
    lista.push(c);
    clasesPorFecha.set(c.fecha, lista);
  }
  const columnasPorFecha = new Map<string, ColumnaItem[]>();
  for (const col of columnas.data ?? []) {
    const lista = columnasPorFecha.get(col.fecha) ?? [];
    lista.push(col);
    columnasPorFecha.set(col.fecha, lista);
  }

  // El libro abre en el mes actual (§3) y navega con solapas prev/next.
  const [mesLibro, setMesLibro] = useState(() => {
    const n = new Date();
    return { anio: n.getFullYear(), mes: n.getMonth() };
  });
  // §3, solapas finales: «Calendario / Lista» — el listado queda como vista
  // alternativa (fecha → número → demás datos).
  const [vistaLibro, setVistaLibro] = useState<'calendario' | 'lista'>('calendario');
  const [diaHint, setDiaHint] = useState<string | null>(null);
  const hoyLibroISO = fechaISODe(new Date());
  const ultimaClase = clases.data?.data[0] ?? null; // la lista viene desc por fecha

  function moverMes(delta: number) {
    setMesLibro((m) => {
      const mes = m.mes + delta;
      return mes < 0
        ? { anio: m.anio - 1, mes: 11 }
        : mes > 11
          ? { anio: m.anio + 1, mes: 0 }
          : { anio: m.anio, mes };
    });
  }

  /**
   * S6 (c, §3): clic en un día → prellena «Abrir clase» con esa fecha y
   * baja al formulario (la cascada bloque→unidad→temas se conserva tal
   * cual). Sin horario ese día: hint «Sin horario ese día», pero NO se
   * bloquea (el docente puede dictar una clase fuera de horario).
   */
  function onElegirDia(iso: string) {
    setFecha(iso);
    const fecha = new Date(`${iso}T12:00:00`); // mediodía local: sin corrimiento
    setDiaHint(
      diasConHorario.has(diaISODe(fecha))
        ? null
        : 'Sin horario ese día — igual podés abrir la clase con esa fecha.',
    );
    document.getElementById('abrir-clase')?.scrollIntoView({ block: 'start' });
  }

  // ── S6 (c, §3): clic derecho en un día → «Agendar evaluación» (popover
  // que crea la columna de Registros con los temas como encabezado). ──
  const [agendarFecha, setAgendarFecha] = useState<string | null>(null);
  const [agendarHora, setAgendarHora] = useState('');
  const [agendarTemas, setAgendarTemas] = useState('');
  const [agendarBloque, setAgendarBloque] = useState('');
  const [agendarError, setAgendarError] = useState<string | null>(null);
  const [agendarOk, setAgendarOk] = useState<ColumnaItem | null>(null);

  const agendarMutation = useMutation({
    mutationFn: async (dto: {
      encabezado: string;
      fecha: string;
      hora?: string;
      programaBloqueId: number;
    }) => {
      const res = await apiFetch(`/comisiones/${id}/columnas`, {
        method: 'POST',
        body: JSON.stringify(dto),
      });
      if (!res.ok) {
        // 403 / 422 (bloque que no es del programa de la comisión) / 400.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as ColumnaItem;
    },
    onSuccess: (columna) => {
      setAgendarOk(columna);
      setAgendarError(null);
      setAgendarTemas('');
      setAgendarHora('');
      setAgendarBloque('');
      void queryClient.invalidateQueries({ queryKey: ['comisiones', id, 'columnas'] });
      void queryClient.invalidateQueries({ queryKey: ['comisiones', id, 'registros'] });
    },
    onError: (err: Error) => {
      setAgendarError(err.message);
      setAgendarOk(null);
    },
  });

  function onAgendar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAgendarError(null);
    setAgendarOk(null);
    if (agendarFecha === null) {
      return;
    }
    const temasTexto = agendarTemas.trim();
    if (temasTexto === '') {
      setAgendarError(
        'Los temas a evaluar son obligatorios (van como encabezado de la columna).',
      );
      return;
    }
    if (agendarBloque === '') {
      // Espejo del backend CB1: sin bloque no hay columna (sin preselección).
      setAgendarError('El bloque del programa es obligatorio (CB1).');
      return;
    }
    agendarMutation.mutate({
      encabezado: temasTexto,
      fecha: agendarFecha,
      ...(agendarHora !== '' ? { hora: agendarHora } : {}),
      programaBloqueId: Number(agendarBloque),
    });
  }

  function onMenuDia(e: MouseEvent<HTMLTableCellElement>, iso: string) {
    // §3: clic derecho en el día agenda una evaluación con esa fecha.
    e.preventDefault();
    setAgendarFecha(iso);
    setAgendarError(null);
    setAgendarOk(null);
  }

  // ── S6 (b, §2): búsqueda de la nómina (listado de alumnos del curso). ──
  const [busquedaNomina, setBusquedaNomina] = useState('');
  const nominaFiltrada = (nomina.data?.data ?? []).filter((r) =>
    `${r.alumno.apellido}, ${r.alumno.nombre}`
      .toLowerCase()
      .includes(busquedaNomina.trim().toLowerCase()),
  );

  function onCambiarBloque(valor: string) {
    setBloqueId(valor);
    setUnidadId(''); // la unidad depende del bloque (selects dependientes)
    setTemasSel([]);
  }

  function onCambiarUnidad(valor: string) {
    setUnidadId(valor);
    setTemasSel([]); // los temas dependen de la unidad
  }

  function onTemaToggle(id: number, marcado: boolean) {
    setAbrirOk(null);
    if (marcado && !temasSel.includes(id) && temasSel.length >= TEMAS_MAX) {
      setAbrirError(`Máximo ${String(TEMAS_MAX)} temas por clase.`);
      return;
    }
    setAbrirError(null);
    setTemasSel((prev) =>
      marcado ? [...prev, id] : prev.filter((t) => t !== id),
    );
  }

  const abrirMutation = useMutation({
    mutationFn: async (dto: {
      programaBloqueId: number;
      unidadId: number;
      temaIds?: number[];
      fecha: string;
      duracionEfectiva?: number;
      actividadRealizada?: string;
      observaciones?: string;
      firma?: boolean;
    }) => {
      const res = await apiFetch(`/comisiones/${id}/clases`, {
        method: 'POST',
        body: JSON.stringify(dto),
      });
      if (!res.ok) {
        // 403 (no dictás) / 409 (numeración) / 400 (DTO) / 422 (bloque o
        // temas que no son del programa de la comisión): detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as ClaseItem;
    },
    onSuccess: (clase) => {
      setAbrirOk(`Clase ${String(clase.numero)} creada.`);
      setAbrirError(null);
      setActividad('');
      setObservaciones('');
      setDuracion('');
      setFirma(false);
      queryClient.invalidateQueries({ queryKey: ['comisiones', id, 'clases'] });
    },
    onError: (err: Error) => {
      setAbrirError(err.message);
      setAbrirOk(null);
    },
  });

  function onAbrirClase(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAbrirError(null);
    setAbrirOk(null);
    const actividadTrim = actividad.trim();
    // Espejo del límite del backend (DER §3): sin fecha ni actividad no hay
    // clase — el form no la envía y explica por qué.
    if (fecha === '' || actividadTrim === '') {
      setAbrirError('La fecha y la actividad realizada son obligatorias (DER §3).');
      return;
    }
    // Espejo del backend S3: bloque habilitado y unidad son obligatorios.
    if (bloqueId === '' || unidadId === '') {
      setAbrirError('El bloque y la unidad son obligatorios (DER §3).');
      return;
    }
    const duracionTrim = duracion.trim();
    abrirMutation.mutate({
      programaBloqueId: Number(bloqueId),
      unidadId: Number(unidadId),
      ...(temasSel.length > 0 ? { temaIds: temasSel } : {}),
      fecha,
      actividadRealizada: actividadTrim,
      ...(duracionTrim !== '' ? { duracionEfectiva: Number(duracionTrim) } : {}),
      ...(observaciones.trim() !== '' ? { observaciones: observaciones.trim() } : {}),
      ...(firma ? { firma: true } : {}),
    });
  }

  const titulo =
    comision !== undefined
      ? `${comision.materia.nombre} — Curso ${String(comision.curso.numero)} · División ${comision.division.nombre}`
      : `Comisión ${id}`;

  const formularioBloqueado = sinPrograma;

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 720 }}>
      <h1>Curso</h1>
      <p>
        <Link to="/materias">← Mis materias</Link>
      </p>

      {/* S6 (b, §2): datos completos del curso — ciclo lectivo, materia,
          curso, división y nombre del docente (el propio logueado). */}
      <section aria-label="Datos del curso">
        <h2 style={{ marginBottom: '0.25rem' }}>{titulo}</h2>
        <p style={{ color: '#555', margin: 0 }}>
          {comision !== undefined
            ? `Área ${comision.area.nombre} · Ciclo lectivo ${String(comision.cicloLectivo.anio)}`
            : 'Cargando datos de la comisión…'}
        </p>
        <p style={{ margin: '0.25rem 0 0' }}>
          Docente:{' '}
          {me.isPending ? '…' : me.data != null ? `${me.data.nombre} ${me.data.apellido}` : 'iniciá sesión'}
        </p>
      </section>

      {/* S6 (b, §2): calendario semanal compacto — aside pequeño con los
          días/horarios de la división, el día actual resaltado y la línea
          «Próxima clase: …» (cálculo de cliente, components/calendario). */}
      <aside
        aria-label="Horario semanal de la comisión"
        style={{ border: '1px solid #999', padding: '0.75rem 1rem', marginTop: '1rem' }}
      >
        <h3 style={{ marginTop: 0, marginBottom: '0.5rem' }}>Horario semanal</h3>
        {horario.isPending ? (
          <p>Cargando horario…</p>
        ) : horario.isError ? (
          <p role="alert" style={{ color: '#b00020' }}>
            {horario.error.message}
          </p>
        ) : horario.data === null ? (
          <p>Iniciá sesión para ver el horario.</p>
        ) : (
          <CalendarioSemanal bloques={horario.data.map((a) => a.bloque)} />
        )}
      </aside>

      {/* S6 (b, §2): Libro de clase / Asistencia / Registros / Cierres como
          BOTONES. Enfoque: anclas (#id) a las secciones que siguen en la
          misma página — quedan montadas y no se pierde estado (p. ej. los
          borradores de Registros). Asistencia entra al detalle de la última
          clase (la toma de lista vive ahí); sin clases, ancla al libro. */}
      <nav
        aria-label="Secciones del curso"
        style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}
      >
        <a href="#libro-de-clase" style={ESTILO_BOTON}>
          Libro de clase
        </a>
        {ultimaClase !== null ? (
          <Link
            to="/clases/$id"
            params={{ id: String(ultimaClase.id) }}
            style={ESTILO_BOTON}
            title="Toma de lista de la última clase"
          >
            Asistencia (Clase {String(ultimaClase.numero)})
          </Link>
        ) : (
          <a
            href="#libro-de-clase"
            style={ESTILO_BOTON}
            title="Todavía no hay clases: abrí una para tomar asistencia"
          >
            Asistencia
          </a>
        )}
        <a href="#registros" style={ESTILO_BOTON}>
          Registros
        </a>
        <a href="#cierres" style={ESTILO_BOTON}>
          Cierres
        </a>
      </nav>

      {clases.isPending ? (
        <p>Cargando clases…</p>
      ) : clases.isError ? (
        <p role="alert" style={{ color: '#b00020' }}>
          {clases.error.message}
        </p>
      ) : clases.data === null ? (
        <p>
          Iniciá sesión para ver el curso: <Link to="/login">Entrar</Link>
        </p>
      ) : (
        <section id="libro-de-clase">
          <h3>
            Libro de clase{' '}
            {clases.data.data.length > 0 ? `(${String(clases.data.meta.total)})` : ''}
          </h3>
          {/* §3, solapas finales: Calendario (default) / Lista */}
          <p style={{ margin: '0 0 0.5rem' }}>
            <button
              type="button"
              aria-pressed={vistaLibro === 'calendario'}
              onClick={() => setVistaLibro('calendario')}
            >
              Calendario
            </button>{' '}
            <button
              type="button"
              aria-pressed={vistaLibro === 'lista'}
              onClick={() => setVistaLibro('lista')}
            >
              Lista
            </button>
          </p>
          {vistaLibro === 'calendario' ? (
            <div>
              {/* Solapas de mes (§3): el libro abre en el mes actual */}
              <p style={{ margin: '0 0 0.5rem' }}>
                <button type="button" onClick={() => moverMes(-1)}>
                  ‹ Mes anterior
                </button>{' '}
                <strong>
                  {capitalizar(MESES[mesLibro.mes] ?? '')} {String(mesLibro.anio)}
                </strong>{' '}
                <button type="button" onClick={() => moverMes(1)}>
                  Mes siguiente ›
                </button>
              </p>
              {/* Cuadritos por día, semanas desde lunes (§3) */}
              <table style={{ borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    {DIAS_CORTOS.map((d) => (
                      <th
                        key={d}
                        style={{
                          border: '1px solid #999',
                          padding: '0.25rem 0.4rem',
                          background: '#eee',
                        }}
                      >
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {semanasDe(celdasDelMes(mesLibro.anio, mesLibro.mes)).map((fila, i) => (
                      <tr key={i}>
                        {fila.map((fecha, j) => {
                          if (fecha === null) {
                            return (
                              <td
                                key={j}
                                style={{ border: '1px solid #ccc', background: '#fafafa' }}
                              />
                            );
                          }
                          const iso = fechaISODe(fecha);
                          const conHorario = diasConHorario.has(diaISODe(fecha));
                          return (
                            <td
                              key={j}
                              style={{
                                border: '1px solid #999',
                                padding: '0.25rem 0.4rem',
                                verticalAlign: 'top',
                                minWidth: '5rem',
                                cursor: 'pointer',
                                // §3: resaltado verde claro los días con horario
                                ...(conHorario ? { background: '#d9f2d9' } : {}),
                                ...(iso === hoyLibroISO ? { outline: '2px solid #0a7a0a' } : {}),
                              }}
                              onClick={() => onElegirDia(iso)}
                              onContextMenu={(e) => onMenuDia(e, iso)}
                            >
                              <strong>{String(fecha.getDate())}</strong>
                              {/* Clases existentes ese día: marca ✔ → detalle */}
                              {(clasesPorFecha.get(iso) ?? []).map((c) => (
                                <div key={`clase-${String(c.id)}`} style={{ fontSize: '0.75rem' }}>
                                  <Link
                                    to="/clases/$id"
                                    params={{ id: String(c.id) }}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    ✔ Clase {String(c.numero)}
                                  </Link>
                                </div>
                              ))}
                              {/* Evaluaciones agendadas ese día (columnas): tag */}
                              {(columnasPorFecha.get(iso) ?? []).map((col) => (
                                <div
                                  key={`col-${String(col.id)}`}
                                  style={{
                                    fontSize: '0.75rem',
                                    background: '#e8e8f8',
                                    border: '1px solid #556',
                                    marginTop: '0.15rem',
                                  }}
                                  title={`Evaluación ${col.identificadorEstable}${
                                    col.hora !== null ? ` — ${horaCorta(col.hora)} hs` : ''
                                  }`}
                                >
                                  🏷 {col.encabezado}
                                </div>
                              ))}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                </tbody>
              </table>
              <p style={{ color: '#555', fontSize: '0.8rem', margin: '0.25rem 0 0' }}>
                Verde claro: días con horario de la comisión. Clic en el día: abre «Abrir
                clase» con esa fecha. Clic derecho: agenda una evaluación (crea la columna
                en Registros).
              </p>
              {diaHint !== null && (
                <p role="note" style={{ color: '#b8860b', margin: '0.25rem 0 0' }}>
                  {diaHint}
                </p>
              )}
              {/* S6 (c, §3): popover «Agendar evaluación» — clic derecho en un
                  día. Interpretación mínima: los temas a evaluar van como
                  ENCABEZADO de la columna (+ fecha + hora + bloque, CB1);
                  saberIds queda vacío (se etiquetan después en Registros).
                  Tras crear, «Abrir en Registros» ancla a la sección. */}
              {agendarFecha !== null && (
                <form
                  onSubmit={onAgendar}
                  aria-label="Agendar evaluación"
                  style={{
                    border: '1px solid #556',
                    background: '#e8e8f8',
                    padding: '0.5rem 1rem',
                    marginTop: '0.75rem',
                    maxWidth: 460,
                  }}
                >
                  <strong>Agendar evaluación — {agendarFecha}</strong>
                  <p style={{ color: '#555', margin: '0.25rem 0' }}>
                    Crea una columna de evaluación en Registros con los temas
                    como encabezado.
                  </p>
                  <p>
                    <label>
                      Fecha (el día clickeado)
                      <br />
                      <input type="date" value={agendarFecha} readOnly />
                    </label>
                  </p>
                  <p>
                    <label>
                      Temas a evaluar (encabezado de la columna) *
                      <br />
                      <input
                        type="text"
                        value={agendarTemas}
                        onChange={(e) => setAgendarTemas(e.target.value)}
                        size={32}
                        maxLength={200}
                        required
                      />
                    </label>
                  </p>
                  <p>
                    <label>
                      Hora (opcional)
                      <br />
                      <input
                        type="time"
                        value={agendarHora}
                        onChange={(e) => setAgendarHora(e.target.value)}
                      />
                    </label>
                  </p>
                  <p>
                    <label>
                      Bloque del programa * (CB1, sin preselección)
                      <br />
                      <select
                        value={agendarBloque}
                        onChange={(e) => setAgendarBloque(e.target.value)}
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
                  {agendarError !== null && (
                    <p role="alert" style={{ color: '#b00020' }}>
                      {agendarError}
                    </p>
                  )}
                  {agendarOk !== null && (
                    <p style={{ color: '#0a7a0a' }}>
                      Columna {agendarOk.identificadorEstable} creada.{' '}
                      <a href="#registros">Abrir en Registros</a>
                    </p>
                  )}
                  <button type="submit" disabled={agendarMutation.isPending}>
                    {agendarMutation.isPending ? 'Agendando…' : 'Agendar evaluación'}
                  </button>{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAgendarFecha(null);
                      setAgendarError(null);
                      setAgendarOk(null);
                    }}
                  >
                    Cerrar
                  </button>
                </form>
              )}
            </div>
          ) : clases.data.data.length === 0 ? (
            <p>Todavía no hay clases registradas.</p>
          ) : (
            <ul>
              {clases.data.data.map((c) => (
                <li key={c.id} style={{ marginBottom: '0.4rem' }}>
                  <Link to="/clases/$id" params={{ id: String(c.id) }}>
                    Clase {String(c.numero)}
                  </Link>{' '}
                  — {c.fecha} {c.firma ? '✔ firmada' : '· sin firma'}
                  {c.bloque !== null && (
                    <span>
                      {' '}
                      · Bloque {c.bloque.codigo}
                      {c.unidad !== null ? ` · Unidad ${c.unidad.nombre}` : ''}
                      {c.temas.length > 0
                        ? ` · Temas: ${c.temas.map((t) => t.nombre).join(', ')}`
                        : ''}
                    </span>
                  )}
                  {c.actividadRealizada !== null ? ` · ${c.actividadRealizada}` : ''}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <hr />
      <section id="nomina">
        <h3>Nómina</h3>
        {comision === undefined ? (
          <p style={{ color: '#777' }}>
            Nómina disponible para las comisiones de tus asignaciones.
          </p>
        ) : nomina.isPending ? (
          <p>Cargando nómina…</p>
        ) : nomina.isError ? (
          <p role="alert" style={{ color: '#b00020' }}>
            {nomina.error.message}
          </p>
        ) : (
          <>
            {/* S6 (b, §2): búsqueda de la nómina por apellido/nombre */}
            <label>
              Buscar alumno
              <br />
              <input
                type="search"
                value={busquedaNomina}
                onChange={(e) => setBusquedaNomina(e.target.value)}
                placeholder="apellido o nombre…"
              />
            </label>
            {busquedaNomina.trim() !== '' && (
              <p style={{ color: '#555', margin: '0.25rem 0' }}>
                {String(nominaFiltrada.length)} de {String(nomina.data.data.length)} alumnos
              </p>
            )}
            <ul>
              {nominaFiltrada.map((r) => (
                <li key={r.id}>
                  {r.alumno.apellido}, {r.alumno.nombre}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <hr />
      <section>
        <h3>Trayectoria</h3>
        <p style={{ color: '#555' }}>
          Formulario de trayectorias: siempre acumulado — todos los saberes del
          catálogo de la comisión con su estado vigente, agrupados por bloque →
          unidad → tema. Adeudados = pendientes + sin evaluar (S4).
        </p>
        {comision === undefined ? (
          <p style={{ color: '#777' }}>
            Trayectoria disponible para las comisiones de tus asignaciones.
          </p>
        ) : nomina.isPending ? (
          <p>Cargando nómina…</p>
        ) : nomina.isError ? (
          <p role="alert" style={{ color: '#b00020' }}>
            {nomina.error.message}
          </p>
        ) : (
          <>
            <label>
              Matrícula
              <br />
              <select
                value={matriculaSel}
                onChange={(e) => setMatriculaSel(e.target.value)}
              >
                <option value="">elegí una matrícula…</option>
                {nomina.data.data.map((r) => (
                  <option key={r.id} value={String(r.id)}>
                    {r.alumno.apellido}, {r.alumno.nombre}
                  </option>
                ))}
              </select>
            </label>
            {matriculaSel !== '' &&
              (trayectoria.isPending ? (
                <p>Cargando trayectoria…</p>
              ) : trayectoria.isError ? (
                <p role="alert" style={{ color: '#b00020' }}>
                  {trayectoria.error.message}
                </p>
              ) : trayectoria.data !== null && (
                <div>
                  <p>
                    <strong>Resumen:</strong> {String(trayectoria.data.resumen.apropiados)}{' '}
                    apropiados · {String(trayectoria.data.resumen.adeudados)} adeudados
                    (pendientes + sin evaluar) ·{' '}
                    {String(trayectoria.data.resumen.prioritariosAdeudados)} prioritarios
                    adeudados
                  </p>
                  {trayectoria.data.bloques.length === 0 ? (
                    <p style={{ color: '#777' }}>
                      El catálogo de saberes de la comisión está vacío.
                    </p>
                  ) : (
                    <>
                    {trayectoria.data.bloques.map((b) => (
                      <div key={b.id} style={{ marginTop: '1rem' }}>
                        <h4 style={{ marginBottom: '0.25rem' }}>
                          {b.codigo} — {b.nombre} (
                          {b.cuatrimestre === 1
                            ? '1.er cuatrimestre'
                            : '2.º cuatrimestre'}
                          )
                        </h4>
                        {b.unidades.map((u) => (
                          <div key={u.id} style={{ marginBottom: '0.5rem' }}>
                            <strong>
                              {u.letraJerarquia !== null && u.letraJerarquia !== ''
                                ? `${u.letraJerarquia} — `
                                : ''}
                              {u.nombre}
                            </strong>
                            {u.temas.map((t) => (
                              <div key={t.id} style={{ margin: '0.25rem 0' }}>
                                <em>{t.nombre}</em>
                                {t.saberes.length === 0 ? (
                                  <p style={{ color: '#777', margin: '0.15rem 0' }}>
                                    Sin saberes en este tema.
                                  </p>
                                ) : (
                                  <ul style={{ margin: '0.15rem 0' }}>
                                    {t.saberes.map((s) => {
                                      const chip = estadoChip(s.estado);
                                      return (
                                        <li key={s.id}>
                                          <span
                                            style={{
                                              color: chip.color,
                                              fontWeight: 'bold',
                                            }}
                                          >
                                            {chip.texto}
                                          </span>{' '}
                                          <strong>{s.identificadorEstable}</strong> —{' '}
                                          {s.texto}{' '}
                                          {s.prioritario && <em>⭐ Saber prioritario</em>}
                                          {s.ultimaFecha !== null && (
                                            <span style={{ color: '#777' }}>
                                              {' '}
                                              · última:{' '}
                                              {s.ultimaFecha.slice(0, 10)}
                                            </span>
                                          )}
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    ))}
                    {trayectoria.data.sinTema.length > 0 && (
                      <div style={{ marginTop: '1rem' }}>
                        <h4 style={{ marginBottom: '0.25rem' }}>Saberes sin tema</h4>
                        <ul style={{ margin: '0.25rem 0' }}>
                          {trayectoria.data.sinTema.map((s) => {
                            const chip = estadoChip(s.estado);
                            return (
                              <li key={s.id}>
                                <span style={{ color: chip.color, fontWeight: 'bold' }}>
                                  {chip.texto}
                                </span>{' '}
                                <strong>{s.identificadorEstable}</strong> — {s.texto}{' '}
                                {s.prioritario && <em>⭐ Saber prioritario</em>}
                                {s.ultimaFecha !== null && (
                                  <span style={{ color: '#777' }}>
                                    {' '}
                                    · última: {s.ultimaFecha.slice(0, 10)}
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                    </>
                  )}
                </div>
              ))}
          </>
        )}
      </section>

      <hr />
      <div id="registros">
        <SeccionRegistros comisionId={comisionId} />
      </div>

      <hr />
      <div id="cierres">
        <SeccionCierres comisionId={comisionId} />
      </div>

      <hr />
      <section id="abrir-clase">
        <h3>Abrir clase</h3>
        {programa.isPending ? (
          <p>Cargando el programa de la materia…</p>
        ) : programa.isError ? (
          <p role="alert" style={{ color: '#b00020' }}>
            {programa.error.message}
          </p>
        ) : programa.data === null ? (
          <p>
            Iniciá sesión para abrir clases: <Link to="/login">Entrar</Link>
          </p>
        ) : (
          <form onSubmit={onAbrirClase}>
            {sinPrograma && (
              <p
                role="note"
                style={{
                  background: '#fff3cd',
                  border: '1px solid #d4a017',
                  padding: '0.5rem 1rem',
                }}
              >
                Sin programa configurado para esta materia y año (Preceptoría
                debe crearlo): no se puede abrir la clase hasta que exista el
                catálogo de bloques y unidades.
              </p>
            )}
            <label>
              Fecha
              <br />
              <input
                type="date"
                name="fecha"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                required
              />
            </label>
            <p>
              <label>
                Bloque *
                <br />
                <select
                  name="programaBloqueId"
                  value={bloqueId}
                  onChange={(e) => onCambiarBloque(e.target.value)}
                  disabled={formularioBloqueado}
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
            <p>
              <label>
                Unidad *
                <br />
                <select
                  name="unidadId"
                  value={unidadId}
                  onChange={(e) => onCambiarUnidad(e.target.value)}
                  disabled={formularioBloqueado || bloqueId === ''}
                >
                  <option value="">
                    {bloqueId === '' ? 'elegí primero un bloque…' : 'elegí una unidad…'}
                  </option>
                  {unidades.map((u) => (
                    <option key={u.id} value={String(u.id)}>
                      {u.letraJerarquia !== null && u.letraJerarquia !== ''
                        ? `${u.letraJerarquia} — ${u.nombre}`
                        : u.nombre}
                    </option>
                  ))}
                </select>
              </label>
            </p>
            {temas.length > 0 && (
              <fieldset style={{ border: '1px solid #ccc', padding: '0.5rem 1rem' }}>
                <legend>Temas (etiquetas opcionales, máx. {String(TEMAS_MAX)})</legend>
                {temas.map((t) => (
                  <label key={t.id} style={{ display: 'block' }}>
                    <input
                      type="checkbox"
                      name="temaIds"
                      value={String(t.id)}
                      checked={temasSel.includes(t.id)}
                      onChange={(e) => onTemaToggle(t.id, e.target.checked)}
                    />{' '}
                    {t.numeroJerarquia !== null ? `${String(t.numeroJerarquia)}. ` : ''}
                    {t.nombre}
                  </label>
                ))}
              </fieldset>
            )}
            <p>
              <label>
                Duración efectiva (minutos, opcional)
                <br />
                <input
                  type="number"
                  name="duracionEfectiva"
                  min={1}
                  value={duracion}
                  onChange={(e) => setDuracion(e.target.value)}
                />
              </label>
            </p>
            <p>
              <label>
                Actividad realizada *
                <br />
                <input
                  type="text"
                  name="actividadRealizada"
                  value={actividad}
                  onChange={(e) => setActividad(e.target.value)}
                  size={40}
                  maxLength={2000}
                  required
                />
              </label>
            </p>
            <p>
              <label>
                Observaciones
                <br />
                <input
                  type="text"
                  name="observaciones"
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  size={40}
                />
              </label>
            </p>
            <p>
              <label>
                <input
                  type="checkbox"
                  name="firma"
                  checked={firma}
                  onChange={(e) => setFirma(e.target.checked)}
                />{' '}
                Firmar al crear
              </label>
            </p>
            {abrirError !== null && (
              <p role="alert" style={{ color: '#b00020' }}>
                {abrirError}
              </p>
            )}
            {abrirOk !== null && <p style={{ color: '#0a7a0a' }}>{abrirOk}</p>}
            <button
              type="submit"
              disabled={formularioBloqueado || abrirMutation.isPending}
            >
              {abrirMutation.isPending ? 'Abriendo…' : 'Abrir clase'}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
