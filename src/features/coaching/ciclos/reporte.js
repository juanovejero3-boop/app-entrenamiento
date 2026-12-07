// Reporte de un ciclo de entrenamiento: cuánto de lo planeado hizo el alumno. Lógica pura (sin pantalla ni base):
// recibe el plan, lo que anotó el alumno (registro por serie) y los días que terminó (sesiones), y calcula
//   - adherencia: días hechos / no entrenados / pendientes,
//   - series: hechas / omitidas / pendientes, en total y por semana,
//   - carga por ejercicio: cómo cambiaron el peso y las repeticiones entre su primera y su última sesión, el mejor
//     peso y el volumen.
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

const POR_LADO = /^(\d+)\s*(?:c\/l|x\s*lado|por\s+lado|p\/l)$/i;
const DOS_LADOS = /^(\d+)\s*\/\s*(\d+)$/;

/**
 * Las repeticiones que anotó el alumno: para comparar (por lado si es a un lado: «6/6», «6 c/l», «6 por lado»;
 * si un lado hizo menos, ese) y en total (para el volumen). null si no es un número (vacío, segundos, rangos).
 * @returns {{ comparar: number, total: number } | null}
 */
function repeticiones(texto) {
  const limpio = String(texto ?? '').trim();
  const lados = limpio.match(DOS_LADOS);
  if (lados) {
    const [a, b] = [Number(lados[1]), Number(lados[2])];
    return { comparar: Math.min(a, b), total: a + b };
  }
  const porLado = limpio.match(POR_LADO);
  if (porLado) return { comparar: Number(porLado[1]), total: Number(porLado[1]) * 2 };
  const n = numero(limpio);
  return n === null ? null : { comparar: n, total: n };
}

/** Los días del plan que tienen ejercicios, en orden, con su semana. */
function diasConEjercicios(plan) {
  return plan.weeks.flatMap((semana, indiceDeSemana) =>
    semana.days
      .map((dia) => ({ dia, semana, indiceDeSemana, ejercicios: dia.blocks.flatMap((b) => b.exercises) }))
      .filter((d) => d.ejercicios.length),
  );
}

/** Las superseries de un día: los ejercicios de un bloque con la misma letra (de a 2 o más), en orden. */
function superseriesDelDia(dia) {
  return dia.blocks.flatMap((bloque) => {
    const porLetra = new Map();
    for (const ej of bloque.exercises) {
      if (ej.group) porLetra.set(ej.group, [...(porLetra.get(ej.group) ?? []), ej]);
    }
    return [...porLetra.values()].filter((miembros) => miembros.length >= 2);
  });
}

/** El texto de una observación del alumno, o '' si no dejó nada. */
const textoDeObservacion = (observaciones, clave) => String(observaciones[clave] ?? '').trim();

/** Lo hecho de un ejercicio en una aparición (un día del plan). */
function sesionDeEjercicio(ejercicio, registro) {
  const hechas = [];
  for (let n = 1; n <= cantidadDeSeries(ejercicio); n++) {
    const serie = registro[ejercicio.id]?.[n];
    if (serie?.done === true) {
      // Sin repeticiones anotadas, las del plan (lo mismo que anota la app al marcarla hecha con el campo vacío)
      const repsTexto = String(serie.reps ?? '').trim() || String(ejercicio.reps ?? '').trim();
      const reps = repeticiones(repsTexto);
      hechas.push({ n, kg: numero(serie.kg), reps: reps?.comparar ?? null, repsTotal: reps?.total ?? null, repsTexto });
    }
  }
  return hechas;
}

const redondear = (n) => Math.round(n * 100) / 100;

/**
 * La marca de una sesión: su serie más pesada (sin peso = 0 kg, peso corporal) y, a igual peso, la de más
 * repeticiones. null si no se anotó ni peso ni repeticiones.
 * @param {{ kg: number | null, reps: number | null, repsTexto: string }[]} hechas
 * @returns {{ kg: number, reps: number | null, repsTexto: string } | null}
 */
function marcaDeSesion(hechas) {
  let marca = null;
  for (const s of hechas) {
    const kg = s.kg ?? 0;
    if (!(kg > 0) && !s.repsTexto) continue;
    if (!marca || kg > marca.kg || (kg === marca.kg && (s.reps ?? -1) > (marca.reps ?? -1))) {
      marca = { kg, reps: s.reps, repsTexto: s.repsTexto };
    }
  }
  return marca;
}

