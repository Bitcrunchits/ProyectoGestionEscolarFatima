import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import {
  apiFetch,
  leerDetalleProblema,
  hoyISO,
  type ClaseItem,
  type EstadoSeguimiento,
  type Pagina,
  type RegistroNomina,
} from '../lib/api';
import { useMateriasDocente, useProgramaComision, useTrayectoria } from '../lib/consultas';
import { SeccionRegistros } from '../components/registros';
import { SeccionCierres } from '../components/cierres';

/** Tope de temas por clase — espejo del backend (curso.dto, DER §3). */
const TEMAS_MAX = 20;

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
      <h2 style={{ marginBottom: '0.25rem' }}>{titulo}</h2>
      <p style={{ color: '#555' }}>
        {comision !== undefined
          ? `Área ${comision.area.nombre} · Ciclo lectivo ${String(comision.cicloLectivo.anio)}`
          : 'Cargando datos de la comisión…'}
      </p>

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
        <section>
          <h3>Clases {clases.data.data.length > 0 ? `(${String(clases.data.meta.total)})` : ''}</h3>
          {clases.data.data.length === 0 ? (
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
      <section>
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
          <ul>
            {nomina.data.data.map((r) => (
              <li key={r.id}>
                {r.alumno.apellido}, {r.alumno.nombre}
              </li>
            ))}
          </ul>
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
      <SeccionRegistros comisionId={comisionId} />

      <hr />
      <SeccionCierres comisionId={comisionId} />

      <hr />
      <section>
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
