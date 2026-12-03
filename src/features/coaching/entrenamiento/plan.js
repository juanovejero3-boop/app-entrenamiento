// Plan de entrenamiento (macrociclo): modelo y operaciones puras.
import { cantidadDeSeries } from '../alumno/registro.js';
// Las claves del modelo son las del prototipo del entrenador (weeks/days/blocks/exercises)
// para poder portar su pantalla e importar planes armados con él.
//
// Todas las operaciones son inmutables: reciben un plan y devuelven uno nuevo, sin
// modificar el original. Las posiciones (semana, día, bloque, ejercicio) son índices.

/**
 * @typedef {object} Ejercicio
 * @property {string} id
 * @property {string} name
 * @property {string} sets            Series (texto libre: "4", "3-4")
 * @property {string} reps            Repeticiones objetivo (texto libre: "8-10")
 * @property {'RIR'|'RPE'|'%RM'} intensityType
 * @property {string} intensityValue
 * @property {string[]} intensidadPorSerie  Valor de cada serie (RIR, RPE o %RM) cuando las series son un número de 1 a 12.
 *                                          Vacío si las series son un rango ("3-4") o no son un número.
 * @property {boolean} usaKg               Si el coach cargó un kilo de referencia por serie. Apagado por defecto.
 * @property {string[]} kgPorSerie         Esos kilos, uno por serie. El alumno los ve como ayuda y se guardan si marca la serie sin escribir.
 * @property {string} tech            Técnica de intensidad (Drop Set, Rest-Pause, ...)
 * @property {string} rest            Descanso ("90s", "2 min")
 * @property {string} notes
 * @property {string} group          Letra de superserie ('A', 'B', ...) o '' si va sola.
 *                                    Los ejercicios de un bloque con la misma letra forman la
 *                                    superserie (A1, A2, A3...; ver etiquetasSuperserie)
 *
 * @typedef {object} Bloque
 * @property {string} id
 * @property {string} type            Clave de tipo de bloque ('fuerza', 'hipertrofia', ...)
 * @property {Ejercicio[]} exercises
 *
 * @typedef {object} Dia
 * @property {string} id
 * @property {string} name
 * @property {Bloque[]} blocks
 *
 * @typedef {object} Semana
 * @property {string} id
 * @property {string} name
 * @property {string} objective       Fase del macrociclo ('Hipertrofia', 'Descarga / Taper', ...)
 * @property {string} targetVolume    Volumen objetivo en texto libre
 * @property {Dia[]} days
 *
 * @typedef {object} PlanEntrenamiento
 * @property {string} macroName
 * @property {string} startDate       AAAA-MM-DD (vacío si no se definió)
 * @property {Reporte} report        Objetivos y lineamientos del ciclo (van al PDF de lineamientos)
 *
 * @typedef {object} Prioridad
 * @property {string} id
 * @property {string} target          Ejercicio o músculo prioritario
 * @property {string} progression     Cómo progresar en él
 *
 * @typedef {object} Reporte
 * @property {string} objective       Objetivo del macrociclo
 * @property {Prioridad[]} priorities
 * @property {string} focus           Foco biomecánico
 * @property {string} evaluation      Método de evaluación
 * @property {string} guidelines      Lineamientos generales
 * @property {Semana[]} weeks
 */

const nuevoId = () => crypto.randomUUID();

const copiar = (plan) => structuredClone(plan);

const semanaVacia = (numero) => ({
  id: nuevoId(),
  name: `Semana ${numero}`,
  objective: '',
  targetVolume: '',
  days: [],
});

const diaVacio = (numero) => ({ id: nuevoId(), name: `Día ${numero}`, blocks: [] });

const reporteVacio = () => ({ objective: '', priorities: [], focus: '', evaluation: '', guidelines: '' });

/** @returns {PlanEntrenamiento} */
export function crearPlan({ fechaInicio }) {
  return {
    macroName: 'Nuevo Macrociclo',
    startDate: fechaInicio,
    report: reporteVacio(),
    weeks: [],
  };
}

