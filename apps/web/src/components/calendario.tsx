import { useEffect, useState, type CSSProperties } from 'react';

/**
 * S6 (flujo-docente-r211): utilidades y componentes de calendario
 * compartidos por el inicio del docente (a: reloj + mini-calendario
 * institucional) y la pantalla del curso (b: calendario semanal compacto;
 * c: el libro mensual usa diaISODe/fechaISODe/MESES/celdasMes desde la
 * ruta). Semanas ISO: 1 (lunes) … 7 (domingo) — el mismo convenio del
 * CHECK bloque_horario (asignaciones.tsx, horario.dto.ts).
 */

/** Días ISO 1 (lunes) a 7 (domingo) — espejo del CHECK de bloque_horario. */
export const DIAS_LARGOS = [
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
  'domingo',
] as const;

/** Encabezados cortos de las columnas Lun-Dom (ISO 1..7). */
export const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

/** Meses 0 (enero) a 11 (diciembre) — Date.getMonth(). */
export const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

/** 'enero' → 'Enero'. */
export function capitalizar(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Día ISO de una fecha: 1 (lunes) … 7 (domingo). */
export function diaISODe(f: Date): number {
  return ((f.getDay() + 6) % 7) + 1;
}

/** Fecha local 'YYYY-MM-DD' (sin UTC: no corre el día por zona horaria). */
export function fechaISODe(f: Date): string {
  const mes = String(f.getMonth() + 1).padStart(2, '0');
  const dia = String(f.getDate()).padStart(2, '0');
  return `${String(f.getFullYear())}-${mes}-${dia}`;
}

/** '08:00:00' → '08:00' (la columna time de Postgres llega HH:MM:SS). */
export function horaCorta(hora: string): string {
  return hora.slice(0, 5);
}

/** Minutos desde 00:00 de un 'HH:MM' o 'HH:MM:SS'. */
function minutosDe(hora: string): number {
  const partes = hora.split(':');
  return Number(partes[0] ?? '0') * 60 + Number(partes[1] ?? '0');
}

/** Bloque horario plano de la comisión (S6 b): día ISO + inicio + duración. */
export interface BloqueDia {
  diaSemana: number;
  horaInicio: string;
  duracionMinutos: number;
}

/**
 * S6 (b): próxima clase desde `ahora` — cálculo de cliente sobre el horario
 * semanal de la comisión. Recorre los próximos 7 días y devuelve el primer
 * bloque cuyo fin todavía no pasó (una clase en curso sigue siendo el
 * bloque vigente); null si no hay horario.
 */
export function proximaClase(bloques: BloqueDia[], ahora: Date): BloqueDia | null {
  if (bloques.length === 0) {
    return null;
  }
  const porDia = new Map<number, BloqueDia[]>();
  for (const b of bloques) {
    const lista = porDia.get(b.diaSemana) ?? [];
    lista.push(b);
    porDia.set(b.diaSemana, lista);
  }
  for (const lista of porDia.values()) {
    lista.sort((a, b) => minutosDe(a.horaInicio) - minutosDe(b.horaInicio));
  }
  const hoy = diaISODe(ahora);
  const minutosAhora = ahora.getHours() * 60 + ahora.getMinutes();
  for (let i = 0; i < 7; i += 1) {
    const dia = ((hoy - 1 + i) % 7) + 1;
    const lista = porDia.get(dia);
    if (lista === undefined) {
      continue;
    }
    const bloque = lista.find(
      (x) => i > 0 || minutosDe(x.horaInicio) + x.duracionMinutos > minutosAhora,
    );
    if (bloque !== undefined) {
      return bloque;
    }
  }
  return null;
}

/**
 * S6 (a): fecha y hora del reloj institucional — reloj del cliente que se
 * actualiza cada minuto (sin librerías). Se re-renderiza entero porque el
 * header lo muestra como una línea.
 */
export function Reloj() {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const hh = String(ahora.getHours()).padStart(2, '0');
  const mm = String(ahora.getMinutes()).padStart(2, '0');
  return (
    <p style={{ margin: '0.25rem 0' }}>
      {DIAS_LARGOS[diaISODe(ahora) - 1]} {String(ahora.getDate())} de{' '}
      {MESES[ahora.getMonth()]} de {String(ahora.getFullYear())} · {hh}:{mm}
    </p>
  );
}

const estiloCeldaMini: CSSProperties = {
  border: '1px solid #bbb',
  padding: '0.1rem 0.3rem',
  textAlign: 'center',
  fontSize: '0.75rem',
};

/**
 * S6 (a): mini-calendario del mes actual — grilla simple Lun-Dom con el día
 * de hoy resaltado (sin librerías). Solo informativo: no tiene clic.
 */
export function MiniCalendario() {
  // El mes se fija al montar (cambia de mes solo al re-entrar; suficiente
  // para un almanaque de encabezado).
  const [ahora] = useState(() => new Date());
  const hoyISO = fechaISODe(ahora);
  const celdas = celdasDelMes(ahora.getFullYear(), ahora.getMonth());
  return (
    <div aria-label={`Mini-calendario de ${MESES[ahora.getMonth()]}`}>
      <strong style={{ display: 'block', textAlign: 'center', marginBottom: '0.25rem' }}>
        {capitalizar(MESES[ahora.getMonth()] ?? '')} {String(ahora.getFullYear())}
      </strong>
      <table style={{ borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {DIAS_CORTOS.map((d) => (
              <th key={d} style={{ ...estiloCeldaMini, background: '#eee' }}>
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {semanasDe(celdas).map((fila, i) => (
            <tr key={i}>
              {fila.map((fecha, j) =>
                fecha === null ? (
                  <td key={j} style={{ ...estiloCeldaMini, borderBottom: 'none' }} />
                ) : (
                  <td
                    key={j}
                    style={
                      fechaISODe(fecha) === hoyISO
                        ? { ...estiloCeldaMini, background: '#d9f2d9', fontWeight: 'bold' }
                        : estiloCeldaMini
                    }
                  >
                    {String(fecha.getDate())}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Celdas de un mes (0-11) alineadas a semanas ISO: celdas nulas de relleno
 * antes del primer día (y al final hasta cerrar la semana). La comparten el
 * mini-calendario (a) y el libro mensual (c).
 */
export function celdasDelMes(anio: number, mes: number): Array<Date | null> {
  const primer = new Date(anio, mes, 1);
  const offset = diaISODe(primer) - 1;
  const total = new Date(anio, mes + 1, 0).getDate();
  const celdas: Array<Date | null> = Array.from({ length: offset }, () => null);
  for (let dia = 1; dia <= total; dia += 1) {
    celdas.push(new Date(anio, mes, dia));
  }
  while (celdas.length % 7 !== 0) {
    celdas.push(null);
  }
  return celdas;
}

/** Celdas planas → filas de 7 (semanas Lun-Dom). */
export function semanasDe(celdas: Array<Date | null>): Array<Array<Date | null>> {
  const filas: Array<Array<Date | null>> = [];
  for (const celda of celdas) {
    let ultima = filas[filas.length - 1];
    if (ultima === undefined || ultima.length === 7) {
      ultima = [];
      filas.push(ultima);
    }
    ultima.push(celda);
  }
  return filas;
}

const estiloCeldaSemana: CSSProperties = {
  border: '1px solid #999',
  padding: '0.25rem 0.4rem',
  textAlign: 'left',
  verticalAlign: 'top',
};

/**
 * S6 (b): calendario semanal compacto de la comisión — 7 columnas (Lun-Dom)
 * con los bloques de asignaciones-horario de esa división («08:00 · 80′»),
 * el día actual resaltado y la línea «Próxima clase: …» calculada con
 * proximaClase. Sin horario → «Sin horario asignado».
 */
export function CalendarioSemanal({ bloques }: { bloques: BloqueDia[] }) {
  const [ahora] = useState(() => new Date());
  const hoy = diaISODe(ahora);
  const porDia = new Map<number, BloqueDia[]>();
  for (const b of bloques) {
    const lista = porDia.get(b.diaSemana) ?? [];
    lista.push(b);
    porDia.set(b.diaSemana, lista);
  }
  for (const lista of porDia.values()) {
    lista.sort((a, b) => minutosDe(a.horaInicio) - minutosDe(b.horaInicio));
  }
  const proxima = proximaClase(bloques, ahora);
  return (
    <div>
      <table style={{ borderCollapse: 'collapse', fontSize: '0.85rem' }}>
        <thead>
          <tr>
            {DIAS_CORTOS.map((nombre, i) => {
              const dia = i + 1;
              return (
                <th
                  key={nombre}
                  style={
                    dia === hoy
                      ? { ...estiloCeldaSemana, background: '#d9f2d9' }
                      : { ...estiloCeldaSemana, background: '#eee' }
                  }
                >
                  {nombre}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          <tr>
            {DIAS_CORTOS.map((_, i) => {
              const dia = i + 1;
              const lista = porDia.get(dia) ?? [];
              return (
                <td
                  key={dia}
                  style={
                    dia === hoy
                      ? { ...estiloCeldaSemana, background: '#d9f2d9', minWidth: '4.5rem' }
                      : { ...estiloCeldaSemana, minWidth: '4.5rem' }
                  }
                >
                  {lista.length === 0 ? (
                    <span style={{ color: '#aaa' }}>—</span>
                  ) : (
                    lista.map((b) => (
                      <div key={`${String(dia)}-${b.horaInicio}`}>
                        {horaCorta(b.horaInicio)} · {String(b.duracionMinutos)}′
                      </div>
                    ))
                  )}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
      <p style={{ margin: '0.5rem 0 0' }}>
        {proxima === null ? (
          'Sin horario asignado'
        ) : (
          <>
            Próxima clase: {DIAS_LARGOS[proxima.diaSemana - 1]} {horaCorta(proxima.horaInicio)}
          </>
        )}
      </p>
    </div>
  );
}
