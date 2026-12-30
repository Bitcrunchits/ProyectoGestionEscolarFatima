import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ROLES } from '@fatima/shared';
import { apiFetch, leerDetalleProblema } from '../lib/api';
import { useCicloActivo, useSesion } from '../lib/consultas';
import { MiniCalendario, Reloj } from '../components/calendario';

export const Route = createFileRoute('/')({
  component: Inicio,
});

/**
 * S6 (a): encabezado institucional del docente — ciclo lectivo activo
 * (GET /ciclo-activo), fecha/hora (reloj del cliente, actualiza cada
 * minuto), mini-calendario del mes actual y el nombre del docente. El
 * aside «Novedades» queda como estado vacío: NO existe backend de
 * novedades todavía (feature diferida — no se inventan endpoints).
 */
function EncabezadoInstitucional({ nombre, apellido }: { nombre: string; apellido: string }) {
  const ciclo = useCicloActivo();
  return (
    <section
      aria-label="Datos institucionales"
      style={{
        display: 'flex',
        gap: '1.5rem',
        flexWrap: 'wrap',
        border: '1px solid #999',
        padding: '1rem',
        marginBottom: '1rem',
      }}
    >
      <div style={{ flex: '1 1 260px' }}>
        <h2 style={{ margin: '0 0 0.5rem' }}>
          {ciclo.isPending
            ? 'Ciclo lectivo…'
            : ciclo.isError
              ? `No se pudo consultar el ciclo lectivo: ${ciclo.error.message}`
              : ciclo.data !== null
                ? `Ciclo lectivo ${String(ciclo.data.anio)}`
                : 'Sin ciclo lectivo activo'}
        </h2>
        <Reloj />
        <p style={{ margin: '0.25rem 0 0' }}>
          Docente: {nombre} {apellido}
        </p>
      </div>
      <MiniCalendario />
      <aside
        aria-label="Novedades"
        style={{
          flex: '1 1 220px',
          alignSelf: 'flex-start',
          border: '1px dashed #999',
          padding: '0.5rem 1rem',
        }}
      >
        <h3 style={{ marginTop: 0 }}>Novedades</h3>
        {/* S6 (a): novedades del curso — feature diferida: todavía no existe
            backend de novedades (fechas de exámenes futuros etc.); cuando
            exista, esta lista se alimenta de él. Por ahora, estado vacío. */}
        <ul style={{ margin: 0, paddingLeft: '1.1rem', color: '#777' }}>
          <li>Acá van a aparecer las fechas de exámenes y novedades del curso</li>
        </ul>
      </aside>
    </section>
  );
}

function Inicio() {
  const queryClient = useQueryClient();

  // `me` es la fuente de verdad de la sesión (cookies httpOnly; sin estado local).
  const me = useSesion();

  const logoutMutation = useMutation({
    mutationFn: async () => {
      const res = await apiFetch('/auth/logout', { method: 'POST' });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => {
      // Revoca el refresh y borra cookies; `me` se invalida para reflejarlo.
      queryClient.invalidateQueries({ queryKey: ['me'] });
    },
  });

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 640 }}>
      <h1>Gestión Escolar Fátima</h1>
      <p>Piloto — módulo de Computación.</p>

      {me.isPending ? (
        <p>Cargando sesión…</p>
      ) : me.isError ? (
        <p role="alert" style={{ color: '#b00020' }}>
          No se pudo consultar la sesión: {me.error.message}
        </p>
      ) : me.data === null ? (
        <p>
          <Link to="/login">Iniciar sesión</Link>
        </p>
      ) : (
        <div>
          {me.data.rol === ROLES.DOCENTE && (
            <EncabezadoInstitucional nombre={me.data.nombre} apellido={me.data.apellido} />
          )}
          {me.data.debeCambiarContrasena && (
            <p
              role="alert"
              style={{
                background: '#fff3cd',
                border: '1px solid #d4a017',
                padding: '0.5rem 1rem',
              }}
            >
              Cambiá tu contraseña temporal:{' '}
              <Link to="/cambiar-contrasena">ir al cambio de contraseña</Link>
            </p>
          )}
          <p>
            Hola {me.data.nombre} {me.data.apellido} ({me.data.rol})
          </p>
          {me.data.rol === ROLES.DOCENTE ? (
            <p>
              <Link to="/materias">Mis materias</Link>
            </p>
          ) : me.data.rol === ROLES.PRECEPTORIA || me.data.rol === ROLES.ADMIN ? (
            <p>
              <Link to="/configuracion">Bloques de contenidos</Link> ·{' '}
              <Link to="/asignaciones">Asignaciones</Link> ·{' '}
              <Link to="/cierres-preceptoria">Cierres</Link>
            </p>
          ) : (
            <p style={{ color: '#555' }}>
              Pantallas de {me.data.rol}: próximamente.
            </p>
          )}
          <p>
            <Link to="/cambiar-contrasena">Cambiar contraseña</Link>
          </p>
          <button
            type="button"
            onClick={() => logoutMutation.mutate()}
            disabled={logoutMutation.isPending}
          >
            {logoutMutation.isPending ? 'Saliendo…' : 'Cerrar sesión'}
          </button>
          {logoutMutation.isError && (
            <p role="alert" style={{ color: '#b00020' }}>
              {logoutMutation.error.message}
            </p>
          )}
          <hr />
          <ul>
            <li>
              API health: <a href="/api/v1/health">/api/v1/health</a>
            </li>
            <li>
              Documentación API (solo dev): <a href="/docs">/docs</a>
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}
