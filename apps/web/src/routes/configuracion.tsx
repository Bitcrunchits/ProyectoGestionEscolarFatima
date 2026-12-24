import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { ROLES } from '@fatima/shared';
import {
  apiFetch,
  leerDetalleProblema,
  type BloqueContenidoItem,
  type CicloLectivoItem,
  type CursoItem,
  type MateriaItem,
  type ProgramaAnualItem,
} from '../lib/api';
import { useCatalogo, useSesion } from '../lib/consultas';

/**
 * S6 (mínima): configuración del programa para Preceptoría/Admin — bloques
 * de contenidos y programas anuales por materia+año (ADR 0011). Cada
 * programa abre su jerarquía bloque → unidad → tema en /programas/:id.
 * La API exige los roles: sin sesión o sin rol, solo se explica.
 */
export const Route = createFileRoute('/configuracion')({
  component: Configuracion,
});

function Configuracion() {
  const me = useSesion();

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 720 }}>
      <h1>Configuración de materias</h1>
      <p>
        <Link to="/">← Inicio</Link>
      </p>
      {me.isPending ? (
        <p>Cargando sesión…</p>
      ) : me.isError ? (
        <p role="alert" style={{ color: '#b00020' }}>
          No se pudo consultar la sesión: {me.error.message}
        </p>
      ) : me.data === null ? (
        <p>
          Iniciá sesión con rol Preceptoría o Administración:{' '}
          <Link to="/login">Entrar</Link>
        </p>
      ) : me.data.rol !== ROLES.PRECEPTORIA && me.data.rol !== ROLES.ADMIN ? (
        <p role="alert" style={{ color: '#b00020' }}>
          Se requiere rol Preceptoría o Administrador para configurar el
          programa (tu rol es {me.data.rol}).
        </p>
      ) : (
        <ConfiguracionPrograma />
      )}
    </div>
  );
}

