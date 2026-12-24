import { createFileRoute, Link } from '@tanstack/react-router';
import { useMateriasDocente } from '../lib/consultas';

/**
 * S6: «Mis materias» — las comisiones asignadas al docente autenticado
 * (S3, GET /me/materias). Cada comisión abre su curso.
 */
export const Route = createFileRoute('/materias')({
  component: Materias,
});

function Materias() {
  const materias = useMateriasDocente();

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 640 }}>
      <h1>Mis materias</h1>
      <p>
        <Link to="/">← Inicio</Link>
      </p>
      {materias.isPending ? (
        <p>Cargando…</p>
      ) : materias.isError ? (
        <p role="alert" style={{ color: '#b00020' }}>
          {materias.error.message}
        </p>
      ) : materias.data === null ? (
        <p>
          Iniciá sesión para ver tus materias: <Link to="/login">Entrar</Link>
        </p>
      ) : materias.data.data.length === 0 ? (
        <p>No tenés materias asignadas todavía.</p>
      ) : (
        <ul>
          {materias.data.data.map((m) => (
            <li key={m.id} style={{ marginBottom: '0.5rem' }}>
              <Link to="/comisiones/$id" params={{ id: String(m.id) }}>
                {m.materia.nombre}
              </Link>
              {' '}
              — {m.area.nombre} · Curso {m.curso.numero} · División{' '}
              {m.division.nombre} · Ciclo lectivo {m.cicloLectivo.anio} ·{' '}
              <Link
                to="/configuracion-materias/$comisionId"
                params={{ comisionId: String(m.id) }}
              >
                Configuración de materias
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
