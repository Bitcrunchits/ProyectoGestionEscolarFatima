import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { ROLES } from '@fatima/shared';
import {
  apiFetch,
  leerDetalleProblema,
  type BloqueContenidoItem,
  type CicloLectivoItem,
} from '../lib/api';
import { useCatalogo, useCicloActivo, useSesion } from '../lib/consultas';

/**
 * S6 (corregido L3): «Bloques de contenidos» — SOLO Preceptoría/Admin
 * (DER §5 'Bloques configurados por Preceptoría'). El programa proyectado de
 * cada materia lo carga el docente en /configuracion-materias/:comisionId.
 * Ciclo lectivo = año; cuatrimestre = 1.º/2.º (nunca un año bajo
 * 'cuatrimestre'). El ciclo lectivo del formulario hereda por defecto el
 * ciclo abierto (S8, GET /ciclo-activo).
 */
export const Route = createFileRoute('/configuracion')({
  component: Configuracion,
});

function Configuracion() {
  const me = useSesion();

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 720 }}>
      <h1>Bloques de contenidos</h1>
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
          Los bloques de contenidos los configura Preceptoría (tu rol es{' '}
          {me.data.rol}); el programa de tu materia se carga en «Configuración
          de materias» desde «Mis materias».
        </p>
      ) : (
        <BloquesContenidos />
      )}
    </div>
  );
}

/** Cuatrimestre del DER §5: 1.º o 2.º — nunca un año. */
function etiquetaCuatrimestre(cuatrimestre: number): string {
  return cuatrimestre === 1 ? '1.er cuatrimestre' : '2.º cuatrimestre';
}

