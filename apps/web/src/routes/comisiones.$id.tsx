import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import {
  apiFetch,
  leerDetalleProblema,
  hoyISO,
  type ClaseItem,
  type Pagina,
  type RegistroNomina,
} from '../lib/api';
import { useMateriasDocente } from '../lib/consultas';

/**
 * S6: Curso de una comisión — nómina, lista de clases (libro de aula) y
 * «Abrir clase». Solo el docente asignado entra (la API responde 403
 * «No dictás esta comisión»; se muestra el detalle tal cual).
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

  // ── Abrir clase (S4): POST /comisiones/:id/clases ──
  const [fecha, setFecha] = useState(hoyISO());
  const [duracion, setDuracion] = useState('');
  const [actividad, setActividad] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [firma, setFirma] = useState(false);
  const [abrirError, setAbrirError] = useState<string | null>(null);
  const [abrirOk, setAbrirOk] = useState<string | null>(null);

  const abrirMutation = useMutation({
    mutationFn: async (dto: {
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
        // 403 (no dictás) / 409 (numeración) / 400 (DTO): detalle verbatim.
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
    const duracionTrim = duracion.trim();
    abrirMutation.mutate({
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
        <h3>Abrir clase</h3>
        <form onSubmit={onAbrirClase}>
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
          <button type="submit" disabled={abrirMutation.isPending}>
            {abrirMutation.isPending ? 'Abriendo…' : 'Abrir clase'}
          </button>
        </form>
      </section>
    </div>
  );
}