/** Reemplaza las semanas del plan por `cantSemanas` semanas de `diasPorSemana` días vacíos. */
/** Aplica `cambios` a los textos del ciclo (objective, focus, evaluation, guidelines). */
export function actualizarReporte(plan, cambios) {
  const nuevo = copiar(plan);
  Object.assign(nuevo.report, cambios);
  return nuevo;
}

export function agregarPrioridad(plan) {
  const nuevo = copiar(plan);
  nuevo.report.priorities.push({ id: nuevoId(), target: '', progression: '' });
  return nuevo;
}

/** Aplica `cambios` (target, progression) a la prioridad `i`. */
export function actualizarPrioridad(plan, i, cambios) {
  const nuevo = copiar(plan);
  Object.assign(nuevo.report.priorities[i], cambios);
  return nuevo;
}

export function eliminarPrioridad(plan, i) {
  const nuevo = copiar(plan);
  nuevo.report.priorities.splice(i, 1);
  return nuevo;
}

export function generarEstructura(plan, cantSemanas, diasPorSemana) {
  for (const [nombre, valor] of [
    ['semanas', cantSemanas],
    ['días por semana', diasPorSemana],
  ]) {
    if (!Number.isInteger(valor) || valor < 1) throw new RangeError(`Cantidad de ${nombre} inválida: ${valor}`);
  }
  const nuevo = copiar(plan);
  nuevo.weeks = Array.from({ length: cantSemanas }, (_, w) => ({
    ...semanaVacia(w + 1),
    days: Array.from({ length: diasPorSemana }, (_, d) => diaVacio(d + 1)),
  }));
  return nuevo;
}

export function agregarSemana(plan) {
  const nuevo = copiar(plan);
  nuevo.weeks.push(semanaVacia(nuevo.weeks.length + 1));
  return nuevo;
}

export function agregarDia(plan, w) {
  const nuevo = copiar(plan);
  const dias = nuevo.weeks[w].days;
  dias.push(diaVacio(dias.length + 1));
  return nuevo;
}

const bloqueVacio = () => ({ id: nuevoId(), type: 'fuerza', exercises: [] });

/** Inserta un bloque de fuerza vacío en la posición `b` del día (0 = antes del primero). */
export function insertarBloque(plan, w, d, b) {
  const nuevo = copiar(plan);
  const lista = nuevo.weeks[w].days[d].blocks;
  lista.splice(Math.max(0, Math.min(b, lista.length)), 0, bloqueVacio());
  return nuevo;
}

export function agregarBloque(plan, w, d) {
  return insertarBloque(plan, w, d, plan.weeks[w].days[d].blocks.length);
}

const ejercicioEnBlanco = () => ({
  id: nuevoId(),
  name: '',
  sets: '',
  reps: '',
  intensityType: 'RIR',
  intensityValue: '',
  intensidadPorSerie: [],
  usaKg: false,
  kgPorSerie: [],
  tech: '',
  rest: '',
  notes: '',
  group: '',
});

/** Inserta un ejercicio en blanco en la posición `e` del bloque (0 = antes del primero). */
export function insertarEjercicio(plan, w, d, b, e) {
  const nuevo = copiar(plan);
  const lista = nuevo.weeks[w].days[d].blocks[b].exercises;
  lista.splice(Math.max(0, Math.min(e, lista.length)), 0, ejercicioEnBlanco());
  return nuevo;
}

export function agregarEjercicio(plan, w, d, b) {
  return insertarEjercicio(plan, w, d, b, plan.weeks[w].days[d].blocks[b].exercises.length);
}

/** Mueve el ejercicio `e` un puesto: `delta` -1 sube, 1 baja. En los extremos no cambia el orden. */
export function moverEjercicio(plan, w, d, b, e, delta) {
  const nuevo = copiar(plan);
  const lista = nuevo.weeks[w].days[d].blocks[b].exercises;
  const destino = e + delta;
  if (destino < 0 || destino >= lista.length) return nuevo;
  const [ejercicio] = lista.splice(e, 1);
  lista.splice(destino, 0, ejercicio);
  return nuevo;
}

