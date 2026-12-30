/**
 * Cliente HTTP mínimo para la API (ADR 0016): la sesión vive SOLO en
 * cookies httpOnly (fatima-access / fatima-refresh); no se guarda nada
 * en localStorage/estado — `GET /auth/me` es la fuente de verdad.
 */

export interface UsuarioSesion {
  id: number;
  dni: string;
  nombre: string;
  apellido: string;
  rol: string;
  debeCambiarContrasena: boolean;
}

/** fetch contra la API vía el proxy de Vite (mismo origen en dev). */
export function apiFetch(ruta: string, init?: RequestInit): Promise<Response> {
  return fetch(`/api/v1${ruta}`, {
    ...init,
    credentials: 'include',
    ...(init?.body !== undefined
      ? { headers: { 'Content-Type': 'application/json', ...init?.headers } }
      : {}),
  });
}

/**
 * Lee el `detail` de una respuesta RFC 9457 problem+json de la API;
 * cae a un mensaje genérico si el cuerpo no es el esperado.
 */
export async function leerDetalleProblema(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: unknown };
    if (typeof body?.detail === 'string' && body.detail.length > 0) {
      return body.detail;
    }
  } catch {
    // cuerpo vacío o no-JSON
  }
  return `Error ${res.status} al llamar ${res.url}`;
}

/* ── Tipos de la API del curso (T4/S6) ───────────────────────────────── */

