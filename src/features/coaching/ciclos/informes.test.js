import { describe, expect, it } from 'vitest';
import {
  armarFoto,
  cerrarPendientes,
  notasDeSemanas,
  observacionesDeSemanas,
  pendientesDeSemanas,
  planDeSemanas,
  rangoDeSemanas,
  semanasPropuestas,
  textoDeSemanas,
} from './informes.js';

const ej = (id, name, sets = '2') => ({ id, name, sets, reps: '8' });
const dia = (id, name, ...ejercicios) => ({
  id,
  name,
  blocks: [{ id: `b-${id}`, type: 'fuerza', exercises: ejercicios }],
});
const semana = (n, ...dias) => ({ id: `w${n}`, name: `Semana ${n}`, days: dias });
const hecha = (kg = '60') => ({ kg, reps: '8', done: true, skipped: false });
const hecho = (fecha) => ({ fecha, terminadaEn: `${fecha}T20:00:00.000Z`, estado: 'hecha' });

// 4 semanas que arrancan el lunes 19/10/2026; cada una con un día de 2 ejercicios (2 series) y un día vacío
const plan = {
  macroName: 'Fuerza',
  startDate: '2026-10-19',
  weeks: [1, 2, 3, 4].map((n) =>
    semana(n, dia(`d${n}`, 'Lunes', ej(`p${n}`, 'Press'), ej(`s${n}`, 'Sentadilla')), dia(`v${n}`, 'Libre')),
  ),
};

describe('semanasPropuestas', () => {
  it('sin informes propone las primeras 2 semanas', () => {
    expect(semanasPropuestas([], 4)).toEqual({ desde: 1, hasta: 2 });
  });

  it('propone las 2 semanas que siguen al último informe generado (los borradores no cuentan)', () => {
    const informes = [
      { estado: 'generado', desde: 1, hasta: 2 },
      { estado: 'borrador', desde: 3, hasta: 4 },
    ];
    expect(semanasPropuestas(informes, 6)).toEqual({ desde: 3, hasta: 4 });
  });

  it('no se pasa del final del ciclo', () => {
    expect(semanasPropuestas([{ estado: 'generado', desde: 1, hasta: 2 }], 3)).toEqual({ desde: 3, hasta: 3 });
    expect(semanasPropuestas([], 1)).toEqual({ desde: 1, hasta: 1 });
  });

  it('con todo el ciclo informado propone el de cierre: todas las semanas', () => {
    expect(semanasPropuestas([{ estado: 'generado', desde: 3, hasta: 4 }], 4)).toEqual({ desde: 1, hasta: 4 });
  });
});

describe('semanas elegidas', () => {
  it('planDeSemanas deja solo esas semanas', () => {
    expect(planDeSemanas(plan, 2, 3).weeks.map((s) => s.name)).toEqual(['Semana 2', 'Semana 3']);
    expect(planDeSemanas(plan, 2, 3).macroName).toBe('Fuerza');
  });

  it('rangoDeSemanas da las fechas de inicio y fin', () => {
    expect(rangoDeSemanas(plan, 1, 2)).toEqual({ inicio: '19/10/2026', fin: '01/11/2026' });
    expect(rangoDeSemanas(plan, 3, 3)).toEqual({ inicio: '02/11/2026', fin: '08/11/2026' });
    expect(rangoDeSemanas({ ...plan, startDate: '' }, 1, 2)).toBeNull();
  });

  it('textoDeSemanas', () => {
    expect(textoDeSemanas(1, 2)).toBe('Semanas 1 a 2');
    expect(textoDeSemanas(3, 3)).toBe('Semana 3');
  });
});

describe('notasDeSemanas', () => {
  const nota = (diaId, texto) => ({ id: texto, diaId, nota: texto, creadaEn: '2026-10-20T10:00:00Z', autor: 'Juan' });

  it('agrupa las notas de esas semanas por semana y día, en orden del plan', () => {
    const notas = [nota('d2', 'B'), nota('d1', 'A'), nota('d3', 'fuera'), nota('v2', 'C'), nota('d2', 'B2')];
    expect(notasDeSemanas(plan, notas, 1, 2)).toEqual([
      { semana: 'Semana 1', dias: [{ dia: 'Lunes', notas: [notas[1]] }] },
      {
        semana: 'Semana 2',
        dias: [
          { dia: 'Lunes', notas: [notas[0], notas[4]] },
          { dia: 'Libre', notas: [notas[3]] },
        ],
      },
    ]);
  });

  it('sin notas en el rango devuelve una lista vacía', () => {
    expect(notasDeSemanas(plan, [nota('d4', 'X')], 1, 2)).toEqual([]);
  });
});