export function eliminarSemana(plan, w) {
  const nuevo = copiar(plan);
  nuevo.weeks.splice(w, 1);
  return nuevo;
}

export function eliminarDia(plan, w, d) {
  const nuevo = copiar(plan);
  nuevo.weeks[w].days.splice(d, 1);
  return nuevo;
}

export function eliminarBloque(plan, w, d, b) {
  const nuevo = copiar(plan);
  nuevo.weeks[w].days[d].blocks.splice(b, 1);
  return nuevo;
}

export function eliminarEjercicio(plan, w, d, b, e) {
  const nuevo = copiar(plan);
  nuevo.weeks[w].days[d].blocks[b].exercises.splice(e, 1);
  return nuevo;
}

/** Aplica `cambios` (name, objective, targetVolume) a la semana `w`. */
export function actualizarSemana(plan, w, cambios) {
  const nuevo = copiar(plan);
  Object.assign(nuevo.weeks[w], cambios);
  return nuevo;
}

/** Aplica `cambios` (sets, reps, intensityValue, ...) al ejercicio indicado. */
export function actualizarEjercicio(plan, w, d, b, e, cambios) {
  const nuevo = copiar(plan);
  Object.assign(nuevo.weeks[w].days[d].blocks[b].exercises[e], cambios);
  return nuevo;
}

/**
 * Intensidad de cada serie (RIR, RPE o %RM). Solo cuando las series son un entero de 1 a 12
 * ("4", no "3-4"). Si todavía no hay una por serie, repite intensityValue.
 * @returns {string[]}
 */
export function intensidadesDe(ejercicio) {
  const sets = String(ejercicio?.sets ?? '').trim();
  const n = Number(sets);
  if (!Number.isInteger(n) || n < 1 || n > 12 || String(n) !== sets) return [];
  const guardados = Array.isArray(ejercicio?.intensidadPorSerie)
    ? ejercicio.intensidadPorSerie
    : Array.isArray(ejercicio?.rpePorSerie)
      ? ejercicio.rpePorSerie
      : [];
  const base = texto(ejercicio?.intensityValue);
  return Array.from({ length: n }, (_, i) => (guardados[i] == null ? base : texto(guardados[i])));
}

/** "RIR 2" si todas las series coinciden, "RIR 3 · 2 · 1" si no. Igual para RPE y %RM. */
export function textoIntensidad(ejercicio) {
  const tipo = ejercicio?.intensityType || 'RIR';
  const valores = intensidadesDe(ejercicio);
  if (valores.some((v) => v.trim())) {
    return valores.every((v) => v === valores[0]) ? `${tipo} ${valores[0]}` : `${tipo} ${valores.join(' · ')}`;
  }
  return ejercicio?.intensityValue ? `${tipo} ${ejercicio.intensityValue}` : '';
}

/** Anota la intensidad de una serie y deja guardada la lista completa, para que no se pierda al cambiar las series. */
export function fijarIntensidadDeSerie(plan, w, d, b, e, indice, valor) {
  const nuevo = copiar(plan);
  const ejercicio = nuevo.weeks[w].days[d].blocks[b].exercises[e];
  const lista = intensidadesDe(ejercicio);
  if (!lista.length || indice < 0 || indice >= lista.length) return nuevo;
  lista[indice] = texto(valor);
  ejercicio.intensidadPorSerie = lista;
  if (lista.every((v) => v === lista[0])) ejercicio.intensityValue = lista[0];
  return nuevo;
}

/** Kilos de referencia, uno por serie, solo si el coach los habilitó. Si no, lista vacía. */
export function kgsDe(ejercicio) {
  if (!ejercicio?.usaKg) return [];
  const n = Math.min(cantidadDeSeries(ejercicio), 12);
  const guardados = Array.isArray(ejercicio.kgPorSerie) ? ejercicio.kgPorSerie : [];
  return Array.from({ length: n }, (_, i) => texto(guardados[i] ?? ''));
}

