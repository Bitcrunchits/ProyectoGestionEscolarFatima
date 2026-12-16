import { Link, createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/login')({
  component: Login,
});

function Login() {
  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 360 }}>
      <h1>Iniciar sesión</h1>
      <p>El login por DNI se implementa en la feature de autenticación (ADR 0016).</p>
      <form onSubmit={(e) => e.preventDefault()}>
        <label>
          DNI
          <br />
          <input name="dni" disabled placeholder="Próximamente" />
        </label>
        <p>
          <label>
            Contraseña
            <br />
            <input name="password" type="password" disabled placeholder="Próximamente" />
          </label>
        </p>
        <button type="submit" disabled>
          Entrar
        </button>
      </form>
      <p>
        <Link to="/">Volver</Link>
      </p>
    </div>
  );
}
