import { Link, createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/')({
  component: Inicio,
});

function Inicio() {
  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 640 }}>
      <h1>Gestión Escolar Fátima</h1>
      <p>Piloto — módulo de Computación.</p>
      <ul>
        <li>
          API health: <a href="/api/v1/health">/api/v1/health</a>
        </li>
        <li>
          Documentación API (solo dev): <a href="/docs">/docs</a>
        </li>
      </ul>
      <Link to="/login">Iniciar sesión</Link>
    </div>
  );
}