/** Anota el kilo de referencia de una serie. */
export function fijarKgDeSerie(plan, w, d, b, e, indice, valor) {
  const nuevo = copiar(plan);
  const ejercicio = nuevo.weeks[w].days[d].blocks[b].exercises[e];
  const lista = kgsDe({ ...ejercicio, usaKg: true });
  if (!lista.length || indice < 0 || indice >= lista.length) return nuevo;
  lista[indice] = texto(valor);
  ejercicio.kgPorSerie = lista;
  ejercicio.usaKg = true;
  return nuevo;
}

/** Cambia el ejercicio por otro: solo el nombre. Series, reps, descanso, técnica e intensidad quedan. */
export function cambiarEjercicio(plan, w, d, b, e, nombre) {
  return actualizarEjercicio(plan, w, d, b, e, { name: texto(nombre) });
}

/**
 * Rango de fechas (dd/mm - dd/mm) de la semana `numeroSemana` (0 = primera) de un plan
 * que arranca en `fechaInicio` (AAAA-MM-DD).
 */
export function fechasDeSemana(fechaInicio, numeroSemana) {
  if (!fechaInicio) return 'Fechas no definidas';
  const partes = fechaInicio.split('-');
  if (partes.length !== 3) return '';
  const inicio = new Date(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2]));
  inicio.setDate(inicio.getDate() + numeroSemana * 7);
  const fin = new Date(inicio);
  fin.setDate(fin.getDate() + 6);
  const fmt = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  return `${fmt(inicio)} - ${fmt(fin)}`;
}

/** Total de series de una semana (suma el número inicial del campo `sets` de cada ejercicio). */
export function contarSeries(semana) {
  let total = 0;
  for (const dia of semana.days) {
    for (const bloque of dia.blocks) {
      for (const ejercicio of bloque.exercises) {
        total += parseInt(ejercicio.sets, 10) || 0;
      }
    }
  }
  return total;
}

/** Aplica `cambios` (name) al día indicado. */
export function actualizarDia(plan, w, d, cambios) {
  const nuevo = copiar(plan);
  Object.assign(nuevo.weeks[w].days[d], cambios);
  return nuevo;
}

/** Aplica `cambios` (type) al bloque indicado. */
export function actualizarBloque(plan, w, d, b, cambios) {
  const nuevo = copiar(plan);
  Object.assign(nuevo.weeks[w].days[d].blocks[b], cambios);
  return nuevo;
}

/** Copia profunda de un día, bloque o ejercicio con ids nuevos en todos sus niveles. */
export function conIdsNuevos(x) {
  const copia = structuredClone(x);
  (function renovar(nodo) {
    nodo.id = nuevoId();
    for (const hijo of nodo.days ?? nodo.blocks ?? nodo.exercises ?? []) renovar(hijo);
  })(copia);
  return copia;
}

/** Completa con días vacíos ("Día N") hasta que exista la posición `d`. */
function asegurarDia(semana, d) {
  while (semana.days.length <= d) semana.days.push(diaVacio(semana.days.length + 1));
}

/**
 * Inserta una copia de la semana `w` justo después, llamada "<nombre> (copia)".
 * No renumera: el entrenador le pone el nombre que quiera.
 */
export function duplicarSemana(plan, w) {
  const nuevo = copiar(plan);
  const original = nuevo.weeks[w];
  const copia = conIdsNuevos(original);
  copia.name = `${original.name} (copia)`;
  nuevo.weeks.splice(w + 1, 0, copia);
  return nuevo;
}

/** Copia el día `d` de la semana `w` a la misma posición de todas las semanas siguientes. */
export function propagarDia(plan, w, d) {
  const nuevo = copiar(plan);
  const dia = nuevo.weeks[w].days[d];
  for (const semana of nuevo.weeks.slice(w + 1)) {
    asegurarDia(semana, d);
    semana.days[d] = conIdsNuevos(dia);
  }
  return nuevo;
}

