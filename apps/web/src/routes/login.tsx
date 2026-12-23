import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { apiFetch, leerDetalleProblema, type UsuarioSesion } from '../lib/api';

export const Route = createFileRoute('/login')({
  component: Login,
});

function Login() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [dni, setDni] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loginMutation = useMutation({
    mutationFn: async (credenciales: { dni: string; password: string }) => {
      const res = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify(credenciales),
      });
      if (!res.ok) {
        // RFC 9457: muestra el detail del problema (ej. credenciales inválidas).
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { usuario: UsuarioSesion };
    },
    onSuccess: ({ usuario }) => {
      // Sin localStorage: la sesión son las cookies httpOnly y `me` la consulta.
      // Se precarga `me` con la respuesta para que la home no refetchee al vuelo.
      queryClient.setQueryData(['me'], usuario);
      if (usuario.debeCambiarContrasena) {
        void navigate({ to: '/cambiar-contrasena' });
      } else {
        void navigate({ to: '/' });
      }
    },
    onError: (err: Error) => {
      setError(err.message);
    },
  });

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    loginMutation.mutate({ dni: dni.trim(), password });
  }

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 360 }}>
      <h1>Iniciar sesión</h1>
      <p>Ingresá con tu DNI y contraseña (ADR 0016).</p>
      <form onSubmit={onSubmit}>
        <label>
          DNI
          <br />
          <input
            name="dni"
            value={dni}
            onChange={(e) => setDni(e.target.value)}
            autoComplete="username"
            required
          />
        </label>
        <p>
          <label>
            Contraseña
            <br />
            <input
              name="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
        </p>
        {error !== null && (
          <p role="alert" style={{ color: '#b00020' }}>
            {error}
          </p>
        )}
        <button type="submit" disabled={loginMutation.isPending}>
          {loginMutation.isPending ? 'Ingresando…' : 'Entrar'}
        </button>
      </form>
      <p>
        <Link to="/">Volver</Link>
      </p>
    </div>
  );
}
