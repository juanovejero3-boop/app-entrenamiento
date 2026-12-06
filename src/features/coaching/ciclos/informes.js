// Informes de seguimiento de un ciclo: el coach elige un rango de semanas (las semanas se cuentan desde 1), ve los
// números de esas semanas y sus notas, escribe una conclusión y lo genera. Al generarlo, lo que quedó sin marcar en
// esas semanas pasa a no entrenado / no hecho y se guarda una foto de los números (el PDF sale siempre de la foto).
// El informe de cierre es el mismo con todas las semanas del ciclo. Lógica pura: sin pantalla ni base.
import { cantidadDeSeries, serieDe, actualizarSerie } from '../alumno/registro.js';
import { nombreDelAlumno } from '../pdf/alumno.js';

const SEMANAS_POR_INFORME = 2;

/**
 * Qué semanas proponer para un informe nuevo: las 2 que siguen al último generado (o las primeras 2). Si ya se
 * informó todo el ciclo, propone el de cierre (todas las semanas).
 * @param {{ estado: string, desde: number, hasta: number }[]} informes
 * @param {number} totalSemanas
 */
export function semanasPropuestas(informes, totalSemanas) {
  const total = Math.max(1, totalSemanas);
  const generados = informes.filter((i) => i.estado === 'generado');
  const desde = generados.length ? Math.max(...generados.map((i) => i.hasta)) + 1 : 1;
  if (desde > total) return { desde: 1, hasta: total };
  return { desde, hasta: Math.min(total, desde + SEMANAS_POR_INFORME - 1) };
}

/** El plan con solo las semanas `desde`…`hasta`. */
export function planDeSemanas(plan, desde, hasta) {
  return { ...plan, weeks: plan.weeks.slice(desde - 1, hasta) };
}

/** 'Semanas 1 a 2' o 'Semana 3'. */
export const textoDeSemanas = (desde, hasta) => (desde === hasta ? `Semana ${desde}` : `Semanas ${desde} a ${hasta}`);