function BloquesContenidos() {
  const queryClient = useQueryClient();

  const bloques = useCatalogo<BloqueContenidoItem>('/bloques-contenido');
  const ciclos = useCatalogo<CicloLectivoItem>('/ciclos-lectivos');
  const cicloActivo = useCicloActivo();

  const [bcCodigo, setBcCodigo] = useState('');
  const [bcNombre, setBcNombre] = useState('');
  const [bcCiclo, setBcCiclo] = useState('');
  const [bcCuatrimestre, setBcCuatrimestre] = useState('1');
  const [bcCicloFormativo, setBcCicloFormativo] = useState('basico');
  const [bloqueError, setBloqueError] = useState<string | null>(null);
  const [bloqueOk, setBloqueOk] = useState<string | null>(null);

  // S1 (preceptoria-y-edicion): edición inline del bloque de la fila —
  // codigo, nombre, ciclo formativo y cuatrimestre; el ciclo lectivo queda
  // fijo (no se toca al editar). Sin preselección automática: arranca vacío.
  const [editandoBloque, setEditandoBloque] = useState<number | null>(null);
  const [ebCodigo, setEbCodigo] = useState('');
  const [ebNombre, setEbNombre] = useState('');
  const [ebCicloFormativo, setEbCicloFormativo] = useState('');
  const [ebCuatrimestre, setEbCuatrimestre] = useState('1');

  // S8: el ciclo lectivo hereda por defecto el ciclo abierto (salvo elección
  // explícita del usuario: solo se preselecciona mientras el campo está vacío).
  useEffect(() => {
    if (cicloActivo.data != null && bcCiclo === '') {
      setBcCiclo(String(cicloActivo.data.id));
    }
  }, [cicloActivo.data, bcCiclo]);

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

  const actualizarBloque = useMutation({
    mutationFn: async (dto: {
      id: number;
      codigo: string;
      nombre: string;
      cicloFormativo: string;
      cuatrimestre: number;
    }) => {
      const res = await apiFetch(`/bloques-contenido/${String(dto.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          codigo: dto.codigo,
          nombre: dto.nombre,
          cicloFormativo: dto.cicloFormativo,
          cuatrimestre: dto.cuatrimestre,
        }),
      });
      if (!res.ok) {
        // 409 (unicidad ciclo+codigo) / 400 (DTO): detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as BloqueContenidoItem;
    },
    onSuccess: (b) => {
      setBloqueOk(`Bloque ${b.codigo} actualizado.`);
      setBloqueError(null);
      setEditandoBloque(null);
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

  function onEditarBloque(e: FormEvent<HTMLFormElement>, id: number) {
    e.preventDefault();
    setBloqueError(null);
    setBloqueOk(null);
    const codigo = ebCodigo.trim();
    const nombre = ebNombre.trim();
    const cicloFormativo = ebCicloFormativo.trim();
    if (codigo === '' || nombre === '' || cicloFormativo === '') {
      setBloqueError('Código, nombre y ciclo formativo son obligatorios.');
      return;
    }
    actualizarBloque.mutate({
      id,
      codigo,
      nombre,
      cicloFormativo,
      cuatrimestre: Number(ebCuatrimestre),
    });
  }

  function comenzarEdicion(b: BloqueContenidoItem) {
    setBloqueError(null);
    setBloqueOk(null);
    setEditandoBloque(b.id);
    setEbCodigo(b.codigo);
    setEbNombre(b.nombre);
    setEbCicloFormativo(b.cicloFormativo);
    setEbCuatrimestre(String(b.cuatrimestre));
  }

  // Ciclo lectivo (año) de cada bloque: ids → año del catálogo (S1).
  const anioCiclo = new Map(
    (ciclos.data ?? []).map((c) => [c.id, c.anio] as const),
  );

  return (
    <section>
      <h2>Nuevo bloque</h2>
      <form onSubmit={onCrearBloque}>
        <label>
          Código (e.g. CB1)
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
                {String(c.anio)}
              </option>
            ))}
          </select>
        </label>{' '}
        <label>
          Ciclo formativo
          <br />
          <input
            type="text"
            value={bcCicloFormativo}
            onChange={(e) => setBcCicloFormativo(e.target.value)}
            size={10}
            maxLength={50}
          />
        </label>{' '}
        <label>
          Cuatrimestre
          <br />
          <select
            value={bcCuatrimestre}
            onChange={(e) => setBcCuatrimestre(e.target.value)}
          >
            <option value="1">1.er cuatrimestre</option>
            <option value="2">2.º cuatrimestre</option>
          </select>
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
      ) : bloques.data === null ? (
        <p>
          Iniciá sesión para ver los bloques: <Link to="/login">Entrar</Link>
        </p>
      ) : (
        <table style={{ borderCollapse: 'collapse', marginTop: '1rem' }}>
          <thead>
            <tr>
              <th style={th}>Código</th>
              <th style={th}>Nombre</th>
              <th style={th}>Ciclo lectivo</th>
              <th style={th}>Ciclo formativo</th>
              <th style={th}>Cuatrimestre</th>
              <th style={th} />
            </tr>
          </thead>
          <tbody>
            {(bloques.data ?? []).map((b) =>
              editandoBloque === b.id ? (
                <tr key={b.id}>
                  <td style={td} colSpan={6}>
                    <form onSubmit={(e) => onEditarBloque(e, b.id)}>
                      <strong>Editando bloque {b.codigo}</strong> (ciclo lectivo{' '}
                      {anioCiclo.get(b.cicloLectivoId) ?? String(b.cicloLectivoId)} — fijo)
                      <br />
                      <label>
                        Código
                        <br />
                        <input
                          type="text"
                          value={ebCodigo}
                          onChange={(e) => setEbCodigo(e.target.value)}
                          size={8}
                          maxLength={20}
                          required
                        />
                      </label>{' '}
                      <label>
                        Nombre
                        <br />
                        <input
                          type="text"
                          value={ebNombre}
                          onChange={(e) => setEbNombre(e.target.value)}
                          size={32}
                          maxLength={200}
                          required
                        />
                      </label>{' '}
                      <label>
                        Ciclo formativo
                        <br />
                        <input
                          type="text"
                          value={ebCicloFormativo}
                          onChange={(e) => setEbCicloFormativo(e.target.value)}
                          size={10}
                          maxLength={50}
                          required
                        />
                      </label>{' '}
                      <label>
                        Cuatrimestre
                        <br />
                        <select
                          value={ebCuatrimestre}
                          onChange={(e) => setEbCuatrimestre(e.target.value)}
                        >
                          <option value="1">1.er cuatrimestre</option>
                          <option value="2">2.º cuatrimestre</option>
                        </select>
                      </label>{' '}
                      <button type="submit" disabled={actualizarBloque.isPending}>
                        {actualizarBloque.isPending ? 'Guardando…' : 'Guardar'}
                      </button>{' '}
                      <button type="button" onClick={() => setEditandoBloque(null)}>
                        Cancelar
                      </button>
                    </form>
                  </td>
                </tr>
              ) : (
                <tr key={b.id}>
                  <td style={td}>{b.codigo}</td>
                  <td style={td}>{b.nombre}</td>
                  <td style={td}>
                    {anioCiclo.get(b.cicloLectivoId) ?? String(b.cicloLectivoId)}
                  </td>
                  <td style={td}>{b.cicloFormativo}</td>
                  <td style={td}>{b.cuatrimestre === 1 ? '1º' : '2º'}</td>
                  <td style={td}>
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
                    </button>{' '}
                    <button type="button" onClick={() => comenzarEdicion(b)}>
                      Editar
                    </button>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      )}
    </section>
  );
}

const th: CSSProperties = {
  textAlign: 'left',
  border: '1px solid #ddd',
  padding: '0.25rem 0.5rem',
};
const td: CSSProperties = {
  border: '1px solid #ddd',
  padding: '0.25rem 0.5rem',
};
