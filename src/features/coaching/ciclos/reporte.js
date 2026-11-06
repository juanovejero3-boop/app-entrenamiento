// Reporte de un ciclo de entrenamiento: cuánto de lo planeado hizo el alumno. Lógica pura (sin pantalla ni base):
// recibe el plan, lo que anotó el alumno (registro por serie) y los días que terminó (sesiones), y calcula
//   - adherencia: días hechos / no entrenados / pendientes,
//   - series: hechas / omitidas / pendientes, en total y por semana,
//   - carga por ejercicio: cómo cambió el peso entre su primera y su última sesión, el mejor peso y el volumen.
// Un ejercicio se reconoce por su nombre a lo largo del ciclo (cada semana tiene sus propios ids).
import { plano } from '../../../lib/texto.js';
import { cantidadDeSeries } from '../alumno/registro.js';

/** @typedef {'hecho' | 'omitido' | 'pendiente'} EstadoDelDia */

const porcentaje = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : null);

const NUMERO = /^\d+(?:[.,]\d+)?$/;
/** Un número escrito por el alumno («62,5»); null si no lo es (vacío, texto, segundos, rangos). */
function numero(texto) {
  const limpio = String(texto ?? '').trim();
  return NUMERO.test(limpio) ? Number(limpio.replace(',', '.')) : null;
}

/** Los días del plan que tienen ejercicios, en orden, con su semana. */
function diasConEjercicios(plan) {
  return plan.weeks.flatMap((semana, indiceDeSemana) =>
    semana.days
      .map((dia) => ({ dia, semana, indiceDeSemana, ejercicios: dia.blocks.flatMap((b) => b.exercises) }))
      .filter((d) => d.ejercicios.length),
  );
}

/** Lo hecho de un ejercicio en una aparición (un día del plan). */
function sesionDeEjercicio(ejercicio, registro) {
  const hechas = [];
  for (let n = 1; n <= cantidadDeSeries(ejercicio); n++) {
    const serie = registro[ejercicio.id]?.[n];
    if (serie?.done === true) hechas.push({ kg: numero(serie.kg), reps: numero(serie.reps) });
  }
  return hechas;
}

/**
 * @param {{ weeks: { name: string, days: { id: string, name: string, blocks: { exercises: { id: string, name: string }[] }[] }[] }[] }} plan
 * @param {Record<string, Record<string, { kg?: string, reps?: string, done?: boolean, skipped?: boolean }>>} registro
 * @param {Record<string, { fecha: string, estado: 'hecha' | 'omitida' }>} sesiones
 */
export function calcularReporte(plan, registro, sesiones) {
  const dias = diasConEjercicios(plan);

  // --- Días ---
  const estadoDe = (dia) => {
    const sesion = sesiones[dia.id];
    return sesion?.estado === 'hecha' ? 'hecho' : sesion?.estado === 'omitida' ? 'omitido' : 'pendiente';
  };
  const cuenta = { hechos: 0, omitidos: 0, pendientes: 0 };
  for (const { dia } of dias) cuenta[`${estadoDe(dia)}s`]++;
  const diasResumen = { total: dias.length, ...cuenta, pct: porcentaje(cuenta.hechos, dias.length) };

  const fechas = dias
    .map(({ dia }) => sesiones[dia.id]?.fecha)
    .filter(Boolean)
    .sort();

  // --- Series (total y por semana) ---
  const contarSeries = (ejercicios) => {
    let total = 0;
    let hechas = 0;
    let omitidas = 0;
    for (const ej of ejercicios) {
      for (let n = 1; n <= cantidadDeSeries(ej); n++) {
        total++;
        const serie = registro[ej.id]?.[n];
        if (serie?.done === true) hechas++;
        else if (serie?.skipped === true) omitidas++;
      }
    }
    return { total, hechas, omitidas, pendientes: total - hechas - omitidas, pct: porcentaje(hechas, total) };
  };
  const seriesResumen = contarSeries(dias.flatMap((d) => d.ejercicios));

  const semanas = plan.weeks.map((semana, i) => {
    const deLaSemana = dias.filter((d) => d.indiceDeSemana === i);
    const { hechas, total } = contarSeries(deLaSemana.flatMap((d) => d.ejercicios));
    return {
      nombre: semana.name,
      dias: deLaSemana.map(({ dia }) => ({
        nombre: dia.name,
        estado: estadoDe(dia),
        fecha: sesiones[dia.id]?.fecha ?? null,
      })),
      series: { hechas, total },
    };
  });

  // --- Carga por ejercicio, uniendo las apariciones por nombre ---
  const porNombre = new Map();
  for (const { ejercicios } of dias) {
    for (const ej of ejercicios) {
      const clave = plano(ej.name ?? '');
      if (!clave) continue;
      if (!porNombre.has(clave)) porNombre.set(clave, { nombre: ej.name.trim(), apariciones: [] });
      porNombre.get(clave).apariciones.push(sesionDeEjercicio(ej, registro));
    }
  }
  const ejercicios = [...porNombre.values()].map(({ nombre, apariciones }) => {
    const conSeries = apariciones.filter((hechas) => hechas.length);
    const topes = conSeries
      .map((hechas) => Math.max(...hechas.map((s) => s.kg ?? -Infinity)))
      .filter((kg) => kg > 0 && Number.isFinite(kg));
    const primero = topes.length ? topes[0] : null;
    const ultimo = topes.length ? topes[topes.length - 1] : null;
    const cambioKg = topes.length >= 2 ? Math.round((ultimo - primero) * 100) / 100 : null;
    const volumen = conSeries.flat().reduce((suma, s) => (s.kg > 0 && s.reps > 0 ? suma + s.kg * s.reps : suma), 0);
    return {
      nombre,
      sesiones: conSeries.length,
      seriesHechas: conSeries.reduce((suma, hechas) => suma + hechas.length, 0),
      volumen: Math.round(volumen * 100) / 100,
      primero,
      ultimo,
      mejor: topes.length ? Math.max(...topes) : null,
      cambioKg,
      cambioPct: cambioKg === null ? null : Math.round((cambioKg / primero) * 100),
    };
  });

  return {
    dias: diasResumen,
    series: seriesResumen,
    semanas,
    ejercicios,
    desde: fechas[0] ?? null,
    hasta: fechas.at(-1) ?? null,
  };
}

/** Los ejercicios que más subieron de peso (en porcentaje), de mayor a menor. Solo cuentan los que subieron. */
export function mayoresMejoras(ejercicios, cantidad = 3) {
  return ejercicios
    .filter((e) => e.cambioKg !== null && e.cambioKg > 0)
    .sort((a, b) => b.cambioPct - a.cambioPct)
    .slice(0, cantidad);
}