/** El día calendario (en UTC, para no correrse con el horario de verano) a `dias` de `fecha` (AAAA-MM-DD). */
function sumarDias(fecha, dias) {
  const [a, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}
const tieneFecha = (plan) => /^\d{4}-\d{2}-\d{2}$/.test(plan.startDate || '');
const ddmmaaaa = (iso) => iso.split('-').reverse().join('/');

/** Fechas de inicio y fin (dd/mm/aaaa) de esas semanas, o null si el plan no tiene fecha de inicio. */
export function rangoDeSemanas(plan, desde, hasta) {
  if (!tieneFecha(plan)) return null;
  return {
    inicio: ddmmaaaa(sumarDias(plan.startDate, (desde - 1) * 7)),
    fin: ddmmaaaa(sumarDias(plan.startDate, hasta * 7 - 1)),
  };
}

/** Los días de esas semanas, con el índice de su semana en el plan (desde 0). */
function diasDeSemanas(plan, desde, hasta) {
  return plan.weeks
    .slice(desde - 1, hasta)
    .flatMap((semana, i) => semana.days.map((dia) => ({ dia, semana, indice: desde - 1 + i })));
}
const ejerciciosDe = (dia) => dia.blocks.flatMap((b) => b.exercises);

/**
 * Las notas del coach de esas semanas, por semana y día (en el orden del plan); solo los días con notas.
 * @param {import('../repo/supabase.js').NotaDelCoach[]} notas  de la más vieja a la más nueva
 * @returns {{ semana: string, dias: { dia: string, notas: import('../repo/supabase.js').NotaDelCoach[] }[] }[]}
 */
export function notasDeSemanas(plan, notas, desde, hasta) {
  const grupos = [];
  for (const semana of plan.weeks.slice(desde - 1, hasta)) {
    const dias = semana.days
      .map((dia) => ({ dia: dia.name, notas: notas.filter((n) => n.diaId === dia.id) }))
      .filter((d) => d.notas.length);
    if (dias.length) grupos.push({ semana: semana.name, dias });
  }
  return grupos;
}

/**
 * Las observaciones que dejó el alumno en esas semanas, por semana y día (en el orden del plan); solo los días con
 * alguna. La de una superserie (clave ss:id1|id2…) va en el día y lugar de su primer ejercicio.
 * @param {Record<string, string>} [observaciones]  clave del ejercicio o de la superserie → texto
 * @returns {{ semana: string, dias: { dia: string, items: { titulo: string, nota: string }[] }[] }[]}
 */
export function observacionesDeSemanas(plan, observaciones = {}, desde, hasta) {
  const nombres = new Map(plan.weeks.flatMap((s) => s.days.flatMap((d) => ejerciciosDe(d).map((e) => [e.id, e.name]))));
  const nombre = (id) => nombres.get(id) || 'Ejercicio';
  const superseries = Object.entries(observaciones)
    .filter(([clave]) => clave.startsWith('ss:'))
    .map(([clave, nota]) => ({ ids: clave.slice(3).split('|'), nota }));
  const grupos = [];
  for (const semana of plan.weeks.slice(desde - 1, hasta)) {
    const dias = semana.days
      .map((dia) => ({
        dia: dia.name,
        items: ejerciciosDe(dia).flatMap((ej) => [
          ...superseries
            .filter((ss) => ss.ids[0] === ej.id)
            .map((ss) => ({ titulo: `Superserie: ${ss.ids.map(nombre).join(' + ')}`, nota: ss.nota })),
          { titulo: ej.name || 'Ejercicio', nota: observaciones[ej.id] },
        ]),
      }))
      .map((d) => ({
        ...d,
        items: d.items.filter((i) => String(i.nota ?? '').trim()).map((i) => ({ ...i, nota: i.nota.trim() })),
      }))
      .filter((d) => d.items.length);
    if (dias.length) grupos.push({ semana: semana.name, dias });
  }
  return grupos;
}

const sinMarcar = (serie) => !serie.done && !serie.skipped;

/** Cuántos días (con ejercicios) y series quedan sin marcar en esas semanas. */
export function pendientesDeSemanas(plan, registro, sesiones, desde, hasta) {
  let dias = 0;
  let series = 0;
  for (const { dia } of diasDeSemanas(plan, desde, hasta)) {
    const ejercicios = ejerciciosDe(dia);
    if (!ejercicios.length) continue;
    if (!sesiones[dia.id]) dias++;
    for (const ej of ejercicios) {
      for (let n = 1; n <= cantidadDeSeries(ej); n++) if (sinMarcar(serieDe(registro, ej.id, n))) series++;
    }
  }
  return { dias, series };
}

/**
 * Lo que quedó sin marcar en esas semanas pasa a no hecho: los días con ejercicios, a no entrenados (con la fecha
 * del fin de su semana, o hoy si todavía no llegó), y las series, a no hechas (conservan lo que se anotó).
 * @param {{ hoy: string, ahora: string }} momento  hoy: AAAA-MM-DD; ahora: ISO
 * @returns {{ registro: object, sesiones: object }} nuevos (no cambia los que recibe)
 */
export function cerrarPendientes(plan, registro, sesiones, desde, hasta, { hoy, ahora }) {
  let nuevoRegistro = registro;
  const nuevasSesiones = { ...sesiones };
  for (const { dia, indice } of diasDeSemanas(plan, desde, hasta)) {
    const ejercicios = ejerciciosDe(dia);
    if (!ejercicios.length) continue;
    if (!nuevasSesiones[dia.id]) {
      const finDeSemana = tieneFecha(plan) ? sumarDias(plan.startDate, indice * 7 + 6) : hoy;
      nuevasSesiones[dia.id] = { fecha: finDeSemana < hoy ? finDeSemana : hoy, terminadaEn: ahora, estado: 'omitida' };
    }
    for (const ej of ejercicios) {
      for (let n = 1; n <= cantidadDeSeries(ej); n++) {
        if (sinMarcar(serieDe(nuevoRegistro, ej.id, n)))
          nuevoRegistro = actualizarSerie(nuevoRegistro, ej.id, n, { skipped: true });
      }
    }
  }
  return { registro: nuevoRegistro, sesiones: nuevasSesiones };
}

/**
 * La foto del informe que se guarda al generarlo: alcanza para rehacer el PDF sin volver a calcular nada, aunque
 * después cambien el plan o lo anotado.
 */
export function armarFoto({
  plan,
  alumno,
  desde,
  hasta,
  reporte,
  notas,
  observaciones = [],
  fecha,
  notasEnPdf = false,
}) {
  return {
    version: 1,
    fecha,
    alumno: nombreDelAlumno(alumno),
    ciclo: plan.macroName,
    desde,
    hasta,
    cierre: desde === 1 && hasta >= plan.weeks.length,
    rango: rangoDeSemanas(plan, desde, hasta),
    reporte,
    notas,
    observaciones,
    notasEnPdf: Boolean(notasEnPdf),
  };
}