/**
 * Agrega una copia del ejercicio al mismo día y bloque de todas las semanas siguientes.
 * Si faltan días o bloques los crea (los bloques nuevos toman el tipo del bloque de origen).
 */
export function propagarEjercicio(plan, w, d, b, e) {
  const nuevo = copiar(plan);
  const bloqueOrigen = nuevo.weeks[w].days[d].blocks[b];
  const ejercicio = bloqueOrigen.exercises[e];
  for (const semana of nuevo.weeks.slice(w + 1)) {
    asegurarDia(semana, d);
    const bloques = semana.days[d].blocks;
    while (bloques.length <= b) bloques.push({ id: nuevoId(), type: bloqueOrigen.type, exercises: [] });
    bloques[b].exercises.push(conIdsNuevos(ejercicio));
  }
  return nuevo;
}

const TIPOS_INTENSIDAD = ['RIR', 'RPE', '%RM'];

/** Una sola letra (A-Z, en mayúscula) o '' si no es un grupo válido. */
function letraDeGrupo(valor) {
  const letra = texto(valor).trim().toUpperCase();
  return /^[A-Z]$/.test(letra) ? letra : '';
}

/**
 * Convierte la marca vieja `isSuperset` (del prototipo) en grupos: un ejercicio marcado va
 * con el siguiente, y marcas seguidas se encadenan (triserie). Cada cadena recibe la primera
 * letra libre del bloque. Una marca en el último ejercicio queda sin grupo.
 * Solo aplica a ejercicios que no traen `group`.
 */