/** Envelope de listas paginadas offset (ADR 0014/S5). */
export interface Pagina<T> {
  data: T[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

/** Comisión asignada al docente (S3, GET /me/materias). */
export interface MateriaAsignada {
  id: number;
  materia: { id: number; nombre: string };
  area: { id: number; nombre: string };
  division: { id: number; nombre: string };
  curso: { id: number; numero: number };
  cicloLectivo: { id: number; anio: number };
}

/** Clase del libro de aula (S4, GET /comisiones/:id/clases). */
export interface ClaseItem {
  id: number;
  comisionId: number;
  divisionId: number;
  numero: number;
  fecha: string;
  duracionEfectiva: number | null;
  // S3: vínculo con el programa de la comisión (null si la clase no declara).
  programaBloqueId: number | null;
  unidadId: number | null;
  bloque: { id: number; codigo: string; nombre: string } | null;
  unidad: { id: number; nombre: string } | null;
  /** Etiquetas de temas de la clase (DER §3, columna Temas). */
  temas: Array<{ id: number; nombre: string; origen: string }>;
  actividadRealizada: string | null;
  observaciones: string | null;
  firma: boolean;
  firmaFecha: string | null;
  docenteId: number;
}

/** Fila de la toma de lista (S4, GET /clases/:id): una por matrícula vigente. */
export interface AsistenciaRow {
  matriculaId: number;
  alumno: { id: number; nombre: string; apellido: string };
  estado: { id: number; codigo: string; nombre: string } | null;
  corregidoPorId: number | null;
  corregidoEn: string | null;
  estadoAnteriorId: number | null;
}

/** Detalle de clase con su toma de lista completa. */
export interface DetalleClase {
  clase: ClaseItem;
  comision: MateriaAsignada | null;
  asistencia: AsistenciaRow[];
}

/** Matrícula vigente de la nómina (S2, GET /divisiones/:id/nomina). */
export interface RegistroNomina {
  id: number;
  legajoId: number;
  divisionId: number;
  vigenciaDesde: string;
  vigenciaHasta: string | null;
  alumno: { id: number; nombre: string; apellido: string };
}

/** Fecha ISO YYYY-MM-DD de HOY (para el default de «Abrir clase»). */
export function hoyISO(): string {
  const ahora = new Date();
  const mes = String(ahora.getMonth() + 1).padStart(2, '0');
  const dia = String(ahora.getDate()).padStart(2, '0');
  return `${String(ahora.getFullYear())}-${mes}-${dia}`;
}

/**
 * Estado del catálogo estado_asistencia (ADR 0007), servido por
 * GET /api/v1/estados-asistencia.
 */
export type EstadoAsistencia = {
  id: number;
  codigo: string;
  nombre: string;
  cuentaComoFalta: boolean;
  computoPendiente: boolean;
};

/* ── Tipos del programa (S1-S4, T3/T4) ───────────────────────────────── */

/** Bloque de contenidos del catálogo (S1, GET /bloques-contenido). */
export interface BloqueContenidoItem {
  id: number;
  cicloLectivoId: number;
  cicloFormativo: string;
  cuatrimestre: number;
  codigo: string;
  nombre: string;
}

/** Tema dentro de una unidad del programa (S4). */
export interface TemaCatalogo {
  id: number;
  nombre: string;
  numeroJerarquia: number | null;
}

/** Unidad de un bloque habilitado, con sus temas (S4, DER §6). */
export interface UnidadCatalogo {
  id: number;
  nombre: string;
  letraJerarquia: string | null;
  temas: TemaCatalogo[];
}

/** Bloque habilitado del programa de la comisión (S4, GET /comisiones/:id/programa). */
export interface BloqueCatalogo {
  id: number;
  codigo: string;
  nombre: string;
  cuatrimestre: number;
  unidades: UnidadCatalogo[];
}

/** Comisión de una división hermana (mismo materia+año+ciclo) con programa
 * cargado — fuente de «Importar programa de …» (S4 de config-materias-ajustes). */
export interface ProgramaImportable {
  comisionId: number;
  divisionId: number;
  divisionNombre: string;
  cursoNumero: number;
  programaId: number;
}

/** Catálogo de programa de una comisión (S4): selects dependientes del libro de aula.
 * importables (S4 de config-materias-ajustes): hermanas con programa cuando
 * esta comisión no tiene el suyo; vacío en el resto. */
export interface ProgramaComision {
  programa: { id: number } | null;
  bloques: BloqueCatalogo[];
  importables: ProgramaImportable[];
}

/** Programa anual por materia+división+ciclo (S3 de config-materias-ajustes;
 * supera el ADR 0011 de programa compartido por año). */
export interface ProgramaAnualItem {
  id: number;
  materiaId: number;
  divisionId: number;
  cursoId: number;
  cicloLectivoId: number;
  versionReferencia: string | null;
  confirmado: boolean;
}

/** Jerarquía programa_bloque → unidad → tema del detalle (S2, GET /programas/:id). */
export interface DetallePrograma {
  programa: ProgramaAnualItem;
  bloques: Array<{
    id: number;
    orden: number;
    bloqueContenido: BloqueContenidoItem;
    unidades: Array<{
      id: number;
      nombre: string;
      letraJerarquia: string | null;
      orden: number;
      temas: Array<{ id: number; nombre: string; numeroJerarquia: number | null; orden: number }>;
    }>;
  }>;
}

/** Catálogos de estructura para los selects de configuración (S1). */
export interface CicloLectivoItem {
  id: number;
  anio: number;
  estado: string;
}
export interface MateriaItem {
  id: number;
  areaId: number;
  nombre: string;
}
export interface CursoItem {
  id: number;
  cicloFormativoId: number;
  numero: number;
}

/* ── Tipos de asignaciones y horarios (preceptoria-y-edicion S3) ──────── */

/** Usuario activo del listado por rol (GET /usuarios?rol=…). */
export interface UsuarioItem {
  id: number;
  dni: string;
  nombre: string;
  apellido: string;
  rol: string;
  activo: boolean;
}

/** División del catálogo (GET /divisiones) con su contexto legible. */
export interface DivisionItem {
  id: number;
  cursoId: number;
  turnoId: number;
  nombre: string;
  curso: { id: number; numero: number };
  cicloFormativo: { id: number; nombre: string };
  turno: { id: number; nombre: string };
  cicloLectivo: { id: number; anio: number };
}

/** Etiqueta legible de una división: curso, división, ciclo formativo y año. */
export function etiquetaDivision(d: DivisionItem): string {
  return `Curso ${String(d.curso.numero)}.º · División ${d.nombre} · ${d.cicloFormativo.nombre} · Ciclo ${String(d.cicloLectivo.anio)}`;
}

/** Comisión con materia y división unidas (GET /comisiones, S3). */
export interface ComisionItem {
  id: number;
  materiaId: number;
  divisionId: number;
  materia: { id: number; nombre: string };
  division: {
    id: number;
    nombre: string;
    curso: { id: number; numero: number };
    cicloFormativo: { id: number; nombre: string };
    cicloLectivo: { id: number; anio: number };
  };
}

/** Asignación docente (GET /asignaciones-docente?comisionId=…, S3). */
export interface AsignacionDocenteItem {
  id: number;
  usuarioId: number;
  comisionId: number;
  vigenciaDesde: string;
  vigenciaHasta: string | null;
}

/** Bloque horario de una división (GET/POST /bloques-horario, S3). */
export interface BloqueHorarioItem {
  id: number;
  divisionId: number;
  diaSemana: number;
  horaInicio: string;
  duracionMinutos: number;
}

/** Asignación horaria de una comisión (GET /comisiones/:id/asignaciones-horario). */
export interface AsignacionHorariaItem {
  id: number;
  bloqueHorarioId: number;
  comisionId: number;
  divisionId: number;
  vigenciaDesde: string;
  vigenciaHasta: string | null;
  bloque: {
    id: number;
    diaSemana: number;
    horaInicio: string;
    duracionMinutos: number;
  };
}

/** Propuesta de saber del programa (GET /programas/:id/propuestas, S6). */
export interface PropuestaItem {
  id: number;
  texto: string;
  origen: string;
  estadoRevision: string;
  autor: { id: number; nombre: string; apellido: string };
  temaId: number | null;
  temaNombre: string | null;
  saberId: number | null;
  saberIdentificadorEstable: string | null;
  createdAt: string;
}

/* ── Tipos de saberes y trayectoria (T1/T2/T4; S1/S3/S4 de R2.1.1) ─── */

/** Tema vinculado a un saber vía tema_saber (S1 de R2.1.1). */
export interface TemaRef {
  id: number;
  nombre: string;
}

/**
 * Saber del catálogo del programa (S1, GET /programas/:id/saberes): el
 * saber pertenece al PROGRAMA y se vincula a uno o más temas (temas[]);
 * `prioritario` es el alias visible de nodalMinimo (S3).
 */
export interface SaberItem {
  id: number;
  identificadorEstable: string;
  texto: string;
  nodalMinimo: boolean;
  /** Alias de nodalMinimo (S3: «saber prioritario»). */
  prioritario: boolean;
  revisionActual: number;
  temas: TemaRef[];
}

/** Saber del catálogo de la comisión (T1, GET /comisiones/:id/saberes). */
export interface SaberComisionItem {
  id: number;
  comisionSaberId: number;
  identificadorEstable: string;
  texto: string;
  nodalMinimo: boolean;
  /** Alias de nodalMinimo (S3: «saber prioritario»). */
  prioritario: boolean;
  revisionActual: number;
}

/**
 * Catálogo de saberes de la comisión (S1 de R2.1.1):
 * bloques → unidades → TEMAS → saberes, + lista plana sinTema con los
 * saberes sin vínculo a ningún tema.
 */
export interface CatalogoSaberesComision {
  comisionId: number;
  programa: { id: number } | null;
  bloques: Array<{
    id: number;
    codigo: string;
    nombre: string;
    cuatrimestre: number;
    unidades: Array<{
      id: number;
      nombre: string;
      letraJerarquia: string | null;
      orden: number;
      temas: Array<{
        id: number;
        nombre: string;
        numeroJerarquia: number | null;
        orden: number;
        saberes: SaberComisionItem[];
      }>;
    }>;
  }>;
  /** Saberes del catálogo sin vínculo a ningún tema (S1). */
  sinTema: SaberComisionItem[];
}

/** Estados del seguimiento (S5, enum estado_seguimiento). */
export type EstadoSeguimiento = 'apropiado' | 'pendiente' | 'sin_evaluar';

/** Seguimiento registrado (S5, POST /comisiones/:id/seguimiento). */
export interface SeguimientoRegistrado {
  id: number;
  matriculaId: number;
  comisionSaberId: number;
  estado: EstadoSeguimiento;
  fecha: string;
  docenteId: number;
  vigente: boolean;
  evidenciaId: number | null;
}

/** Saber del formulario de trayectorias (S3/S4, GET .../trayectoria/:m). */
export interface SaberTrayectoria {
  id: number;
  comisionSaberId: number;
  identificadorEstable: string;
  texto: string;
  nodalMinimo: boolean;
  /** Alias de nodalMinimo (S3: «saber prioritario»). */
  prioritario: boolean;
  /** null = sin registro (el formulario lo trata como sin evaluar). */
  estado: EstadoSeguimiento | null;
  ultimaFecha: string | null;
  ultimoDocenteId: number | null;
}

/**
 * Vista de trayectoria por matrícula (S3/S4): siempre acumulado, agrupada
 * por bloque → unidad → TEMA → saberes (+ lista sinTema, S1 de R2.1.1).
 */
export interface Trayectoria {
  comisionId: number;
  matriculaId: number;
  bloques: Array<{
    id: number;
    codigo: string;
    nombre: string;
    cuatrimestre: number;
    unidades: Array<{
      id: number;
      nombre: string;
      letraJerarquia: string | null;
      orden: number;
      temas: Array<{
        id: number;
        nombre: string;
        numeroJerarquia: number | null;
        orden: number;
        saberes: SaberTrayectoria[];
      }>;
    }>;
  }>;
  /** Saberes sin vínculo a ningún tema (S1 de R2.1.1). */
  sinTema: SaberTrayectoria[];
  /** S4: adeudados = pendiente + sin evaluar (+ sin registro), por saber
   * DISTINTO; prioritariosAdeudados es alias de nodalesAdeudados (S3). */
  resumen: {
    apropiados: number;
    adeudados: number;
    nodalesAdeudados: number;
    prioritariosAdeudados: number;
  };
}

/* ── Tipos de registros: la planilla de evaluación (T2, S1-S5) ───────── */

/** Tag de saber de una columna (columna_saber → comision_saber → saber). */
export interface SaberTagColumna {
  comisionSaberId: number;
  identificadorEstable: string;
  texto: string;
}

/**
 * S1 (CB1): columna de evaluación de la comisión — encabezado, fecha,
 * hora opcional (S4), bloque del programa y tags de saberes. El
 * identificador 'E000x' lo genera la API y nunca cambia. unidades/temas
 * (S4): los contenidos evaluados, derivados de los saberes taggeados.
 */
export interface ColumnaItem {
  id: number;
  comisionId: number;
  identificadorEstable: string;
  encabezado: string;
  fecha: string;
  /** S4: hora del examen 'HH:MM:SS' (null = sin hora). */
  hora: string | null;
  programaBloqueId: number;
  bloque: { codigo: string; nombre: string } | null;
  orden: number;
  /** S4: unidades/temas evaluados derivados de los saberes taggeados. */
  unidades: Array<{ id: number; nombre: string }>;
  temas: Array<{ id: number; nombre: string; unidadId: number }>;
  saberes: SaberTagColumna[];
}

/**
 * S2/S4: celda de la planilla — valor vigente (código del catálogo
 * valor_nota) + estado por saber taggeado con etiqueta visible.
 * Con ?soloPendientes=true cada celda trae SOLO los saberes adeudados
 * (recuperatorios, «1.4» del documento).
 */
export interface CeldaMatriz {
  columnaId: number;
  valor: string | null;
  tipoValor: string | null;
  saberes: Array<{
    comisionSaberId: number;
    identificadorEstable: string;
    texto: string;
    estado: EstadoSeguimiento;
    fecha: string | null;
  }>;
}

/** S2 (DER §4): la matriz — columnas y filas por matrícula vigente. */
export interface MatrizRegistros {
  comisionId: number;
  columnas: ColumnaItem[];
  filas: Array<{
    matriculaId: number;
    alumno: { nombre: string; apellido: string };
    celdas: CeldaMatriz[];
  }>;
}

/** S3: respuesta del guardado de una celda (POST .../registros). */
export interface CeldaGuardada {
  columnaId: number;
  matriculaId: number;
  registroId: number;
  valor: string;
  tipoValor: string;
  revision: boolean;
  saberes: Array<{
    comisionSaberId: number;
    estado: EstadoSeguimiento;
    fecha: string;
    evidenciaId: number | null;
  }>;
}

/**
 * S4: valor del catálogo valor_nota (GET /valores-nota, T2/S2 de
 * R2.1.1) — el SELECT de la celda muestra código + nombre; los inactivos
 * no se ofrecen para nuevos guardados.
 */
export interface ValorNotaItem {
  id: number;
  codigo: string;
  nombre: string;
  equivalenciaNumerica: number | null;
  orden: number;
  activo: boolean;
  configurable: boolean;
}

/** Valor aceptado por el guardado de celda: un código del catálogo. */
export type ValorNota = string;

/* ── Tipos de cierres (T4, S5 de flujo-docente-r211) ──────────────────── */

/**
 * S5: instancia de corte del ciclo lectivo (corte_informe). tipo:
 * 'conceptual' (informe cualitativo), 'cuatrimestral' (cierre con nota) o
 * 'final' (período complementario, la 5.ª instancia que crea Preceptoría).
 */
export interface CorteItem {
  id: number;
  cicloLectivoId: number;
  numero: number;
  tipo: 'conceptual' | 'cuatrimestral' | 'final';
}

/** Etiqueta visible del tipo de corte (S5, tabla 1 del documento). */
export function etiquetaCorte(corte: { numero: number; tipo: CorteItem['tipo'] }): string {
  switch (corte.tipo) {
    case 'conceptual':
      return `${corte.numero}.er/2.º informe cualitativo (n.º ${String(corte.numero)})`;
    case 'cuatrimestral':
      return `Cierre ${corte.numero === 2 ? 'del 1.er' : 'del 2.º'} cuatrimestre (n.º ${String(corte.numero)})`;
    default:
      return `Período complementario (n.º ${String(corte.numero)})`;
  }
}

/** Exigido de un corte (S3/L2): comision_saber de la comisión. */
export interface ExigidoItem {
  comisionSaberId: number;
  identificadorEstable: string;
  texto: string;
  prioritario: boolean;
}

/** Corte de la comisión con sus exigidos resueltos (GET /comisiones/:id/cortes). */
export interface CorteComisionItem extends CorteItem {
  exigidos: ExigidoItem[];
  comunes: number;
  prioritarios: number;
}

export interface CortesComision {
  comisionId: number;
  cicloLectivoId: number;
  cortes: CorteComisionItem[];
}

/** Exigido de una fila del borrador con su estado vigente (S5). */
export interface ExigidoFila extends ExigidoItem {
  /** null = sin registro (se muestra como Sin evaluar). */
  estado: EstadoSeguimiento | null;
  seguimientoId: number | null;
}

/** Fila del borrador del corte: una por matrícula vigente (S5, doc §2). */
export interface FilaBorrador {
  informeId: number;
  matriculaId: number;
  alumno: { id: number; nombre: string; apellido: string };
  valoracion: string | null;
  comentarios: string | null;
  /** 'borrador' | 'por_revisar' | 'confirmado'. */
  estado: string;
  porRevisar: boolean;
  fechaCierre: string | null;
  docenteId: number;
  exigidos: ExigidoFila[];
}

export interface BorradorCorte {
  comisionId: number;
  corteId: number;
  corte: { numero: number; tipo: CorteItem['tipo'] };
  filas: FilaBorrador[];
}

/** Informe de trayectoria (PATCH /informes/:id). */
export interface InformeItem {
  id: number;
  matriculaId: number;
  comisionId: number;
  corteId: number;
  tipo: CorteItem['tipo'];
  estado: string;
  valoracion: string | null;
  comentarios: string | null;
  docenteId: number;
  fechaCierre: string | null;
  publicado: boolean;
}

/** Versión guardada del informe (GET /informes/:id/versiones, S1/S2/S4). */
export interface VersionInformeItem {
  nro: number;
  /** 'borrador' (generación) | 'edicion' (docente o Preceptoría) | 'envio'. */
  origen: 'borrador' | 'edicion' | 'envio';
  autorId: number;
  autorNombre: string;
  /** Rol del autor: distingue «Edición» de «Edición Preceptoría» (S1). */
  autorRol: string;
  fecha: string;
  valoracion: string | null;
  comentarios: string | null;
}

export interface VersionesInforme {
  informeId: number;
  versiones: VersionInformeItem[];
}

/** Cierre confirmado del registro de Preceptoría (GET /preceptoria/cierres). */
export interface CierreGrupoItem {
  comisionId: number;
  comision: { id: number; materia: string; division: string };
  corteId: number;
  corte: { numero: number; tipo: CorteItem['tipo'] };
  filas: Array<{
    informeId: number;
    matriculaId: number;
    alumno: { nombre: string; apellido: string };
    valoracion: string | null;
    comentarios: string | null;
    fechaCierre: string | null;
    /** Siempre 'confirmado' (la vista filtra por ese estado, S3). */
    estado: string;
    docenteId: number;
    /** Docente de la comisión que pasó el informe (S3: sin exigidos). */
    docenteNombre: string;
  }>;
  total: number;
}

export interface CierresPreceptoria {
  cicloLectivoId: number | null;
  cierres: CierreGrupoItem[];
}