/**
 * @param {{ weeks: { name: string, days: { id: string, name: string, blocks: { exercises: { id: string, name: string }[] }[] }[] }[] }} plan
 * @param {Record<string, Record<string, { kg?: string, reps?: string, done?: boolean, skipped?: boolean }>>} registro
 * @param {Record<string, { fecha: string, estado: 'hecha' | 'omitida' }>} sesiones
 * @param {Record<string, string>} [observaciones]  lo que escribió el alumno: por id de ejercicio, o por
 *   «ss:id1|id2» para una superserie
 */
export function calcularReporte(plan, registro, sesiones, observaciones = {}) {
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
  // Una superserie se reconoce por los nombres de sus ejercicios; cada ejercicio queda en la de su primera aparición
  const porNombre = new Map();
  const superseries = new Map();
  for (const { dia, semana, ejercicios } of dias) {
    const cuando = { semana: semana.name, dia: dia.name, fecha: sesiones[dia.id]?.fecha ?? null };
    const superserieDe = new Map();
    for (const miembros of superseriesDelDia(dia)) {
      const nombres = miembros.map((m) => String(m.name ?? '').trim()).filter(Boolean);
      if (nombres.length < 2) continue;
      const clave = nombres.map(plano).join('|');
      if (!superseries.has(clave)) superseries.set(clave, { clave, nombres, observaciones: [] });
      const nota = textoDeObservacion(observaciones, `ss:${miembros.map((m) => m.id).join('|')}`);
      if (nota) superseries.get(clave).observaciones.push({ ...cuando, nota });
      for (const m of miembros) superserieDe.set(m.id, clave);
    }
    for (const ej of ejercicios) {
      const clave = plano(ej.name ?? '');
      if (!clave) continue;
      if (!porNombre.has(clave)) {
        porNombre.set(clave, {
          nombre: ej.name.trim(),
          superserie: superserieDe.get(ej.id) ?? null,
          observaciones: [],
          apariciones: [],
        });
      }
      const nota = textoDeObservacion(observaciones, ej.id);
      if (nota) porNombre.get(clave).observaciones.push({ ...cuando, nota });
      porNombre.get(clave).apariciones.push({ ...cuando, hechas: sesionDeEjercicio(ej, registro) });
    }
  }
  const ejercicios = [...porNombre.values()].map(({ nombre, superserie, observaciones: notas, apariciones }) => {
    const conDetalle = apariciones.filter((a) => a.hechas.length);
    const conSeries = conDetalle.map((a) => a.hechas);
    const marcas = conSeries.map(marcaDeSesion).filter(Boolean);
    const inicio = marcas[0] ?? null;
    const fin = marcas.at(-1) ?? null;
    const comparable = marcas.length >= 2;
    const cambioKg = comparable ? redondear(fin.kg - inicio.kg) : null;
    const conPeso = marcas.map((m) => m.kg).filter((kg) => kg > 0);
    const volumen = conSeries
      .flat()
      .reduce((suma, s) => (s.kg > 0 && s.repsTotal > 0 ? suma + s.kg * s.repsTotal : suma), 0);
    return {
      nombre,
      superserie,
      observaciones: notas,
      sesiones: conSeries.length,
      seriesHechas: conSeries.reduce((suma, hechas) => suma + hechas.length, 0),
      volumen: redondear(volumen),
      primero: inicio?.kg ?? null,
      repsPrimero: inicio?.reps ?? null,
      repsTextoPrimero: inicio?.repsTexto || null,
      ultimo: fin?.kg ?? null,
      repsUltimo: fin?.reps ?? null,
      repsTextoUltimo: fin?.repsTexto || null,
      mejor: conPeso.length ? Math.max(...conPeso) : null,
      cambioKg,
      cambioPct: cambioKg === null || !(inicio.kg > 0) ? null : Math.round((cambioKg / inicio.kg) * 100),
      cambioReps: comparable && inicio.reps !== null && fin.reps !== null ? fin.reps - inicio.reps : null,
      detalle: conDetalle.map(({ semana, dia, fecha, hechas }) => ({
        semana,
        dia,
        fecha,
        series: hechas.map((h) => ({ n: h.n, kg: h.kg ?? 0, reps: h.repsTexto })),
      })),
    };
  });

  // Una superserie con menos de 2 ejercicios propios (cambió de compañeros entre semanas) no se muestra como tal:
  // sus ejercicios van solos y sus observaciones pasan al primero que quedó, diciendo con quién iba
  const superseriesFinales = [];
  for (const ss of superseries.values()) {
    const propios = ejercicios.filter((e) => e.superserie === ss.clave);
    if (propios.length >= 2) {
      superseriesFinales.push(ss);
      continue;
    }
    for (const e of propios) e.superserie = null;
    const destino = propios[0] ?? ejercicios.find((e) => plano(e.nombre) === plano(ss.nombres[0]));
    destino?.observaciones.push(...ss.observaciones.map((o) => ({ ...o, superserie: ss.nombres.join(' + ') })));
  }

  return {
    dias: diasResumen,
    series: seriesResumen,
    semanas,
    ejercicios,
    superseries: superseriesFinales,
    desde: fechas[0] ?? null,
    hasta: fechas.at(-1) ?? null,
  };
}

