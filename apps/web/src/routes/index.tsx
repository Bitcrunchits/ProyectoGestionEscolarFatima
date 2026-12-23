import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { ROLES } from '@fatima/shared';
import { apiFetch, leerDetalleProblema, type UsuarioSesion } from '../lib/api';

export const Route = createFileRoute('/')({
  component: Inicio,
});

function Inicio() {
  const queryClient = useQueryClient();

  // `me` es la fuente de verdad de la sesión (cookies httpOnly; sin estado local).
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async (): Promise<UsuarioSesion | null> => {
      const res = await apiFetch('/auth/me');
      if (res.status === 401) {
        return null; // sin sesión: se muestra el acceso al login
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return ((await res.json()) as { usuario: UsuarioSesion }).usuario;
    },
    retry: false,
  });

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
          ) : (
            <p style={{ color: '#555' }}>
              Pantallas de Preceptoría: próximamente.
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
