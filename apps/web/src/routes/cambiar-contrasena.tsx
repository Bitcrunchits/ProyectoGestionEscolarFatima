import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { apiFetch, leerDetalleProblema, type UsuarioSesion } from '../lib/api';

export const Route = createFileRoute('/cambiar-contrasena')({
  component: CambiarContrasena,
});

const NUEVA_MIN = 10;

function CambiarContrasena() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [error, setError] = useState<string | null>(null);

  // `me` es opcional acá: si la sesión no inició (401) el formulario igual se
  // muestra — el cambio voluntario con sesión válida y debeCambiarContrasena
  // false está permitido; sin sesión, el submit mostrará el 401 del detalle.
  const me = useQuery({
    queryKey: ['me'],
    queryFn: async (): Promise<UsuarioSesion | null> => {
      const res = await apiFetch('/auth/me');
      if (res.status === 401) {
        return null; // sin sesión
      }
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return ((await res.json()) as { usuario: UsuarioSesion }).usuario;
    },
    retry: false,
  });

  const cambiarMutation = useMutation({
    mutationFn: async (dto: { actual: string; nueva: string }) => {
      const res = await apiFetch('/auth/cambiar-contrasena', {
        method: 'POST',
        body: JSON.stringify(dto),
      });
      if (!res.ok) {
        // 401 (actual incorrecta) o 400 (longitud) llegan como problem+json.
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => {
      // Tras el cambio se revoca todo y la versión sube: la sesión vieja muere;
      // `me` se invalida para que la home refleje el estado sin contraseña temporal.
      queryClient.invalidateQueries({ queryKey: ['me'] });
      void navigate({ to: '/' });
    },
    onError: (err: Error) => {
      setError(err.message);
    },
  });

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (nueva.length < NUEVA_MIN) {
      setError(`La nueva contraseña debe tener al menos ${NUEVA_MIN} caracteres`);
      return;
    }
    cambiarMutation.mutate({ actual, nueva });
  }

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 360 }}>
      <h1>Cambiar contraseña</h1>
      {me.data?.debeCambiarContrasena === true ? (
        <p>
          Tu contraseña es temporal: elegí una nueva para continuar (ADR 0015).
        </p>
      ) : (
        <p>Cambio voluntario de contraseña.</p>
      )}
      <form onSubmit={onSubmit}>
        <label>
          Contraseña actual
          <br />
          <input
            name="actual"
            type="password"
            value={actual}
            onChange={(e) => setActual(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        <p>
          <label>
            Contraseña nueva (mínimo {NUEVA_MIN} caracteres)
            <br />
            <input
              name="nueva"
              type="password"
              value={nueva}
              onChange={(e) => setNueva(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
        </p>
        {error !== null && (
          <p role="alert" style={{ color: '#b00020' }}>
            {error}
          </p>
        )}
        <button type="submit" disabled={cambiarMutation.isPending}>
          {cambiarMutation.isPending ? 'Guardando…' : 'Guardar'}
        </button>
      </form>
      <p>
        <Link to="/">Volver</Link>
      </p>
    </div>
  );
}