function convertirMarcasViejas(crudos, ejercicios) {
  const ocupadas = new Set(ejercicios.map((e) => e.group).filter(Boolean));
  const siguienteLibre = () => [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((l) => !ocupadas.has(l)) ?? '';
  const sinGrupo = (i) => crudos[i].group === undefined;
  let letra = '';
  for (let i = 0; i < crudos.length; i++) {
    const marcado = sinGrupo(i) && Boolean(crudos[i].isSuperset);
    if (marcado && i + 1 < crudos.length && sinGrupo(i + 1)) {
      if (!letra) {
        letra = siguienteLibre();
        ocupadas.add(letra);
      }
      ejercicios[i].group = letra;
      ejercicios[i + 1].group = letra;
    } else {
      letra = '';
    }
  }
}
const texto = (v) => (v === undefined || v === null ? '' : String(v));
const esObjeto = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Valida y completa un plan que viene de afuera (localStorage, un JSON importado o el
 * prototipo del entrenador). Devuelve un plan nuevo con todos los campos; no modifica `dato`.
 * - ids: los numéricos pasan a texto; los faltantes o repetidos se reemplazan.
 * - días y bloques null (huecos) se reemplazan por vacíos para no correr las posiciones.
 * - ejercicios null se descartan; el campo viejo `intensity` pasa a `intensityValue`.
 * @returns {PlanEntrenamiento}
 */
export function normalizarPlan(dato) {
  if (!esObjeto(dato)) throw new TypeError('El plan debe ser un objeto');
  if (dato.weeks !== undefined && !Array.isArray(dato.weeks)) throw new TypeError('weeks debe ser una lista');

  const usados = new Set();
  const id = (v) => {
    const candidato = v === undefined || v === null || v === '' ? '' : String(v);
    const final = candidato && !usados.has(candidato) ? candidato : nuevoId();
    usados.add(final);
    return final;
  };

  const ejercicio = (e) => ({
    id: id(e.id),
    name: texto(e.name),
    sets: texto(e.sets),
    reps: texto(e.reps),
    intensityType: TIPOS_INTENSIDAD.includes(e.intensityType) ? e.intensityType : 'RIR',
    intensityValue: texto(e.intensityValue ?? e.intensity),
    intensidadPorSerie: (Array.isArray(e.intensidadPorSerie)
      ? e.intensidadPorSerie
      : Array.isArray(e.rpePorSerie)
        ? e.rpePorSerie
        : []
    )
      .slice(0, 12)
      .map(texto),
    usaKg: e.usaKg === true,
    kgPorSerie: (Array.isArray(e.kgPorSerie) ? e.kgPorSerie : []).slice(0, 12).map(texto),
    tech: texto(e.tech),
    rest: texto(e.rest),
    notes: texto(e.notes),
    group: letraDeGrupo(e.group),
  });

  const bloque = (b) => {
    const x = esObjeto(b) ? b : {};
    const crudos = (Array.isArray(x.exercises) ? x.exercises : []).filter(esObjeto);
    const exercises = crudos.map(ejercicio);
    convertirMarcasViejas(crudos, exercises);
    return { id: id(x.id), type: texto(x.type) || 'fuerza', exercises };
  };

  const dia = (d, i) => {
    const x = esObjeto(d) ? d : {};
    return {
      id: id(x.id),
      name: texto(x.name) || `Día ${i + 1}`,
      blocks: (Array.isArray(x.blocks) ? x.blocks : []).map(bloque),
    };
  };

  const semana = (w, i) => {
    const x = esObjeto(w) ? w : {};
    return {
      id: id(x.id),
      name: texto(x.name) || `Semana ${i + 1}`,
      objective: texto(x.objective),
      targetVolume: texto(x.targetVolume),
      days: (Array.isArray(x.days) ? x.days : []).map(dia),
    };
  };

  const report = esObjeto(dato.report) ? dato.report : {};
  return {
    macroName: texto(dato.macroName) || 'Nuevo Macrociclo',
    startDate: texto(dato.startDate),
    report: {
      objective: texto(report.objective),
      priorities: (Array.isArray(report.priorities) ? report.priorities : []).filter(esObjeto).map((p) => ({
        id: id(p.id),
        target: texto(p.target),
        progression: texto(p.progression),
      })),
      focus: texto(report.focus),
      evaluation: texto(report.evaluation),
      guidelines: texto(report.guidelines),
    },
    weeks: (dato.weeks ?? []).map(semana),
  };
}

/**
 * Etiquetas de superserie de los ejercicios de un bloque, en orden: los de un mismo grupo se
 * numeran por orden de aparición (A1, A2, A3...); los que no tienen grupo llevan ''.
 * @param {Bloque} bloque
 * @returns {string[]}
 */
export function etiquetasSuperserie(bloque) {
  const vistos = {};
  return bloque.exercises.map((e) => {
    if (!e.group) return '';
    vistos[e.group] = (vistos[e.group] ?? 0) + 1;
    return `${e.group}${vistos[e.group]}`;
  });
}

/** Fechas de inicio y fin del macrociclo (dd/mm/aaaa), o null si no tiene fecha de inicio o semanas. */
export function rangoDelPlan(plan) {
  const partes = (plan.startDate || '').split('-');
  if (partes.length !== 3 || !plan.weeks.length) return null;
  const inicio = new Date(Number(partes[0]), Number(partes[1]) - 1, Number(partes[2]));
  const fin = new Date(inicio);
  fin.setDate(fin.getDate() + plan.weeks.length * 7 - 1);
  const fmt = (d) =>
    `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  return { inicio: fmt(inicio), fin: fmt(fin) };
}

/**
 * Índice de la semana del ciclo que corresponde a `hoy` (AAAA-MM-DD): la primera si el ciclo
 * todavía no empezó, la última si ya terminó, y 0 si el plan no tiene fecha de inicio o semanas.
 */
export function semanaActual(plan, hoy) {
  const inicio = (plan.startDate || '').split('-');
  const actual = hoy.split('-');
  if (inicio.length !== 3 || !plan.weeks.length) return 0;
  // Se compara por día calendario (en UTC) para que el horario de verano no corra un día
  const dia = ([a, m, d]) => Date.UTC(Number(a), Number(m) - 1, Number(d)) / 86_400_000;
  const semana = Math.floor((dia(actual) - dia(inicio)) / 7);
  return Math.min(plan.weeks.length - 1, Math.max(0, semana));
}
