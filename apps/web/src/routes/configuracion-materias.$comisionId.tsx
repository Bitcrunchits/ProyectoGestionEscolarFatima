import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import {
  apiFetch,
  leerDetalleProblema,
  type BloqueCatalogo,
  type BloqueContenidoItem,
  type Pagina,
  type PropuestaItem,
  type SaberItem,
} from '../lib/api';
import { useMateriasDocente, useProgramaComision, useSaberesPrograma } from '../lib/consultas';

/**
 * S2/S6 (corregido L3 + ajustes S2-S4 de config-materias): «Configuración de materias» del DOCENTE (DER §5) —
 * inserta el programa proyectado de SU materia: crea el programa anual
 * (materia+DIVISIÓN+ciclo de la comisión: crear en 1.1 NO espeja en 1.2 —
 * supera el ADR 0011; importación opcional desde otra división), adjunta
 * bloques del
 * catálogo de Preceptoría (filtrados por el ciclo de la comisión) y carga
 * unidades y temas. Preceptoría/Admin que visiten reciben los 403 de la API
 * (lectura por comisión / escritura del dueño) y se muestran tal cual.
 */
export const Route = createFileRoute('/configuracion-materias/$comisionId')({
  component: ConfiguracionMaterias,
});

function ConfiguracionMaterias() {
  const { comisionId: idParam } = Route.useParams();
  const comisionId = Number(idParam);
  const queryClient = useQueryClient();

  // Contexto de la comisión: materia/curso/ciclo desde «Mis materias»
  // (solo el docente asignado lo tiene; Preceptoría/Admin no).
  const materias = useMateriasDocente();
  const comision =
    materias.data?.data.find((m) => m.id === comisionId) ?? undefined;

  // Programa de la materia+año de la comisión (S4): bloques habilitados con
  // unidades y temas; null si todavía no hay programa cargado.
  const programa = useProgramaComision(comisionId);
  const programaId = programa.data?.programa?.id ?? null;

  // S1 (T4) + S1 (R2.1.1): saberes del PROGRAMA anual con sus vínculos
  // tema_saber (temas[]), para la gestión bajo cada TEMA de Configuración
  // de materias; los saberes sin vínculo van en la lista plana sinTema.
  const saberes = useSaberesPrograma(programaId);
  const saberesPorTema = new Map<number, SaberItem[]>();
  const saberesSinTema: SaberItem[] = [];
  for (const s of saberes.data ?? []) {
    if (s.temas.length === 0) {
      saberesSinTema.push(s);
      continue;
    }
    for (const t of s.temas) {
      const lista = saberesPorTema.get(t.id) ?? [];
      lista.push(s);
      saberesPorTema.set(t.id, lista);
    }
  }

  const [accionError, setAccionError] = useState<string | null>(null);
  const [accionOk, setAccionOk] = useState<string | null>(null);

  function alFallar(err: Error) {
    setAccionError(err.message);
    setAccionOk(null);
  }
  function alLograr(mensaje: string) {
    setAccionOk(mensaje);
    setAccionError(null);
    queryClient.invalidateQueries({
      queryKey: ['comisiones', String(comisionId), 'programa'],
    });
    if (programaId !== null) {
      queryClient.invalidateQueries({
        queryKey: ['programas', String(programaId), 'saberes'],
      });
    }
  }

  // ── Crear programa anual (POST /programas, S3 de config-materias-ajustes):
  // programa POR DIVISIÓN — divisionId en el cuerpo; cursoId lo deriva la
  // API de la división. ──
  const crearPrograma = useMutation({
    mutationFn: async (dto: {
      materiaId: number;
      divisionId: number;
      cicloLectivoId: number;
    }) => {
      const res = await apiFetch('/programas', {
        method: 'POST',
        body: JSON.stringify(dto),
      });
      if (!res.ok) {
        // 403 'no dictás esta materia en este año/ciclo' / 409 unicidad:
        // detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { id: number };
    },
    onSuccess: (p) => {
      alLograr(`Programa ${String(p.id)} creado.`);
    },
    onError: alFallar,
  });

  // ── Importar programa de otra división (S4 de config-materias-ajustes,
  // POST /comisiones/:id/programa/importar): copia bloques, unidades,
  // temas, saberes (S000x nuevos) y vínculos del programa de una división
  // hermana del mismo año a un programa nuevo de esta división. ──
  const importarPrograma = useMutation({
    mutationFn: async (desdeComisionId: number) => {
      const res = await apiFetch(
        `/comisiones/${String(comisionId)}/programa/importar`,
        {
          method: 'POST',
          body: JSON.stringify({ desdeComisionId }),
        },
      );
      if (!res.ok) {
        // 403 dueño / 409 ya tiene programa / 422 origen no hermano:
        // detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { id: number };
    },
    onSuccess: (p) => {
      alLograr(`Programa ${String(p.id)} importado.`);
    },
    onError: alFallar,
  });

  // ── Catálogo de bloques del ciclo de la comisión (Preceptoría, S1) ──
  const cicloLectivoId = comision?.cicloLectivo.id;
  const bloquesCatalogo = useQuery({
    queryKey: ['catalogo', 'bloques-contenido', String(cicloLectivoId ?? 0)],
    enabled: cicloLectivoId !== undefined,
    queryFn: async (): Promise<BloqueContenidoItem[]> => {
      const res = await apiFetch(
        `/bloques-contenido?cicloLectivoId=${String(cicloLectivoId)}&pageSize=100`,
      );
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return ((await res.json()) as Pagina<BloqueContenidoItem>).data;
    },
    retry: false,
  });

  // Adjuntar bloque (POST /programas/:id/bloques).
  const [bloqueAdjunto, setBloqueAdjunto] = useState('');
  const adjuntarBloque = useMutation({
    mutationFn: async (dto: { programaId: number; bloqueContenidoId: number }) => {
      const res = await apiFetch(`/programas/${String(dto.programaId)}/bloques`, {
        method: 'POST',
        body: JSON.stringify({ bloqueContenidoId: dto.bloqueContenidoId }),
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { id: number };
    },
    onSuccess: (pb) => {
      alLograr(`Bloque habilitado (${String(pb.id)}).`);
      setBloqueAdjunto('');
    },
    onError: alFallar,
  });

  // Quitar bloque del programa (DELETE /programas/:id/bloques/:pbId).
  const quitarBloque = useMutation({
    mutationFn: async (dto: { programaId: number; programaBloqueId: number }) => {
      const res = await apiFetch(
        `/programas/${String(dto.programaId)}/bloques/${String(dto.programaBloqueId)}`,
        { method: 'DELETE' },
      );
      if (!res.ok) {
        // 409 «recurso en uso» si el bloque tiene unidades: verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => alLograr('Bloque quitado del programa.'),
    onError: alFallar,
  });

  // Crear unidad (POST /programa-bloques/:id/unidades, DER §6): nombre +
  // letra de jerarquía opcional. S5 (preceptoria-y-edicion): el BLOQUE es
  // obligatorio pero SIN preselección — el select arranca vacío y el
  // submit se niega sin elección explícita del usuario (no hay default ni
  // useEffect que lo complete).
  const [unidadBloque, setUnidadBloque] = useState('');
  const [unidadNombre, setUnidadNombre] = useState('');
  const [unidadLetra, setUnidadLetra] = useState('');
  const crearUnidad = useMutation({
    mutationFn: async (dto: {
      programaBloqueId: number;
      nombre: string;
      letraJerarquia?: string;
    }) => {
      const res = await apiFetch(
        `/programa-bloques/${String(dto.programaBloqueId)}/unidades`,
        { method: 'POST', body: JSON.stringify(dto) },
      );
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { id: number };
    },
    onSuccess: (u) => {
      alLograr(`Unidad creada (${String(u.id)}).`);
    },
    onError: alFallar,
  });

  // Editar unidad (PATCH /unidades/:id, S4 preceptoria-y-edicion): nombre y
  // letra de jerarquía — todo lo que crea el docente es editable.
  const [editandoUnidad, setEditandoUnidad] = useState<number | null>(null);
  const [uEditNombre, setUEditNombre] = useState('');
  const [uEditLetra, setUEditLetra] = useState('');
  const actualizarUnidad = useMutation({
    mutationFn: async (dto: {
      unidadId: number;
      nombre: string;
      letraJerarquia: string | null;
    }) => {
      const res = await apiFetch(`/unidades/${String(dto.unidadId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          nombre: dto.nombre,
          ...(dto.letraJerarquia !== null ? { letraJerarquia: dto.letraJerarquia } : {}),
        }),
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { id: number };
    },
    onSuccess: (u) => {
      setEditandoUnidad(null);
      alLograr(`Unidad ${String(u.id)} actualizada.`);
    },
    onError: alFallar,
  });

  // Eliminar unidad (DELETE /unidades/:id; con temas → 409 verbatim).
  const eliminarUnidad = useMutation({
    mutationFn: async (unidadId: number) => {
      const res = await apiFetch(`/unidades/${String(unidadId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => alLograr('Unidad eliminada.'),
    onError: alFallar,
  });

  // Crear tema (POST /unidades/:id/temas): nombre.
  const [temaNombre, setTemaNombre] = useState<Record<number, string>>({});
  const crearTema = useMutation({
    mutationFn: async (dto: { unidadId: number; nombre: string }) => {
      const res = await apiFetch(`/unidades/${String(dto.unidadId)}/temas`, {
        method: 'POST',
        body: JSON.stringify(dto),
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { id: number };
    },
    onSuccess: (t) => {
      alLograr(`Tema creado (${String(t.id)}).`);
    },
    onError: alFallar,
  });

  // Editar tema (PATCH /temas/:id, S4 preceptoria-y-edicion): nombre y
  // número de jerarquía — edición habilitada en todo lo que crea el docente.
  const [editandoTema, setEditandoTema] = useState<number | null>(null);
  const [tEditNombre, setTEditNombre] = useState('');
  const [tEditNumero, setTEditNumero] = useState('');
  const actualizarTema = useMutation({
    mutationFn: async (dto: {
      temaId: number;
      nombre: string;
      numeroJerarquia: number | null;
    }) => {
      const res = await apiFetch(`/temas/${String(dto.temaId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          nombre: dto.nombre,
          ...(dto.numeroJerarquia !== null ? { numeroJerarquia: dto.numeroJerarquia } : {}),
        }),
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { id: number };
    },
    onSuccess: (t) => {
      setEditandoTema(null);
      alLograr(`Tema ${String(t.id)} actualizado.`);
    },
    onError: alFallar,
  });

  // Eliminar tema (DELETE /temas/:id; usado por una clase → 409 verbatim).
  const eliminarTema = useMutation({
    mutationFn: async (temaId: number) => {
      const res = await apiFetch(`/temas/${String(temaId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => alLograr('Tema eliminado.'),
    onError: alFallar,
  });

  // Crear saber (POST /programas/:id/saberes, S1 de R2.1.1): texto +
  // prioritario opcional + vínculo multi-tema (temaIds de la unidad donde
  // se carga; sin temas marcados queda como saber sin tema). El
  // identificador estable lo genera la API y nunca cambia.
  const [saberTexto, setSaberTexto] = useState<Record<number, string>>({});
  const [saberNodal, setSaberNodal] = useState<Record<number, boolean>>({});
  const [saberTemas, setSaberTemas] = useState<Record<number, number[]>>({});
  const crearSaber = useMutation({
    mutationFn: async (dto: {
      programaId: number;
      texto: string;
      nodalMinimo: boolean;
      temaIds: number[];
    }) => {
      const res = await apiFetch(`/programas/${String(dto.programaId)}/saberes`, {
        method: 'POST',
        body: JSON.stringify({
          texto: dto.texto,
          ...(dto.nodalMinimo ? { nodalMinimo: true } : {}),
          ...(dto.temaIds.length > 0 ? { temaIds: dto.temaIds } : {}),
        }),
      });
      if (!res.ok) {
        // 403 dueño / 400 DTO / 422 temas de otro programa — detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as SaberItem;
    },
    onSuccess: (s) => {
      alLograr(`Saber ${s.identificadorEstable} creado.`);
    },
    onError: alFallar,
  });

  // Editar saber (PATCH /saberes/:id): texto y nodal; el identificador
  // estable se muestra solo lectura (invariante 10) y cambiar el texto
  // sube la revisión (S7).
  const [editandoSaber, setEditandoSaber] = useState<number | null>(null);
  const [editTexto, setEditTexto] = useState('');
  const [editNodal, setEditNodal] = useState(false);
  const editarSaber = useMutation({
    mutationFn: async (dto: { saberId: number; texto: string; nodalMinimo: boolean }) => {
      const res = await apiFetch(`/saberes/${String(dto.saberId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ texto: dto.texto, nodalMinimo: dto.nodalMinimo }),
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as SaberItem;
    },
    onSuccess: (s) => {
      alLograr(
        `Saber ${s.identificadorEstable} actualizado (revisión ${String(s.revisionActual)}).`,
      );
      setEditandoSaber(null);
    },
    onError: alFallar,
  });

  // Eliminar saber (DELETE /saberes/:id); con seguimientos/comision_saber
  // → 409 «recurso en uso» verbatim.
  const eliminarSaber = useMutation({
    mutationFn: async (saberId: number) => {
      const res = await apiFetch(`/saberes/${String(saberId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error(await leerDetalleProblema(res));
      }
    },
    onSuccess: () => alLograr('Saber eliminado.'),
    onError: alFallar,
  });

  function onCrearPrograma() {
    setAccionError(null);
    setAccionOk(null);
    if (comision === undefined) {
      return; // sin contexto de comisión no hay programa que crear
    }
    crearPrograma.mutate({
      materiaId: comision.materia.id,
      divisionId: comision.division.id,
      cicloLectivoId: comision.cicloLectivo.id,
    });
  }

  function onAdjuntarBloque(e: FormEvent<HTMLFormElement>, programaId: number) {
    e.preventDefault();
    setAccionError(null);
    setAccionOk(null);
    if (bloqueAdjunto === '') {
      setAccionError('Elegí un bloque de contenidos para habilitar.');
      return;
    }
    adjuntarBloque.mutate({ programaId, bloqueContenidoId: Number(bloqueAdjunto) });
  }

  function onCrearUnidad() {
    setAccionError(null);
    setAccionOk(null);
    // S5: el bloque es obligatorio pero SIN preselección — se niega sin
    // elección explícita del usuario.
    if (unidadBloque === '') {
      setAccionError('Elegí el bloque al que pertenece la unidad (es obligatorio).');
      return;
    }
    const nombre = unidadNombre.trim();
    if (nombre === '') {
      setAccionError('El nombre de la unidad es obligatorio.');
      return;
    }
    const letra = unidadLetra.trim();
    crearUnidad.mutate({
      programaBloqueId: Number(unidadBloque),
      nombre,
      ...(letra !== '' ? { letraJerarquia: letra } : {}),
    });
    // Solo se limpian nombre/letra: el bloque elegido lo mantiene el
    // usuario (nunca lo completa el código).
    setUnidadNombre('');
    setUnidadLetra('');
  }

  function onCrearTema(unidadId: number) {
    setAccionError(null);
    setAccionOk(null);
    const nombre = (temaNombre[unidadId] ?? '').trim();
    if (nombre === '') {
      setAccionError('El nombre del tema es obligatorio.');
      return;
    }
    crearTema.mutate({ unidadId, nombre });
    setTemaNombre((prev) => ({ ...prev, [unidadId]: '' }));
  }

  function onCrearSaber(unidadId: number, programaId: number) {
    setAccionError(null);
    setAccionOk(null);
    const texto = (saberTexto[unidadId] ?? '').trim();
    if (texto === '') {
      setAccionError('El texto del saber es obligatorio.');
      return;
    }
    crearSaber.mutate({
      programaId,
      texto,
      nodalMinimo: saberNodal[unidadId] ?? false,
      temaIds: saberTemas[unidadId] ?? [],
    });
    setSaberTexto((prev) => ({ ...prev, [unidadId]: '' }));
    setSaberNodal((prev) => ({ ...prev, [unidadId]: false }));
    setSaberTemas((prev) => ({ ...prev, [unidadId]: [] }));
  }

  /**
   * S1/S7 + S3: fila de un saber del programa — edición (texto + prioritario)
   * y borrado. El identificador estable se muestra solo lectura (inv. 10);
   * el distintivo visible es «⭐ Saber prioritario» (antes nodal mínimo).
   */
  function saberItem(s: SaberItem) {
    return editandoSaber === s.id ? (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setAccionError(null);
          setAccionOk(null);
          const texto = editTexto.trim();
          if (texto === '') {
            setAccionError('El texto del saber es obligatorio.');
            return;
          }
          editarSaber.mutate({
            saberId: s.id,
            texto,
            nodalMinimo: editNodal,
          });
        }}
      >
        <strong>{s.identificadorEstable}</strong> (identificador estable, no
        editable){' '}
        <input
          type="text"
          value={editTexto}
          onChange={(e) => setEditTexto(e.target.value)}
          size={32}
          maxLength={2000}
          required
        />{' '}
        <label>
          <input
            type="checkbox"
            checked={editNodal}
            onChange={(e) => setEditNodal(e.target.checked)}
          />{' '}
          ⭐ saber prioritario
        </label>{' '}
        <button type="submit" disabled={editarSaber.isPending}>
          Guardar
        </button>{' '}
        <button type="button" onClick={() => setEditandoSaber(null)}>
          Cancelar
        </button>
      </form>
    ) : (
      <>
        <strong>{s.identificadorEstable}</strong> — {s.texto}{' '}
        {s.prioritario && <em>⭐ Saber prioritario</em>}{' '}
        <span style={{ color: '#777' }}>(rev. {String(s.revisionActual)})</span>{' '}
        <button
          type="button"
          onClick={() => {
            setAccionError(null);
            setAccionOk(null);
            setEditandoSaber(s.id);
            setEditTexto(s.texto);
            setEditNodal(s.nodalMinimo);
          }}
        >
          Editar
        </button>{' '}
        <button
          type="button"
          disabled={eliminarSaber.isPending}
          onClick={() => {
            setAccionError(null);
            setAccionOk(null);
            eliminarSaber.mutate(s.id);
          }}
        >
          Eliminar
        </button>
      </>
    );
  }

  // S2 (config-materias-ajustes): el encabezado muestra SOLO lo que se
  // edita — materia + curso y división destacados, SIN área.
  const titulo =
    comision !== undefined ? comision.materia.nombre : `Comisión ${idParam}`;

  const bloques = programa.data?.bloques ?? [];
  const adjuntados = new Set(bloques.map((b) => b.codigo));
  const disponibles = (bloquesCatalogo.data ?? []).filter(
    (b) => !adjuntados.has(b.codigo),
  );

  return (
    <div style={{ fontFamily: 'system-ui', padding: '2rem', maxWidth: 720 }}>
      <h1>Configuración de materias</h1>
      <p>
        <Link to="/materias">← Mis materias</Link>
      </p>
      <h2 style={{ marginBottom: '0.25rem' }}>{titulo}</h2>
      {comision !== undefined && (
        <p style={{ fontSize: '1.1rem', margin: '0.25rem 0 0.5rem' }}>
          <strong>
            Curso {String(comision.curso.numero)}.º · División {comision.division.nombre}
          </strong>
        </p>
      )}

      {programa.isPending ? (
        <p>Cargando el programa de la materia…</p>
      ) : programa.isError ? (
        <p role="alert" style={{ color: '#b00020' }}>
          {programa.error.message}
        </p>
      ) : programa.data === null ? (
        <p>
          Iniciá sesión como docente de esta comisión:{' '}
          <Link to="/login">Entrar</Link>
        </p>
      ) : programa.data.programa === null ? (
        comision === undefined ? (
          <p style={{ color: '#777' }}>
            Sin programa cargado para esta materia y año.
          </p>
        ) : (
          <section>
            <p>
              Todavía no hay programa anual para esta división (cada división
              tiene su propio programa: lo que creás en una división no se
              espeja en las otras).
            </p>
            {(programa.data.importables ?? []).map((imp, indice) => (
              <p key={imp.comisionId} style={{ margin: '0.35rem 0' }}>
                <button
                  type="button"
                  onClick={() => {
                    setAccionError(null);
                    setAccionOk(null);
                    importarPrograma.mutate(imp.comisionId);
                  }}
                  disabled={importarPrograma.isPending}
                  style={indice === 0 ? { fontWeight: 'bold' } : undefined}
                >
                  {importarPrograma.isPending
                    ? 'Importando…'
                    : `Importar programa de ${imp.divisionNombre}`}
                </button>{' '}
                <small>
                  (curso {String(imp.cursoNumero)}.º · ciclo{' '}
                  {String(comision.cicloLectivo.anio)})
                </small>
              </p>
            ))}
            <button
              type="button"
              onClick={onCrearPrograma}
              disabled={crearPrograma.isPending}
            >
              {crearPrograma.isPending ? 'Creando…' : 'Crear programa vacío'}
            </button>
          </section>
        )
      ) : (
        <div>
          <p style={{ color: '#555' }}>
            Programa anual {String(programa.data.programa.id)} (materia +
            división + ciclo lectivo: propio de esta división, no compartido
            con las demás del año).
          </p>

          {comision !== undefined && (
            <section>
              <h3>Adjuntar bloque de contenidos</h3>
              {bloquesCatalogo.isError ? (
                <p role="alert" style={{ color: '#b00020' }}>
                  {bloquesCatalogo.error.message}
                </p>
              ) : disponibles.length === 0 ? (
                <p style={{ color: '#777' }}>
                  No quedan bloques del ciclo lectivo{' '}
                  {String(comision.cicloLectivo.anio)} sin adjuntar (los crea
                  Preceptoría en «Bloques de contenidos»).
                </p>
              ) : (
                <form onSubmit={(e) => onAdjuntarBloque(e, programa.data?.programa?.id ?? 0)}>
                  <label>
                    Bloque (catálogo de Preceptoría, ciclo{' '}
                    {String(comision.cicloLectivo.anio)})
                    <br />
                    <select
                      value={bloqueAdjunto}
                      onChange={(e) => setBloqueAdjunto(e.target.value)}
                    >
                      <option value="">elegí un bloque…</option>
                      {disponibles.map((b) => (
                        <option key={b.id} value={String(b.id)}>
                          {b.codigo} — {b.nombre} (
                          {b.cuatrimestre === 1
                            ? '1.er cuatrimestre'
                            : '2.º cuatrimestre'}
                          , ciclo {b.cicloFormativo})
                        </option>
                      ))}
                    </select>
                  </label>{' '}
                  <button type="submit" disabled={adjuntarBloque.isPending}>
                    {adjuntarBloque.isPending ? 'Habilitando…' : 'Habilitar'}
                  </button>
                </form>
              )}
            </section>
          )}

          {bloques.length > 0 && (
            <section style={{ marginTop: '1rem' }}>
              <h3>Nueva unidad</h3>
              <p style={{ color: '#555' }}>
                El bloque es obligatorio y no se preselecciona: elegilo vos.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onCrearUnidad();
                }}
              >
                <label>
                  Bloque
                  <br />
                  <select
                    value={unidadBloque}
                    onChange={(e) => setUnidadBloque(e.target.value)}
                    required
                  >
                    <option value="">elegí un bloque…</option>
                    {bloques.map((pb) => (
                      <option key={pb.id} value={String(pb.id)}>
                        {pb.codigo} — {pb.nombre}
                      </option>
                    ))}
                  </select>
                </label>{' '}
                <label>
                  Nombre de la unidad
                  <br />
                  <input
                    type="text"
                    placeholder="nombre de la unidad…"
                    value={unidadNombre}
                    onChange={(e) => setUnidadNombre(e.target.value)}
                    size={28}
                    maxLength={200}
                  />
                </label>{' '}
                <label>
                  Letra (opcional)
                  <br />
                  <input
                    type="text"
                    placeholder="letra"
                    value={unidadLetra}
                    onChange={(e) => setUnidadLetra(e.target.value)}
                    size={10}
                    maxLength={10}
                  />
                </label>{' '}
                <button type="submit" disabled={crearUnidad.isPending}>
                  Agregar unidad
                </button>
              </form>
            </section>
          )}

          {accionError !== null && (
            <p role="alert" style={{ color: '#b00020' }}>
              {accionError}
            </p>
          )}
          {accionOk !== null && <p style={{ color: '#0a7a0a' }}>{accionOk}</p>}

          {bloques.length === 0 ? (
            <p style={{ color: '#777' }}>
              Todavía no hay bloques habilitados en este programa.
            </p>
          ) : (
            bloques.map((pb) => (
              <section key={pb.id} style={{ marginTop: '1rem' }}>
                <h3 style={{ marginBottom: '0.25rem' }}>
                  {pb.codigo} — {pb.nombre} (
                  {pb.cuatrimestre === 1 ? '1.er cuatrimestre' : '2.º cuatrimestre'})
                </h3>
                {programaId !== null && (
                  <button
                    type="button"
                    disabled={quitarBloque.isPending}
                    onClick={() => {
                      setAccionError(null);
                      setAccionOk(null);
                      quitarBloque.mutate({
                        programaId,
                        programaBloqueId: pb.id,
                      });
                    }}
                  >
                    Quitar del programa
                  </button>
                )}
                {pb.unidades.length === 0 ? (
                  <p style={{ color: '#777' }}>Sin unidades todavía.</p>
                ) : (
                  <ul style={{ listStyle: 'none', paddingLeft: 0 }}>
                    {pb.unidades.map((u) => (
                      <li
                        key={u.id}
                        style={{
                          border: '1px solid #ddd',
                          padding: '0.5rem 1rem',
                          marginBottom: '0.5rem',
                        }}
                      >
                        {editandoUnidad === u.id ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              setAccionError(null);
                              setAccionOk(null);
                              const nombre = uEditNombre.trim();
                              if (nombre === '') {
                                setAccionError('El nombre de la unidad es obligatorio.');
                                return;
                              }
                              const letra = uEditLetra.trim();
                              actualizarUnidad.mutate({
                                unidadId: u.id,
                                nombre,
                                letraJerarquia: letra !== '' ? letra : null,
                              });
                            }}
                          >
                            <input
                              type="text"
                              value={uEditNombre}
                              onChange={(e) => setUEditNombre(e.target.value)}
                              size={28}
                              maxLength={200}
                              required
                            />{' '}
                            <input
                              type="text"
                              placeholder="letra"
                              value={uEditLetra}
                              onChange={(e) => setUEditLetra(e.target.value)}
                              size={10}
                              maxLength={10}
                            />{' '}
                            <button type="submit" disabled={actualizarUnidad.isPending}>
                              Guardar
                            </button>{' '}
                            <button type="button" onClick={() => setEditandoUnidad(null)}>
                              Cancelar
                            </button>
                          </form>
                        ) : (
                          <>
                            <strong>
                              {u.letraJerarquia !== null && u.letraJerarquia !== ''
                                ? `${u.letraJerarquia} — `
                                : ''}
                              {u.nombre}
                            </strong>{' '}
                            <button
                              type="button"
                              onClick={() => {
                                setAccionError(null);
                                setAccionOk(null);
                                setEditandoUnidad(u.id);
                                setUEditNombre(u.nombre);
                                setUEditLetra(u.letraJerarquia ?? '');
                              }}
                            >
                              Editar
                            </button>{' '}
                            <button
                              type="button"
                              disabled={eliminarUnidad.isPending}
                              onClick={() => {
                                setAccionError(null);
                                setAccionOk(null);
                                eliminarUnidad.mutate(u.id);
                              }}
                            >
                              Eliminar
                            </button>
                          </>
                        )}
                        {u.temas.length > 0 && (
                          <ul>
                            {u.temas.map((t) =>
                              editandoTema === t.id ? (
                                <li key={t.id}>
                                  <form
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      setAccionError(null);
                                      setAccionOk(null);
                                      const nombre = tEditNombre.trim();
                                      if (nombre === '') {
                                        setAccionError('El nombre del tema es obligatorio.');
                                        return;
                                      }
                                      const numero = tEditNumero.trim();
                                      actualizarTema.mutate({
                                        temaId: t.id,
                                        nombre,
                                        numeroJerarquia:
                                          numero !== '' && !Number.isNaN(Number(numero))
                                            ? Number(numero)
                                            : null,
                                      });
                                    }}
                                  >
                                    <input
                                      type="text"
                                      value={tEditNombre}
                                      onChange={(e) => setTEditNombre(e.target.value)}
                                      size={28}
                                      maxLength={200}
                                      required
                                    />{' '}
                                    <input
                                      type="text"
                                      placeholder="nº"
                                      value={tEditNumero}
                                      onChange={(e) => setTEditNumero(e.target.value)}
                                      size={4}
                                      maxLength={10}
                                    />{' '}
                                    <button type="submit" disabled={actualizarTema.isPending}>
                                      Guardar
                                    </button>{' '}
                                    <button type="button" onClick={() => setEditandoTema(null)}>
                                      Cancelar
                                    </button>
                                  </form>
                                </li>
                              ) : (
                                <li key={t.id}>
                                  {t.numeroJerarquia !== null
                                    ? `${String(t.numeroJerarquia)}. `
                                    : ''}
                                  {t.nombre}{' '}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAccionError(null);
                                      setAccionOk(null);
                                      setEditandoTema(t.id);
                                      setTEditNombre(t.nombre);
                                      setTEditNumero(
                                        t.numeroJerarquia !== null
                                          ? String(t.numeroJerarquia)
                                          : '',
                                      );
                                    }}
                                  >
                                    Editar
                                  </button>{' '}
                                  <button
                                    type="button"
                                    disabled={eliminarTema.isPending}
                                    onClick={() => {
                                      setAccionError(null);
                                      setAccionOk(null);
                                      eliminarTema.mutate(t.id);
                                    }}
                                  >
                                    Eliminar
                                  </button>
                                </li>
                              ),
                            )}
                          </ul>
                        )}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            onCrearTema(u.id);
                          }}
                        >
                          <input
                            type="text"
                            placeholder="nuevo tema…"
                            value={temaNombre[u.id] ?? ''}
                            onChange={(e) =>
                              setTemaNombre((prev) => ({
                                ...prev,
                                [u.id]: e.target.value,
                              }))
                            }
                            size={28}
                            maxLength={200}
                          />{' '}
                          <button type="submit" disabled={crearTema.isPending}>
                            Agregar tema
                          </button>
                        </form>
                        {/* S1/S7 (T4) + S1 de R2.1.1: saberes del
                            programa vinculados a los TEMAS de la unidad — un
                            saber puede aparecer bajo varios temas
                            (multi-vínculo); alta/edición/borrado con el
                            distintivo «⭐ Saber prioritario» (S3). */}
                        <div style={{ marginTop: '0.5rem' }}>
                          <strong>Saberes por tema</strong>
                          {saberes.isPending ? (
                            <p style={{ color: '#777', margin: '0.25rem 0' }}>
                              Cargando saberes…
                            </p>
                          ) : saberes.isError ? (
                            <p role="alert" style={{ color: '#b00020', margin: '0.25rem 0' }}>
                              {saberes.error.message}
                            </p>
                          ) : (
                            <>
                              {u.temas.map((t) => {
                                const delTema = saberesPorTema.get(t.id) ?? [];
                                return (
                                  <div key={t.id} style={{ marginTop: '0.35rem' }}>
                                    <em>{t.nombre}</em>
                                    {delTema.length === 0 ? (
                                      <p style={{ color: '#777', margin: '0.15rem 0' }}>
                                        Sin saberes en este tema.
                                      </p>
                                    ) : (
                                      <ul style={{ margin: '0.15rem 0' }}>
                                        {delTema.map((s) => (
                                          <li key={s.id}>{saberItem(s)}</li>
                                        ))}
                                      </ul>
                                    )}
                                  </div>
                                );
                              })}
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  if (programaId === null) {
                                    return;
                                  }
                                  onCrearSaber(u.id, programaId);
                                }}
                              >
                                <input
                                  type="text"
                                  placeholder="nuevo saber…"
                                  value={saberTexto[u.id] ?? ''}
                                  onChange={(e) =>
                                    setSaberTexto((prev) => ({
                                      ...prev,
                                      [u.id]: e.target.value,
                                    }))
                                  }
                                  size={32}
                                  maxLength={2000}
                                />{' '}
                                <label>
                                  <input
                                    type="checkbox"
                                    checked={saberNodal[u.id] ?? false}
                                    onChange={(e) =>
                                      setSaberNodal((prev) => ({
                                        ...prev,
                                        [u.id]: e.target.checked,
                                      }))
                                    }
                                  />{' '}
                                  ⭐ saber prioritario
                                </label>{' '}
                                {u.temas.length > 0 && (
                                  <fieldset
                                    style={{
                                      border: '1px solid #ccc',
                                      padding: '0.35rem 0.75rem',
                                      margin: '0.35rem 0',
                                    }}
                                  >
                                    <legend>
                                      Temas a vincular (multi-selección; sin
                                      marcar = saber sin tema)
                                    </legend>
                                    {u.temas.map((t) => (
                                      <label key={t.id} style={{ display: 'block' }}>
                                        <input
                                          type="checkbox"
                                          checked={(saberTemas[u.id] ?? []).includes(t.id)}
                                          onChange={(e) =>
                                            setSaberTemas((prev) => ({
                                              ...prev,
                                              [u.id]: e.target.checked
                                                ? [...(prev[u.id] ?? []), t.id]
                                                : (prev[u.id] ?? []).filter(
                                                    (x) => x !== t.id,
                                                  ),
                                            }))
                                          }
                                        />{' '}
                                        {t.nombre}
                                      </label>
                                    ))}
                                  </fieldset>
                                )}{' '}
                                <button type="submit" disabled={crearSaber.isPending}>
                                  Agregar saber
                                </button>
                              </form>
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))
          )}

          {/* S1 (R2.1.1): saberes del programa SIN vínculo a ningún tema —
              lista plana a nivel programa (no cuelgan de una unidad). */}
          {programaId !== null && (
            <section style={{ marginTop: '1rem' }}>
              <h3>Saberes sin tema</h3>
              {saberes.isPending ? (
                <p style={{ color: '#777' }}>Cargando saberes…</p>
              ) : saberes.isError ? (
                <p role="alert" style={{ color: '#b00020' }}>
                  {saberes.error.message}
                </p>
              ) : saberesSinTema.length === 0 ? (
                <p style={{ color: '#777' }}>
                  Sin saberes sin tema: todos los saberes del programa están
                  vinculados a uno o más temas.
                </p>
              ) : (
                <ul style={{ margin: '0.25rem 0' }}>
                  {saberesSinTema.map((s) => (
                    <li key={s.id}>{saberItem(s)}</li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {programaId !== null && (
            <PropuestasSaberes
              programaId={programaId}
              bloques={bloques}
              saberes={saberes.data ?? null}
              saberesError={saberes.isError ? saberes.error.message : null}
            />
          )}
        </div>
      )}
    </div>
  );
}

/**
 * S6 (preceptoria-y-edicion): «Propuestas de saber» del programa — las
 * pendientes primero; cada una se resuelve desde acá (vincular un saber
 * existente del programa o crear el saber nuevo en una unidad).
 */
function PropuestasSaberes({
  programaId,
  bloques,
  saberes,
  saberesError,
}: {
  programaId: number;
  bloques: BloqueCatalogo[];
  saberes: SaberItem[] | null;
  saberesError: string | null;
}) {
  const queryClient = useQueryClient();

  const propuestas = useQuery({
    queryKey: ['programas', String(programaId), 'propuestas'],
    queryFn: async (): Promise<PropuestaItem[]> => {
      const res = await apiFetch(`/programas/${String(programaId)}/propuestas`);
      if (!res.ok) {
        // 403 solo el dueño del programa (o ADMIN) — detalle verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as PropuestaItem[];
    },
    retry: false,
  });

  const [resolviendo, setResolviendo] = useState<number | null>(null);
  const [rAccion, setRAccion] = useState<'vincular' | 'crear'>('vincular');
  const [rSaber, setRSaber] = useState('');
  const [rUnidad, setRUnidad] = useState('');
  const [rError, setRError] = useState<string | null>(null);
  const [rOk, setROk] = useState<string | null>(null);

  const resolver = useMutation({
    mutationFn: async (dto: {
      propuestaId: number;
      accion: 'vincular' | 'crear';
      saberId?: number;
      unidadId?: number;
    }) => {
      const res = await apiFetch(`/propuestas-saber/${String(dto.propuestaId)}/resolver`, {
        method: 'POST',
        body: JSON.stringify({
          accion: dto.accion,
          ...(dto.saberId !== undefined ? { saberId: dto.saberId } : {}),
          ...(dto.unidadId !== undefined ? { unidadId: dto.unidadId } : {}),
        }),
      });
      if (!res.ok) {
        // 409 ya resuelta / 422 saber o unidad de otro programa — verbatim.
        throw new Error(await leerDetalleProblema(res));
      }
      return (await res.json()) as { id: number; estadoRevision: string; saberId: number | null };
    },
    onSuccess: (p) => {
      setROk(`Propuesta ${String(p.id)} ${p.estadoRevision}.`);
      setRError(null);
      setResolviendo(null);
      queryClient.invalidateQueries({
        queryKey: ['programas', String(programaId), 'propuestas'],
      });
      queryClient.invalidateQueries({
        queryKey: ['programas', String(programaId), 'saberes'],
      });
    },
    onError: (err: Error) => {
      setRError(err.message);
      setROk(null);
    },
  });

  function onResolver(e: FormEvent<HTMLFormElement>, propuestaId: number) {
    e.preventDefault();
    setRError(null);
    setROk(null);
    if (rAccion === 'vincular') {
      if (rSaber === '') {
        setRError('Elegí el saber existente del programa para vincular.');
        return;
      }
      resolver.mutate({ propuestaId, accion: 'vincular', saberId: Number(rSaber) });
    } else {
      if (rUnidad === '') {
        setRError('Elegí la unidad del programa donde crear el saber.');
        return;
      }
      resolver.mutate({ propuestaId, accion: 'crear', unidadId: Number(rUnidad) });
    }
  }

  // Pendientes primero; dentro de cada grupo, orden de la API (por id).
  const ordenadas = [...(propuestas.data ?? [])].sort(
    (a, b) =>
      (a.estadoRevision === 'pendiente' ? 0 : 1) - (b.estadoRevision === 'pendiente' ? 0 : 1),
  );

  return (
    <section style={{ marginTop: '2rem' }}>
      <h3>Propuestas de saber</h3>
      <p style={{ color: '#555' }}>
        Las propuestas del libro de aula / Registros de este programa; las
        pendientes primero. Vincular une una existente; crear da de alta el
        saber nuevo en la unidad que elijas.
      </p>
      {propuestas.isPending ? (
        <p>Cargando propuestas…</p>
      ) : propuestas.isError ? (
        <p role="alert" style={{ color: '#b00020' }}>
          {propuestas.error.message}
        </p>
      ) : ordenadas.length === 0 ? (
        <p style={{ color: '#777' }}>Sin propuestas para este programa todavía.</p>
      ) : (
        <ul style={{ listStyle: 'none', paddingLeft: 0 }}>
          {ordenadas.map((p) => (
            <li
              key={p.id}
              style={{
                border: '1px solid #ddd',
                padding: '0.5rem 1rem',
                marginBottom: '0.5rem',
              }}
            >
              <strong>
                #{String(p.id)} {p.texto}
              </strong>
              <br />
              <span style={{ color: '#555' }}>
                {p.autor.apellido}, {p.autor.nombre} · origen {p.origen}
                {p.temaNombre !== null ? ` · tema: ${p.temaNombre}` : ''} ·{' '}
                {p.estadoRevision === 'pendiente'
                  ? 'PENDIENTE'
                  : `${p.estadoRevision}${
                      p.saberIdentificadorEstable !== null
                        ? ` → ${p.saberIdentificadorEstable}`
                        : ''
                    }`}
              </span>
              {p.estadoRevision === 'pendiente' &&
                (resolviendo === p.id ? (
                  <form
                    onSubmit={(e) => onResolver(e, p.id)}
                    style={{ marginTop: '0.5rem' }}
                  >
                    <label>
                      Acción
                      <br />
                      <select
                        value={rAccion}
                        onChange={(e) =>
                          setRAccion(e.target.value as 'vincular' | 'crear')
                        }
                      >
                        <option value="vincular">vincular saber existente</option>
                        <option value="crear">crear saber nuevo</option>
                      </select>
                    </label>{' '}
                    {rAccion === 'vincular' ? (
                      <label>
                        Saber del programa
                        <br />
                        <select value={rSaber} onChange={(e) => setRSaber(e.target.value)}>
                          <option value="">elegí…</option>
                          {(saberes ?? []).map((s) => (
                            <option key={s.id} value={String(s.id)}>
                              {s.identificadorEstable} —{' '}
                              {s.texto.length > 60 ? `${s.texto.slice(0, 60)}…` : s.texto}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <label>
                        Unidad destino
                        <br />
                        <select value={rUnidad} onChange={(e) => setRUnidad(e.target.value)}>
                          <option value="">elegí…</option>
                          {bloques.flatMap((pb) =>
                            pb.unidades.map((u) => (
                              <option key={u.id} value={String(u.id)}>
                                {pb.codigo} · {u.nombre}
                              </option>
                            )),
                          )}
                        </select>
                      </label>
                    )}{' '}
                    <button type="submit" disabled={resolver.isPending}>
                      {resolver.isPending ? 'Resolviendo…' : 'Resolver'}
                    </button>{' '}
                    <button type="button" onClick={() => setResolviendo(null)}>
                      Cancelar
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setRError(null);
                      setROk(null);
                      setResolviendo(p.id);
                      setRAccion('vincular');
                      setRSaber('');
                      setRUnidad('');
                    }}
                  >
                    Resolver…
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
      {saberesError !== null && (
        <p role="alert" style={{ color: '#b00020' }}>
          {saberesError}
        </p>
      )}
      {rError !== null && (
        <p role="alert" style={{ color: '#b00020' }}>
          {rError}
        </p>
      )}
      {rOk !== null && <p style={{ color: '#0a7a0a' }}>{rOk}</p>}
    </section>
  );
}