/**
 * Los ejercicios del reporte listos para mostrar: los de una misma superserie juntos (en el lugar del primero) y
 * los demás de a uno. Un reporte guardado antes de las superseries queda todo de a uno.
 * @returns {{ superserie: { clave: string, nombres: string[], observaciones: object[] } | null, ejercicios: object[] }[]}
 */
export function gruposDeCarga({ ejercicios, superseries = [] }) {
  const grupos = [];
  const porClave = new Map();
  for (const e of ejercicios) {
    const superserie = e.superserie ? superseries.find((ss) => ss.clave === e.superserie) : null;
    if (!superserie) {
      grupos.push({ superserie: null, ejercicios: [e] });
    } else if (porClave.has(superserie.clave)) {
      porClave.get(superserie.clave).ejercicios.push(e);
    } else {
      const grupo = { superserie, ejercicios: [e] };
      porClave.set(superserie.clave, grupo);
      grupos.push(grupo);
    }
  }
  return grupos;
}

const subioPeso = (e) => e.cambioKg !== null && e.cambioKg > 0;
const subioReps = (e) => e.cambioKg === 0 && e.cambioReps > 0;

/**
 * Los ejercicios que más mejoraron: primero los que subieron de peso (en porcentaje, de mayor a menor; los que
 * arrancaron sin peso van adelante) y después los que, con el mismo peso, hicieron más repeticiones.
 */
export function mayoresMejoras(ejercicios, cantidad = 3) {
  const porPeso = ejercicios.filter(subioPeso).sort((a, b) => (b.cambioPct ?? Infinity) - (a.cambioPct ?? Infinity));
  const porReps = ejercicios.filter(subioReps).sort((a, b) => b.cambioReps - a.cambioReps);
  return [...porPeso, ...porReps].slice(0, cantidad);
}

const kg = (n) => `${String(n).replace('.', ',')} kg`;
const conSigno = (n) => `${n > 0 ? '+' : ''}${n}`;

/** «62,5 kg × 8», «0 kg × 6/6» o «10 kg × 20"»; solo «10 kg» si no hay repeticiones. */
export function textoDeCarga(kilos, reps) {
  return `${kg(kilos)}${reps == null || reps === '' ? '' : ` × ${reps}`}`;
}

/** Las series de una sesión: «60×10 · 62,5×8 · 0×6/6»; sin repeticiones, «20 kg». */
export function textoDeSeries(series) {
  const numeroConComa = (n) => String(n).replace('.', ',');
  return series.map((s) => (s.reps ? `${numeroConComa(s.kg)}×${s.reps}` : kg(s.kg))).join(' · ');
}

/**
 * Qué cambió entre la primera y la última sesión del ejercicio, y hacia dónde: sube, baja, mixto (por ejemplo,
 * menos peso pero más repeticiones) o igual. null si no hay con qué comparar.
 * @returns {{ texto: string, tendencia: 'sube' | 'baja' | 'mixto' | 'igual' } | null}
 */
export function cambioDelEjercicio({ cambioKg, cambioPct, cambioReps }) {
  if (cambioKg == null && cambioReps == null) return null;
  const partes = [];
  const signos = [];
  if (cambioKg) {
    partes.push(`${conSigno(cambioKg).replace('.', ',')} kg${cambioPct == null ? '' : ` (${conSigno(cambioPct)} %)`}`);
    signos.push(Math.sign(cambioKg));
  }
  if (cambioReps) {
    partes.push(`${conSigno(cambioReps)} ${Math.abs(cambioReps) === 1 ? 'rep' : 'reps'}`);
    signos.push(Math.sign(cambioReps));
  }
  if (!partes.length) return { texto: 'Igual', tendencia: 'igual' };
  const tendencia = signos.every((x) => x > 0) ? 'sube' : signos.every((x) => x < 0) ? 'baja' : 'mixto';
  return { texto: partes.join(' · '), tendencia };
}