function ConfiguracionPrograma() {
  const queryClient = useQueryClient();

  const bloques = useCatalogo<BloqueContenidoItem>('/bloques-contenido');
  const ciclos = useCatalogo<CicloLectivoItem>('/ciclos-lectivos');
  const materias = useCatalogo<MateriaItem>('/materias');
  const cursos = useCatalogo<CursoItem>('/cursos');
  const programas = useCatalogo<ProgramaAnualItem>('/programas');

  // ── Bloques de contenidos: alta y borrado (S1) ──
  const [bcCodigo, setBcCodigo] = useState('');
  const [bcNombre, setBcNombre] = useState('');
  const [bcCiclo, setBcCiclo] = useState('');
  const [bcCuatrimestre, setBcCuatrimestre] = useState('1');
  const [bcCicloFormativo, setBcCicloFormativo] = useState('basico');
  const [bloqueError, setBloqueError] = useState<string | null>(null);
  const [bloqueOk, setBloqueOk] = useState<string | null>(null);

  const crearBloque = useMutation({
    mutationFn: async (dto: {
      cicloLectivoId: number;
      cicloFormativo: string;
      cuatrimestre: number;
      codigo: string;
      nombre: string;
    }) => {
      const res = await apiFetch('/bloques-contenido', {
        method: 'POST',
        body: JSON.stringify(dto),
      });
      if (!res.ok) {
        // 409 (unicidad ciclo+codigo) / 400 (DTO): detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as BloqueContenidoItem;
    },
    onSuccess: (b) => {
      setBloqueOk(`Bloque ${b.codigo} creado.`);
      setBloqueError(null);
      setBcCodigo('');
      setBcNombre('');
      queryClient.invalidateQueries({ queryKey: ['catalogo', '/bloques-contenido'] });
    },
    onError: (err: Error) => {
      setBloqueError(err.message);
      setBloqueOk(null);
    },
  });

  const eliminarBloque = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiFetch(`/bloques-contenido/${String(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        // 409 «recurso en uso» (programa_bloque lo referencia): verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => {
      setBloqueOk('Bloque eliminado.');
      setBloqueError(null);
      queryClient.invalidateQueries({ queryKey: ['catalogo', '/bloques-contenido'] });
    },
    onError: (err: Error) => {
      setBloqueError(err.message);
      setBloqueOk(null);
    },
  });

  function onCrearBloque(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBloqueError(null);
    setBloqueOk(null);
    if (bcCiclo === '' || bcCodigo.trim() === '' || bcNombre.trim() === '') {
      setBloqueError(
        'Ciclo lectivo, código y nombre son obligatorios para el bloque.',
      );
      return;
    }
    crearBloque.mutate({
      cicloLectivoId: Number(bcCiclo),
      cicloFormativo: bcCicloFormativo.trim(),
      cuatrimestre: Number(bcCuatrimestre),
      codigo: bcCodigo.trim(),
      nombre: bcNombre.trim(),
    });
  }

  // ── Programas anuales por materia+año (S2, ADR 0011) ──
  const [progMateria, setProgMateria] = useState('');
  const [progCurso, setProgCurso] = useState('');
  const [progCiclo, setProgCiclo] = useState('');
  const [progError, setProgError] = useState<string | null>(null);
  const [progOk, setProgOk] = useState<string | null>(null);

  const crearPrograma = useMutation({
    mutationFn: async (dto: {
      materiaId: number;
      cursoId: number;
      cicloLectivoId: number;
    }) => {
      const res = await apiFetch('/programas', {
        method: 'POST',
        body: JSON.stringify(dto),
      });
      if (!res.ok) {
        // 409 programa_anual_materia_curso_ciclo_uq: detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as ProgramaAnualItem;
    },
    onSuccess: (p) => {
      setProgOk(`Programa ${String(p.id)} creado.`);
      setProgError(null);
      queryClient.invalidateQueries({ queryKey: ['catalogo', '/programas'] });
    },
    onError: (err: Error) => {
      setProgError(err.message);
      setProgOk(null);
    },
  });

  function onCrearPrograma(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setProgError(null);
    setProgOk(null);
    if (progMateria === '' || progCurso === '' || progCiclo === '') {
      setProgError('Materia, curso y ciclo lectivo son obligatorios.');
      return;
    }
    crearPrograma.mutate({
      materiaId: Number(progMateria),
      cursoId: Number(progCurso),
      cicloLectivoId: Number(progCiclo),
    });
  }

  // Etiquetas de los programas: ids → nombres de los catálogos (S1).
  const nombreMateria = new Map(
    (materias.data ?? []).map((m) => [m.id, m.nombre] as const),
  );
  const numeroCurso = new Map(
    (cursos.data ?? []).map((c) => [c.id, c.numero] as const),
  );
  const anioCiclo = new Map(
    (ciclos.data ?? []).map((c) => [c.id, c.anio] as const),
  );

  return (
    <div>
      <section>
        <h2>Bloques de contenidos</h2>
        <form onSubmit={onCrearBloque}>
          <label>
            Código (CO1, CO2…)
            <br />
            <input
              type="text"
              value={bcCodigo}
              onChange={(e) => setBcCodigo(e.target.value)}
              size={8}
              maxLength={20}
            />
          </label>{' '}
          <label>
            Nombre
            <br />
            <input
              type="text"
              value={bcNombre}
              onChange={(e) => setBcNombre(e.target.value)}
              size={32}
              maxLength={200}
            />
          </label>{' '}
          <label>
            Ciclo lectivo
            <br />
            <select value={bcCiclo} onChange={(e) => setBcCiclo(e.target.value)}>
              <option value="">elegí…</option>
              {(ciclos.data ?? []).map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {String(c.anio)} ({c.estado})
                </option>
              ))}
            </select>
          </label>{' '}
          <label>
            Cuatrimestre
            <br />
            <select
              value={bcCuatrimestre}
              onChange={(e) => setBcCuatrimestre(e.target.value)}
            >
              <option value="1">1</option>
              <option value="2">2</option>
            </select>
          </label>{' '}
          <label>
            Ciclo formativo (basico/orientado)
            <br />
            <input
              type="text"
              value={bcCicloFormativo}
              onChange={(e) => setBcCicloFormativo(e.target.value)}
              size={10}
              maxLength={50}
            />
          </label>
          <p>
            <button type="submit" disabled={crearBloque.isPending}>
              {crearBloque.isPending ? 'Creando…' : 'Crear bloque'}
            </button>
          </p>
        </form>
        {bloqueError !== null && (
          <p role="alert" style={{ color: '#b00020' }}>
            {bloqueError}
          </p>
        )}
        {bloqueOk !== null && <p style={{ color: '#0a7a0a' }}>{bloqueOk}</p>}
        {bloques.isError ? (
          <p role="alert" style={{ color: '#b00020' }}>
            {bloques.error.message}
          </p>
        ) : (
          <ul>
            {(bloques.data ?? []).map((b) => (
              <li key={b.id} style={{ marginBottom: '0.3rem' }}>
                {b.codigo} — {b.nombre} · cuatrimestre {String(b.cuatrimestre)}{' '}
                · ciclo {b.cicloFormativo}{' '}
                <button
                  type="button"
                  disabled={eliminarBloque.isPending}
                  onClick={() => {
                    setBloqueError(null);
                    setBloqueOk(null);
                    eliminarBloque.mutate(b.id);
                  }}
                >
                  Eliminar
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <hr />
      <section>
        <h2>Programas anuales (materia + año)</h2>
        <form onSubmit={onCrearPrograma}>
          <label>
            Materia
            <br />
            <select
              value={progMateria}
              onChange={(e) => setProgMateria(e.target.value)}
            >
              <option value="">elegí…</option>
              {(materias.data ?? []).map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.nombre}
                </option>
              ))}
            </select>
          </label>{' '}
          <label>
            Curso
            <br />
            <select value={progCurso} onChange={(e) => setProgCurso(e.target.value)}>
              <option value="">elegí…</option>
              {(cursos.data ?? []).map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {String(c.numero)}
                </option>
              ))}
            </select>
          </label>{' '}
          <label>
            Ciclo lectivo
            <br />
            <select value={progCiclo} onChange={(e) => setProgCiclo(e.target.value)}>
              <option value="">elegí…</option>
              {(ciclos.data ?? []).map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {String(c.anio)} ({c.estado})
                </option>
              ))}
            </select>
          </label>
          <p>
            <button type="submit" disabled={crearPrograma.isPending}>
              {crearPrograma.isPending ? 'Creando…' : 'Crear programa'}
            </button>
          </p>
        </form>
        {progError !== null && (
          <p role="alert" style={{ color: '#b00020' }}>
            {progError}
          </p>
        )}
        {progOk !== null && <p style={{ color: '#0a7a0a' }}>{progOk}</p>}
        {programas.isError ? (
          <p role="alert" style={{ color: '#b00020' }}>
            {programas.error.message}
          </p>
        ) : (
          <ul>
            {(programas.data ?? []).map((p) => (
              <li key={p.id} style={{ marginBottom: '0.3rem' }}>
                <Link to="/programas/$id" params={{ id: String(p.id) }}>
                  Programa {String(p.id)}
                </Link>{' '}
                — {nombreMateria.get(p.materiaId) ?? `materia ${String(p.materiaId)}`} ·
                curso {numeroCurso.get(p.cursoId) ?? String(p.cursoId)} · ciclo{' '}
                {anioCiclo.get(p.cicloLectivoId) ?? String(p.cicloLectivoId)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
