import { describe, expect, it } from 'vitest';
import { calcularReporte, mayoresMejoras } from './reporte.js';

const ej = (id, name, sets = '3', extra = {}) => ({ id, name, sets, reps: '8', ...extra });
const dia = (id, name, ...ejercicios) => ({
  id,
  name,
  blocks: [{ id: `b-${id}`, type: 'fuerza', exercises: ejercicios }],
});
const semana = (n, ...dias) => ({ id: `w${n}`, name: `Semana ${n}`, days: dias });
const serie = (kg, reps = '8') => ({ kg, reps, done: true, skipped: false });
const omitida = { kg: '', reps: '', done: false, skipped: true };
const hecho = (fecha) => ({ fecha, terminadaEn: `${fecha}T20:00:00.000Z`, estado: 'hecha' });
const noEntrenado = (fecha) => ({ fecha, terminadaEn: `${fecha}T20:00:00.000Z`, estado: 'omitida' });

// 2 semanas, 2 días por semana; Press banca y Sentadilla se repiten cada semana (ids propios)
const plan = {
  weeks: [
    semana(
      1,
      dia('d1', 'Lunes', ej('p1', 'Press banca'), ej('s1', 'Sentadilla')),
      dia('d2', 'Jueves', ej('r1', 'Remo')),
    ),
    semana(
      2,
      dia('d3', 'Lunes', ej('p2', 'Press banca'), ej('s2', 'Sentadilla')),
      dia('d4', 'Jueves', ej('r2', 'Remo')),
    ),
  ],
};

describe('calcularReporte: adherencia a los días', () => {
  it('cuenta los días hechos, los no entrenados y los pendientes', () => {
    const r = calcularReporte(
      plan,
      {},
      { d1: hecho('2026-11-02'), d2: noEntrenado('2026-11-05'), d3: hecho('2026-11-09') },
    );
    expect(r.dias).toEqual({ total: 4, hechos: 2, omitidos: 1, pendientes: 1, pct: 50 });
  });

  it('sin ninguna sesión, todo está pendiente y la adherencia es 0 %', () => {
    expect(calcularReporte(plan, {}, {}).dias).toEqual({ total: 4, hechos: 0, omitidos: 0, pendientes: 4, pct: 0 });
  });

  it('un día sin ejercicios no cuenta', () => {
    const conVacio = { weeks: [semana(1, dia('d1', 'Lunes', ej('p1', 'Press')), dia('dv', 'Libre'))] };
    expect(calcularReporte(conVacio, {}, {}).dias.total).toBe(1);
  });

  it('un plan sin días no rompe y no inventa porcentajes', () => {
    const r = calcularReporte({ weeks: [] }, {}, {});
    expect(r.dias).toEqual({ total: 0, hechos: 0, omitidos: 0, pendientes: 0, pct: null });
    expect(r.series.pct).toBeNull();
    expect(r.ejercicios).toEqual([]);
  });

  it('las sesiones de días que ya no existen en el plan se ignoran', () => {
    const r = calcularReporte(plan, {}, { fantasma: hecho('2026-11-02') });
    expect(r.dias.hechos).toBe(0);
  });

  it('informa la primera y la última fecha entrenada', () => {
    const r = calcularReporte(
      plan,
      {},
      { d1: hecho('2026-11-02'), d3: hecho('2026-11-10'), d2: noEntrenado('2026-11-04') },
    );
    expect(r.desde).toBe('2026-11-02');
    expect(r.hasta).toBe('2026-11-10');
    expect(calcularReporte(plan, {}, {}).desde).toBeNull();
  });
});

describe('calcularReporte: series', () => {
  it('cuenta hechas, omitidas y pendientes sobre el total del plan', () => {
    const registro = {
      p1: { 1: serie('60'), 2: serie('60'), 3: omitida },
      s1: { 1: serie('80') },
    };
    const r = calcularReporte(plan, registro, {});
    // total: 2 ejercicios × 3 series × 2 semanas (lunes) + remo 3 × 2 = 18
    expect(r.series).toEqual({ total: 18, hechas: 3, omitidas: 1, pendientes: 14, pct: 17 });
  });

  it('desglosa por semana', () => {
    const registro = { p1: { 1: serie('60'), 2: serie('60'), 3: serie('60') }, r2: { 1: serie('50') } };
    const r = calcularReporte(plan, registro, { d1: hecho('2026-11-02'), d4: hecho('2026-11-12') });
    expect(r.semanas).toHaveLength(2);
    expect(r.semanas[0]).toMatchObject({ nombre: 'Semana 1', series: { hechas: 3, total: 9 } });
    expect(r.semanas[1]).toMatchObject({ nombre: 'Semana 2', series: { hechas: 1, total: 9 } });
    expect(r.semanas[0].dias).toEqual([
      { nombre: 'Lunes', estado: 'hecho', fecha: '2026-11-02' },
      { nombre: 'Jueves', estado: 'pendiente', fecha: null },
    ]);
    expect(r.semanas[1].dias[1]).toEqual({ nombre: 'Jueves', estado: 'hecho', fecha: '2026-11-12' });
  });

  it('un día no entrenado queda como omitido en su semana', () => {
    const r = calcularReporte(plan, {}, { d2: noEntrenado('2026-11-05') });
    expect(r.semanas[0].dias[1]).toEqual({ nombre: 'Jueves', estado: 'omitido', fecha: '2026-11-05' });
  });

  it('un rango de series («3-4») cuenta el máximo, como en la pantalla del alumno', () => {
    const rango = { weeks: [semana(1, dia('d1', 'Lunes', ej('p1', 'Press', '3-4')))] };
    expect(calcularReporte(rango, {}, {}).series.total).toBe(4);
  });
});

