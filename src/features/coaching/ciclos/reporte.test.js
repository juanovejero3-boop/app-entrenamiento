import { describe, expect, it } from 'vitest';
import {
  calcularReporte,
  cambioDelEjercicio,
  gruposDeCarga,
  mayoresMejoras,
  textoDeCarga,
  textoDeSeries,
} from './reporte.js';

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
    expect(press).toMatchObject({
      sesiones: 1,
      primero: 60,
      ultimo: 60,
      mejor: 60,
      cambioKg: null,
      cambioPct: null,
      cambioReps: null,
    });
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

  it('guarda las repeticiones de la serie más pesada de cada sesión y cuánto cambiaron', () => {
    const registro = { p1: { 1: serie('60', '10'), 2: serie('62.5', '6') }, p2: { 1: serie('62.5', '8') } };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press).toMatchObject({
      primero: 62.5,
      repsPrimero: 6,
      ultimo: 62.5,
      repsUltimo: 8,
      cambioKg: 0,
      cambioReps: 2,
    });
  });

  it('a igual peso, la serie de la sesión es la de más repeticiones', () => {
    const registro = { p1: { 1: serie('60', '6'), 2: serie('60', '9'), 3: serie('60', '7') } };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press).toMatchObject({ primero: 60, repsPrimero: 9 });
  });

  it('una serie sin peso (peso corporal, 0 kg) también es marca: se compara por kilos y repeticiones', () => {
    // archer push: semana 1 con 5 kg × 4; semana 2 sin peso × 6
    const registro = {
      p1: { 1: serie('5', '4'), 2: serie('5', '4') },
      p2: { 1: serie('0', '6'), 2: { kg: '', reps: '6', done: true, skipped: false } },
    };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press).toMatchObject({
      sesiones: 2,
      primero: 5,
      repsPrimero: 4,
      ultimo: 0,
      repsUltimo: 6,
      mejor: 5,
      cambioKg: -5,
      cambioPct: -100,
      cambioReps: 2,
    });
  });

  it('solo con peso corporal: no hay mejor peso, pero se comparan las repeticiones', () => {
    const registro = { p1: { 1: serie('', '10') }, p2: { 1: serie('0', '12') } };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press).toMatchObject({ primero: 0, ultimo: 0, mejor: null, cambioKg: 0, cambioPct: null, cambioReps: 2 });
  });

  it('una serie marcada sin anotar nada vale 0 kg con las repeticiones del plan', () => {
    const registro = { p1: { 1: serie('', '') }, p2: { 1: serie('60', '8') } };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press).toMatchObject({
      primero: 0,
      repsPrimero: 8,
      ultimo: 60,
      cambioKg: 60,
      cambioPct: null,
      cambioReps: 0,
    });
  });

  it('repeticiones por lado («6/6», «4 c/l», «5 por lado») se comparan por lado', () => {
    // archer push: semana 1 con 5 kg × 4/4; semana 2 sin peso × 6/6
    const registro = {
      p1: { 1: serie('5', '4/4'), 2: serie('5', '4 c/l') },
      p2: { 1: serie('0', '6/6'), 2: serie('', '6 por lado') },
    };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press).toMatchObject({ primero: 5, repsPrimero: 4, ultimo: 0, repsUltimo: 6, cambioKg: -5, cambioReps: 2 });
    // el volumen suma los dos lados
    expect(press.volumen).toBe(5 * 8 * 2);
  });

  it('si un lado hizo menos, cuenta el lado que hizo menos', () => {
    const registro = { p1: { 1: serie('10', '6/5') } };
    expect(calcularReporte(plan, registro, {}).ejercicios[0]).toMatchObject({ repsPrimero: 5, volumen: 110 });
  });

  it('una serie hecha con las repeticiones vacías usa las del plan (como la app al marcarla hecha)', () => {
    const lateral = {
      weeks: [
        semana(1, dia('d1', 'Lunes', ej('a1', 'Archer', '2', { reps: '4/4' }))),
        semana(2, dia('d2', 'Lunes', ej('a2', 'Archer', '2', { reps: '6/6' }))),
      ],
    };
    const registro = { a1: { 1: serie('5', '') }, a2: { 1: serie('0', '') } };
    expect(calcularReporte(lateral, registro, {}).ejercicios[0]).toMatchObject({
      primero: 5,
      repsPrimero: 4,
      repsTextoPrimero: '4/4',
      ultimo: 0,
      repsUltimo: 6,
      repsTextoUltimo: '6/6',
      cambioReps: 2,
    });
  });

  it('guarda cómo se anotaron las repeticiones para mostrarlas, aunque no se puedan comparar', () => {
    const registro = { p1: { 1: serie('10', '20"') }, p2: { 1: serie('12', '8-10') } };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press).toMatchObject({ repsTextoPrimero: '20"', repsTextoUltimo: '8-10', cambioReps: null });
  });

  it('repeticiones por tiempo o en rango no se comparan, pero el peso sí', () => {
    const registro = { p1: { 1: serie('10', '20"') }, p2: { 1: serie('12', '8') } };
    const press = calcularReporte(plan, registro, {}).ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press).toMatchObject({ repsPrimero: null, repsUltimo: 8, cambioKg: 2, cambioReps: null });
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

  it('guarda el detalle de cada sesión: semana, día, fecha y todas sus series hechas', () => {
    const registro = {
      p1: { 1: serie('60', '10'), 2: serie('62.5', '8'), 3: omitida },
      p2: { 1: serie('', '') },
    };
    const press = calcularReporte(plan, registro, { d1: hecho('2026-10-19') }).ejercicios.find(
      (e) => e.nombre === 'Press banca',
    );
    expect(press.detalle).toEqual([
      {
        semana: 'Semana 1',
        dia: 'Lunes',
        fecha: '2026-10-19',
        series: [
          { n: 1, kg: 60, reps: '10' },
          { n: 2, kg: 62.5, reps: '8' },
        ],
      },
      { semana: 'Semana 2', dia: 'Lunes', fecha: null, series: [{ n: 1, kg: 0, reps: '8' }] },
    ]);
  });

  it('las sesiones sin series hechas no entran en el detalle', () => {
    const remo = calcularReporte(plan, { r2: { 1: serie('40') } }, {}).ejercicios.find((e) => e.nombre === 'Remo');
    expect(remo.detalle.map((d) => d.semana)).toEqual(['Semana 2']);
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

describe('calcularReporte: superseries y observaciones del alumno', () => {
  // Press y Remo van en superserie (grupo A) con Plancha suelta en el medio; Curl tiene la letra B solo
  const conSuperserie = {
    weeks: [1, 2].map((n) =>
      semana(
        n,
        dia(
          `d${n}`,
          'Lunes',
          ej(`p${n}`, 'Press', '2', { group: 'A' }),
          ej(`k${n}`, 'Plancha', '2'),
          ej(`r${n}`, 'Remo', '2', { group: 'A' }),
          ej(`c${n}`, 'Curl', '2', { group: 'B' }),
        ),
      ),
    ),
  };
  const sesiones = { d1: hecho('2026-10-19'), d2: hecho('2026-10-26') };

  it('marca los ejercicios que van en superserie y los agrupa en el lugar del primero', () => {
    const r = calcularReporte(conSuperserie, {}, sesiones);
    const [press, plancha, remo, curl] = r.ejercicios;
    expect(press.superserie).toBeTruthy();
    expect(remo.superserie).toBe(press.superserie);
    expect(plancha.superserie).toBeNull();
    expect(curl.superserie).toBeNull(); // una letra sola no es superserie
    expect(r.superseries).toEqual([{ clave: press.superserie, nombres: ['Press', 'Remo'], observaciones: [] }]);
    expect(gruposDeCarga(r).map((g) => [g.superserie?.nombres ?? null, g.ejercicios.map((e) => e.nombre)])).toEqual([
      [
        ['Press', 'Remo'],
        ['Press', 'Remo'],
      ],
      [null, ['Plancha']],
      [null, ['Curl']],
    ]);
  });

  it('cada observación va con su ejercicio o su superserie, con la semana, el día y la fecha', () => {
    const obs = {
      p1: '  Pesado ',
      'ss:p1|r1': 'Muy cansado',
      k2: 'Bien',
      'ss:p2|r2': 'Mejor',
      c1: '   ',
      r9: 'otro ciclo',
    };
    const r = calcularReporte(conSuperserie, {}, sesiones, obs);
    const [press, plancha, remo, curl] = r.ejercicios;
    expect(press.observaciones).toEqual([{ semana: 'Semana 1', dia: 'Lunes', fecha: '2026-10-19', nota: 'Pesado' }]);
    expect(plancha.observaciones).toEqual([{ semana: 'Semana 2', dia: 'Lunes', fecha: '2026-10-26', nota: 'Bien' }]);
    expect(remo.observaciones).toEqual([]);
    expect(curl.observaciones).toEqual([]);
    expect(r.superseries[0].observaciones).toEqual([
      { semana: 'Semana 1', dia: 'Lunes', fecha: '2026-10-19', nota: 'Muy cansado' },
      { semana: 'Semana 2', dia: 'Lunes', fecha: '2026-10-26', nota: 'Mejor' },
    ]);
  });

  it('si la superserie cambia entre semanas, el ejercicio queda en la primera y no se pierde ninguna observación', () => {
    const cambia = {
      weeks: [
        semana(1, dia('d1', 'Lunes', ej('p1', 'Press', '2', { group: 'A' }), ej('r1', 'Remo', '2', { group: 'A' }))),
        semana(2, dia('d2', 'Lunes', ej('p2', 'Press', '2', { group: 'A' }), ej('f2', 'Fondos', '2', { group: 'A' }))),
      ],
    };
    const r = calcularReporte(cambia, {}, sesiones, { 'ss:p2|f2': 'Duro' });
    expect(gruposDeCarga(r).map((g) => g.ejercicios.map((e) => e.nombre))).toEqual([['Press', 'Remo'], ['Fondos']]);
    // Fondos quedó solo: la observación de su superserie va con él, diciendo con quién iba
    expect(r.ejercicios[2].observaciones).toEqual([
      { semana: 'Semana 2', dia: 'Lunes', fecha: '2026-10-26', nota: 'Duro', superserie: 'Press + Fondos' },
    ]);
  });

  it('sin observaciones, las listas quedan vacías', () => {
    const r = calcularReporte(plan, {}, {});
    expect(r.ejercicios.every((e) => e.observaciones.length === 0)).toBe(true);
    expect(r.superseries).toEqual([]);
  });

  it('un reporte guardado antes (sin superseries) se agrupa de a un ejercicio', () => {
    const viejo = { ejercicios: [{ nombre: 'Press' }, { nombre: 'Remo' }] };
    expect(gruposDeCarga(viejo)).toEqual([
      { superserie: null, ejercicios: [{ nombre: 'Press' }] },
      { superserie: null, ejercicios: [{ nombre: 'Remo' }] },
    ]);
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

  it('también cuentan las que subieron repeticiones con el mismo peso, después de las que subieron peso', () => {
    const conReps = [
      { nombre: 'R', cambioKg: 0, cambioPct: 0, cambioReps: 3 },
      { nombre: 'K', cambioKg: 5, cambioPct: 10, cambioReps: -2 },
      { nombre: 'R2', cambioKg: 0, cambioPct: null, cambioReps: 5 },
      { nombre: 'Z', cambioKg: 5, cambioPct: null, cambioReps: null },
      { nombre: 'M', cambioKg: -5, cambioPct: -100, cambioReps: 2 },
    ];
    expect(mayoresMejoras(conReps, 10).map((e) => e.nombre)).toEqual(['Z', 'K', 'R2', 'R']);
  });

  it('sin mejoras devuelve una lista vacía', () => {
    expect(mayoresMejoras([{ nombre: 'X', cambioKg: -1, cambioPct: -2 }])).toEqual([]);
  });
});

describe('textos de la carga', () => {
  it('textoDeCarga: kilos y repeticiones', () => {
    expect(textoDeCarga(62.5, 8)).toBe('62,5 kg × 8');
    expect(textoDeCarga(0, 6)).toBe('0 kg × 6');
    expect(textoDeCarga(10, null)).toBe('10 kg');
    expect(textoDeCarga(0, '6/6')).toBe('0 kg × 6/6');
    expect(textoDeCarga(10, '20"')).toBe('10 kg × 20"');
  });

  it('textoDeSeries: todas las series de una sesión', () => {
    expect(
      textoDeSeries([
        { n: 1, kg: 60, reps: '10' },
        { n: 2, kg: 62.5, reps: '8' },
        { n: 3, kg: 0, reps: '6/6' },
        { n: 4, kg: 20, reps: '' },
      ]),
    ).toBe('60×10 · 62,5×8 · 0×6/6 · 20 kg');
  });

  it('cambioDelEjercicio: qué cambió y hacia dónde', () => {
    expect(cambioDelEjercicio({ cambioKg: null, cambioReps: null })).toBeNull();
    expect(cambioDelEjercicio({ cambioKg: 5, cambioPct: 8, cambioReps: 0 })).toEqual({
      texto: '+5 kg (+8 %)',
      tendencia: 'sube',
    });
    expect(cambioDelEjercicio({ cambioKg: -10, cambioPct: -14, cambioReps: null })).toEqual({
      texto: '-10 kg (-14 %)',
      tendencia: 'baja',
    });
    expect(cambioDelEjercicio({ cambioKg: 0, cambioPct: 0, cambioReps: 2 })).toEqual({
      texto: '+2 reps',
      tendencia: 'sube',
    });
    expect(cambioDelEjercicio({ cambioKg: 0, cambioPct: null, cambioReps: -1 })).toEqual({
      texto: '-1 rep',
      tendencia: 'baja',
    });
    expect(cambioDelEjercicio({ cambioKg: -5, cambioPct: -100, cambioReps: 2 })).toEqual({
      texto: '-5 kg (-100 %) · +2 reps',
      tendencia: 'mixto',
    });
    expect(cambioDelEjercicio({ cambioKg: 5, cambioPct: null, cambioReps: 1 })).toEqual({
      texto: '+5 kg · +1 rep',
      tendencia: 'sube',
    });
    expect(cambioDelEjercicio({ cambioKg: 0, cambioPct: 0, cambioReps: 0 })).toEqual({
      texto: 'Igual',
      tendencia: 'igual',
    });
  });
});
