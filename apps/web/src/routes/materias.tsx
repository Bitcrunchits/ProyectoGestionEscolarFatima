import { createFileRoute, Link } from '@tanstack/react-router';
import type { MateriaAsignada } from '../lib/api';
import { useMateriasDocente } from '../lib/consultas';

/**
 * S6 + S1 (config-materias-ajustes): «Mis materias» — UNA entrada por
 * materia asignada (no una por comisión: «Computación» aparece una sola
 * vez); al abrir la entrada se despliega la lista de sus cursos y
 * divisiones (comisiones) para elegir a cuál entrar. El docente con la
 * misma materia en 1.1 y 1.2 ve una materia y dos opciones adentro.
 */
export const Route = createFileRoute('/materias')({
  component: Materias,
});

/** Agrupa las comisiones por materia (una entrada por materia). */
function agruparPorMateria(
  comisiones: MateriaAsignada[],
): Array<{ materia: MateriaAsignada['materia']; area: MateriaAsignada['area']; comisiones: MateriaAsignada[] }> {
  const orden = new Map<number, { materia: MateriaAsignada['materia']; area: MateriaAsignada['area'] }>();
  const porMateria = new Map<number, MateriaAsignada[]>();
  for (const m of comisiones) {
    if (!porMateria.has(m.materia.id)) {
      orden.set(m.materia.id, { materia: m.materia, area: m.area });
      porMateria.set(m.materia.id, []);
    }
    porMateria.get(m.materia.id)?.push(m);
  }
  return [...orden.entries()].map(([id, encabezado]) => ({
    ...encabezado,
    comisiones: porMateria.get(id) ?? [],
  }));
}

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
        agruparPorMateria(materias.data.data).map((g) => (
          <details key={g.materia.id} style={{ marginBottom: '0.75rem' }}>
            <summary style={{ cursor: 'pointer', fontSize: '1.05rem' }}>
              <strong>{g.materia.nombre}</strong>{' '}
              <small style={{ color: '#777' }}>{g.area.nombre}</small>{' '}
              <small>
                ({g.comisiones.length === 1 ? '1 división' : `${String(g.comisiones.length)} divisiones`})
              </small>
            </summary>
            <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.25rem' }}>
              {g.comisiones.map((m) => (
                <li key={m.id} style={{ marginBottom: '0.35rem' }}>
                  Curso {String(m.curso.numero)}.º · División {m.division.nombre} ·
                  Ciclo {String(m.cicloLectivo.anio)} —{' '}
                  <Link to="/comisiones/$id" params={{ id: String(m.id) }}>
                    Curso
                  </Link>{' '}
                  ·{' '}
                  <Link
                    to="/configuracion-materias/$comisionId"
                    params={{ comisionId: String(m.id) }}
                  >
                    Configuración de materias
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        ))
      )}
    </div>
  );
}