describe('observacionesDeSemanas', () => {
  it('trae las observaciones del alumno de esas semanas, por semana y día, en el orden del plan', () => {
    const obs = { s2: 'Me dolió la rodilla', p1: 'Liviano', 'ss:p2|s2': 'Muy cansado', p3: 'fuera', s1: '  ' };
    expect(observacionesDeSemanas(plan, obs, 1, 2)).toEqual([
      { semana: 'Semana 1', dias: [{ dia: 'Lunes', items: [{ titulo: 'Press', nota: 'Liviano' }] }] },
      {
        semana: 'Semana 2',
        dias: [
          {
            dia: 'Lunes',
            items: [
              { titulo: 'Superserie: Press + Sentadilla', nota: 'Muy cansado' },
              { titulo: 'Sentadilla', nota: 'Me dolió la rodilla' },
            ],
          },
        ],
      },
    ]);
  });

  it('sin observaciones devuelve una lista vacía', () => {
    expect(observacionesDeSemanas(plan, {}, 1, 4)).toEqual([]);
    expect(observacionesDeSemanas(plan, undefined, 1, 4)).toEqual([]);
  });
});

describe('pendientes y cerrarlos al generar', () => {
  const registro = { p1: { 1: hecha(), 2: { kg: '', reps: '', done: false, skipped: true } }, s1: { 1: hecha() } };
  const sesiones = { d1: hecho('2026-10-19') };

  it('cuenta los días con ejercicios y las series sin marcar en esas semanas', () => {
    // semana 1: el día está hecho, falta 1 serie de Sentadilla; semana 2: el día y sus 4 series
    expect(pendientesDeSemanas(plan, registro, sesiones, 1, 2)).toEqual({ dias: 1, series: 5 });
    expect(pendientesDeSemanas(plan, registro, sesiones, 1, 1)).toEqual({ dias: 0, series: 1 });
  });

  it('marca los días sin marcar como no entrenados y las series sin marcar como no hechas, solo en esas semanas', () => {
    const r = cerrarPendientes(plan, registro, sesiones, 1, 2, {
      hoy: '2026-12-06',
      ahora: '2026-12-06T12:00:00.000Z',
    });
    expect(r.sesiones.d1).toEqual(sesiones.d1); // lo marcado no se toca
    expect(r.sesiones.d2).toEqual({ fecha: '2026-11-01', terminadaEn: '2026-12-06T12:00:00.000Z', estado: 'omitida' });
    expect(r.sesiones.v2).toBeUndefined(); // un día sin ejercicios no cuenta
    expect(r.sesiones.d3).toBeUndefined(); // fuera del rango
    expect(r.registro.p1).toEqual(registro.p1);
    expect(r.registro.s1[1]).toEqual(hecha());
    expect(r.registro.s1[2]).toMatchObject({ done: false, skipped: true });
    expect(r.registro.p2[1]).toMatchObject({ done: false, skipped: true });
    expect(r.registro.s2[2]).toMatchObject({ done: false, skipped: true });
    expect(r.registro.p3).toBeUndefined();
    expect(pendientesDeSemanas(plan, r.registro, r.sesiones, 1, 2)).toEqual({ dias: 0, series: 0 });
  });

  it('la fecha del día no entrenado es el fin de su semana, salvo que todavía no haya llegado (queda hoy)', () => {
    const r = cerrarPendientes(plan, {}, {}, 3, 4, { hoy: '2026-11-10', ahora: 'x' });
    expect(r.sesiones.d3.fecha).toBe('2026-11-08');
    expect(r.sesiones.d4.fecha).toBe('2026-11-10');
    const sinFecha = cerrarPendientes({ ...plan, startDate: '' }, {}, {}, 1, 1, { hoy: '2026-11-10', ahora: 'x' });
    expect(sinFecha.sesiones.d1.fecha).toBe('2026-11-10');
  });

  it('no cambia lo que recibe', () => {
    const copia = structuredClone(registro);
    cerrarPendientes(plan, registro, sesiones, 1, 4, { hoy: '2026-12-06', ahora: 'x' });
    expect(registro).toEqual(copia);
  });
});

describe('armarFoto', () => {
  it('guarda todo lo necesario para rehacer el PDF sin volver a calcular', () => {
    const reporte = { dias: { total: 2 } };
    const notas = [{ semana: 'Semana 1', dias: [] }];
    const foto = armarFoto({
      plan,
      alumno: { name: 'Ana', email: 'ana@x.com' },
      desde: 1,
      hasta: 4,
      reporte,
      notas,
      observaciones: [{ semana: 'Semana 1', dias: [] }],
      fecha: '2026-12-06',
      notasEnPdf: true,
    });
    expect(foto).toEqual({
      version: 1,
      fecha: '2026-12-06',
      alumno: 'Ana',
      ciclo: 'Fuerza',
      desde: 1,
      hasta: 4,
      cierre: true,
      rango: { inicio: '19/10/2026', fin: '15/11/2026' },
      reporte,
      notas,
      observaciones: [{ semana: 'Semana 1', dias: [] }],
      notasEnPdf: true,
    });
    expect(
      armarFoto({ plan, alumno: { email: 'a@x.com' }, desde: 1, hasta: 2, reporte, notas: [], fecha: 'f' }),
    ).toMatchObject({ alumno: 'a@x.com', cierre: false, notasEnPdf: false, observaciones: [] });
  });
});