describe('calcularReporte: carga por ejercicio', () => {
  it('une las apariciones de un mismo ejercicio a lo largo del ciclo y calcula cuánto subió', () => {
    const registro = {
      p1: { 1: serie('60'), 2: serie('62.5'), 3: serie('62.5') },
      p2: { 1: serie('65'), 2: serie('67.5'), 3: serie('65') },
    };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press).toMatchObject({
      sesiones: 2,
      seriesHechas: 6,
      primero: 62.5,
      ultimo: 67.5,
      mejor: 67.5,
      cambioKg: 5,
      cambioPct: 8,
    });
  });

  it('usa el peso más alto de cada sesión como referencia de esa sesión', () => {
    const registro = { s1: { 1: serie('80'), 2: serie('100'), 3: serie('90') }, s2: { 1: serie('85') } };
    const sentadilla = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Sentadilla');
    expect(sentadilla.primero).toBe(100);
    expect(sentadilla.ultimo).toBe(85);
    expect(sentadilla.cambioKg).toBe(-15);
    expect(sentadilla.cambioPct).toBe(-15);
  });

  it('con una sola sesión con peso no hay cambio que informar', () => {
    const registro = { p1: { 1: serie('60') } };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press).toMatchObject({ sesiones: 1, primero: 60, ultimo: 60, mejor: 60, cambioKg: null, cambioPct: null });
  });

  it('suma el volumen (kg × repeticiones) de las series hechas', () => {
    const registro = { p1: { 1: serie('60', '8'), 2: serie('60', '6'), 3: omitida } };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press.volumen).toBe(60 * 8 + 60 * 6);
  });

  it('acepta coma decimal y deja afuera las repeticiones que no son un número (segundos, rangos)', () => {
    const registro = { p1: { 1: serie('62,5', '8'), 2: serie('60', '20"'), 3: serie('60', '8-10') } };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press.volumen).toBe(62.5 * 8);
    expect(press.mejor).toBe(62.5);
  });

  it('una serie hecha sin peso (peso corporal) cuenta como serie hecha pero no como marca', () => {
    const registro = { p1: { 1: { kg: '', reps: '10', done: true, skipped: false } } };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press).toMatchObject({
      sesiones: 1,
      seriesHechas: 1,
      primero: null,
      ultimo: null,
      mejor: null,
      cambioKg: null,
    });
  });

  it('ignora lo que no se hizo: pesos escritos en series pendientes u omitidas', () => {
    const registro = { p1: { 1: { kg: '100', reps: '', done: false, skipped: false }, 2: omitida } };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press).toMatchObject({ sesiones: 0, seriesHechas: 0, mejor: null });
  });

  it('reconoce el ejercicio aunque cambien mayúsculas, tildes o espacios', () => {
    const otro = {
      weeks: [
        semana(1, dia('d1', 'Lunes', ej('a', 'Sentadilla Búlgara'))),
        semana(2, dia('d2', 'Lunes', ej('b', '  sentadilla bulgara '))),
      ],
    };
    const r = calcularReporte(otro, { a: { 1: serie('30') }, b: { 1: serie('35') } }, {});
    expect(r.ejercicios).toHaveLength(1);
    expect(r.ejercicios[0]).toMatchObject({ sesiones: 2, primero: 30, ultimo: 35, cambioKg: 5 });
  });

  it('los ejercicios van en el orden en que aparecen en el plan', () => {
    expect(calcularReporte(plan, {}, {}).ejercicios.map((e) => e.nombre)).toEqual([
      'Press banca',
      'Sentadilla',
      'Remo',
    ]);
  });

  it('un ejercicio sin nombre no entra', () => {
    const sinNombre = { weeks: [semana(1, dia('d1', 'Lunes', ej('x', '  ')))] };
    expect(calcularReporte(sinNombre, {}, {}).ejercicios).toEqual([]);
  });
});

describe('mayoresMejoras', () => {
  const lista = [
    { nombre: 'A', cambioKg: 5, cambioPct: 8 },
    { nombre: 'B', cambioKg: 10, cambioPct: 20 },
    { nombre: 'C', cambioKg: 0, cambioPct: 0 },
    { nombre: 'D', cambioKg: -5, cambioPct: -4 },
    { nombre: 'E', cambioKg: null, cambioPct: null },
    { nombre: 'F', cambioKg: 2, cambioPct: 3 },
    { nombre: 'G', cambioKg: 1, cambioPct: 1 },
  ];

  it('devuelve las que más subieron en porcentaje, de mayor a menor', () => {
    expect(mayoresMejoras(lista).map((e) => e.nombre)).toEqual(['B', 'A', 'F']);
  });

  it('solo cuenta las que subieron: ni las iguales, ni las que bajaron, ni las sin comparación', () => {
    expect(mayoresMejoras(lista, 10).map((e) => e.nombre)).toEqual(['B', 'A', 'F', 'G']);
  });

  it('sin mejoras devuelve una lista vacía', () => {
    expect(mayoresMejoras([{ nombre: 'X', cambioKg: -1, cambioPct: -2 }])).toEqual([]);
  });
});
