import { describe, expect, it } from 'vitest';
import { ALUMNO, textoDe } from '../pdf/test-utils.js';
import { armarFoto, notasDeSemanas, planDeSemanas } from './informes.js';
import { docInforme, docReporte } from './pdfReporte.js';
import { calcularReporte } from './reporte.js';

const ej = (id, name) => ({ id, name, sets: '3', reps: '8' });
const dia = (id, name, ...ejercicios) => ({
  id,
  name,
  blocks: [{ id: `b-${id}`, type: 'fuerza', exercises: ejercicios }],
});
const semana = (n, ...dias) => ({ id: `w${n}`, name: `Semana ${n}`, days: dias });
const hecha = (kg) => ({ kg, reps: '8', done: true, skipped: false });

const plan = {
  macroName: 'Hipertrofia base',
  startDate: '2026-10-19',
  weeks: [
    semana(
      1,
      dia('d1', 'Lunes', ej('p1', 'Press banca'), ej('s1', 'Sentadilla - Cuádriceps, glúteo')),
      dia('d2', 'Jueves', ej('r1', 'Remo')),
    ),
    semana(
      2,
      dia('d3', 'Lunes', ej('p2', 'Press banca'), ej('s2', 'Sentadilla - Cuádriceps, glúteo')),
      dia('d4', 'Jueves', ej('r2', 'Remo')),
    ),
  ],
};
const registro = {
  p1: { 1: hecha('60'), 2: hecha('60') },
  p2: { 1: hecha('65') },
  s1: { 1: hecha('80') },
};
const sesiones = {
  d1: { fecha: '2026-10-19', estado: 'hecha' },
  d2: { fecha: '2026-10-22', estado: 'omitida' },
  d3: { fecha: '2026-10-26', estado: 'hecha' },
};
const generar = (extra = {}) => {
  const reporte = calcularReporte(plan, registro, sesiones);
  return docReporte(plan, ALUMNO, reporte, { fecha: '2026-11-06', estado: 'activo', ...extra });
};
const texto = (extra) => textoDe(generar(extra));

describe('PDF del reporte del ciclo', () => {
  it('tiene la marca, la fecha de emisión, el alumno, el ciclo y su estado', () => {
    const t = texto();
    for (const esperado of ['RIME', '2026-11-06', 'Franco Soria', 'Hipertrofia base', 'En curso']) {
      expect(t).toContain(esperado);
    }
  });

  it('un ciclo finalizado se marca como finalizado', () => {
    expect(texto({ estado: 'finalizado' })).toContain('Finalizado');
  });

  it('el resumen trae la adherencia, las series, los días no entrenados y las series omitidas', () => {
    const t = texto();
    expect(t).toMatch(/ADHERENCIA/i);
    expect(t).toContain('50 %');
    expect(t).toContain('2 de 4 días entrenados');
    expect(t).toContain('4 de 18');
  });

  it('el resumen distingue los días no entrenados de los pendientes', () => {
    const t = texto();
    expect(t).toMatch(/1 d[ií]a marcado como no entrenado/i);
    expect(t).toMatch(/1 pendiente/i);
  });

  it('semana por semana: series y estado de cada día con su fecha', () => {
    const t = texto();
    expect(t).toMatch(/SEMANA POR SEMANA/i);
    expect(t).toContain('Semana 1');
    expect(t).toContain('Semana 2');
    expect(t).toContain('Lunes');
    expect(t).toMatch(/hecho/i);
    expect(t).toMatch(/no entrenado/i);
    expect(t).toContain('19/10');
    expect(t).toContain('22/10');
  });

  it('carga por ejercicio: peso inicial y final, cambio y series, con el nombre sin la lista de músculos', () => {
    const t = texto();
    expect(t).toMatch(/CARGA POR EJERCICIO/i);
    expect(t).toContain('Press banca');
    expect(t).toContain('60 kg');
    expect(t).toContain('65 kg');
    expect(t).toContain('+5 kg');
    expect(t).toContain('Sentadilla');
    expect(t).not.toContain('Cuádriceps');
    expect(t).toContain('Sin comparación');
  });

  it('la carga lleva las repeticiones y el cambio de repeticiones', () => {
    const registro2 = { p1: { 1: { ...hecha('5'), reps: '4' } }, p2: { 1: { ...hecha('0'), reps: '6' } } };
    const t = textoDe(
      docReporte(plan, ALUMNO, calcularReporte(plan, registro2, {}), { fecha: '2026-11-06', estado: 'activo' }),
    );
    expect(t).toContain('5 kg × 4 a 0 kg × 6');
    expect(t).toContain('-5 kg (-100 %) · +2 reps');
  });

  it('trae el detalle por sesión de cada ejercicio, con todas las series', () => {
    const registro2 = { p1: { 1: hecha('60'), 2: { ...hecha('62.5'), reps: '6' } }, p2: { 1: hecha('65') } };
    const t = textoDe(
      docReporte(plan, ALUMNO, calcularReporte(plan, registro2, sesiones), { fecha: '2026-11-06', estado: 'activo' }),
    );
    expect(t).toMatch(/DETALLE POR SESI[ÓO]N/i);
    expect(t).toContain('60×8 · 62,5×6');
    expect(t).toContain('Semana 1 · Lunes 19/10');
  });

  it('lo que más subió se destaca si hay mejoras', () => {
    expect(texto()).toMatch(/LO QUE M[ÁA]S SUBI[ÓO]/i);
  });

  it('sin mejoras no hay bloque de destacados', () => {
    const sinMejoras = docReporte(plan, ALUMNO, calcularReporte(plan, {}, {}), {
      fecha: '2026-11-06',
      estado: 'activo',
    });
    expect(textoDe(sinMejoras)).not.toMatch(/LO QUE M[ÁA]S SUBI[ÓO]/i);
  });

  it('un ciclo sin actividad lo aclara', () => {
    const vacio = docReporte(plan, ALUMNO, calcularReporte(plan, {}, {}), { fecha: '2026-11-06', estado: 'activo' });
    expect(textoDe(vacio)).toContain('todavía no registró entrenamientos');
  });

  it('un ciclo sin días con ejercicios avisa que no hay nada para reportar', () => {
    const sinDias = docReporte({ ...plan, weeks: [] }, ALUMNO, calcularReporte({ weeks: [] }, {}, {}), {
      fecha: '2026-11-06',
      estado: 'activo',
    });
    expect(textoDe(sinDias)).toContain('no hay nada para reportar');
  });

  it('lleva título y autor en los metadatos', () => {
    expect(generar().info).toEqual({ title: 'Reporte · Franco Soria · Hipertrofia base', author: 'Prime Physique' });
  });
});

describe('PDF del informe de seguimiento (sale de la foto guardada)', () => {
  const notas = [
    { id: 'n1', diaId: 'd1', nota: 'Llegó con dolor de hombro', creadaEn: '2026-10-19T14:30:00Z', autor: 'Juan Coach' },
    { id: 'n2', diaId: 'd3', nota: 'Fuera del rango', creadaEn: '2026-10-26T14:30:00Z', autor: 'Juan Coach' },
  ];
  const foto = (desde, hasta, extra = {}) =>
    armarFoto({
      plan,
      alumno: ALUMNO,
      desde,
      hasta,
      reporte: calcularReporte(planDeSemanas(plan, desde, hasta), registro, sesiones, { p1: 'Me molestó el codo' }),
      notas: notasDeSemanas(plan, notas, desde, hasta),
      fecha: '2026-11-06',
      ...extra,
    });

  it('tiene el alumno, el ciclo, las semanas con sus fechas y la conclusión', () => {
    const t = textoDe(docInforme(foto(1, 1), 'Buena semana, subimos cargas'));
    for (const esperado of ['2026-11-06', 'Franco Soria', 'Hipertrofia base', 'Semana 1', '19/10/2026', '25/10/2026']) {
      expect(t).toContain(esperado);
    }
    expect(t).toMatch(/informe de seguimiento/i);
    expect(t).toMatch(/conclusión/i);
    expect(t).toContain('Buena semana, subimos cargas');
    expect(t).toMatch(/adherencia/i);
  });

  it('el que abarca todo el ciclo es el informe de cierre', () => {
    expect(textoDe(docInforme(foto(1, 2), ''))).toMatch(/informe de cierre del ciclo/i);
  });

  it('sin conclusión no hay sección de conclusión', () => {
    expect(textoDe(docInforme(foto(1, 1), '   '))).not.toMatch(/conclusión/i);
  });

  it('las notas internas solo van si se pidió, con su día, fecha y autor', () => {
    expect(textoDe(docInforme(foto(1, 1), 'x'))).not.toContain('Llegó con dolor de hombro');
    const t = textoDe(docInforme(foto(1, 1, { notasEnPdf: true }), 'x'));
    expect(t).toMatch(/notas del coach/i);
    expect(t).toContain('Llegó con dolor de hombro');
    expect(t).toContain('Lunes');
    expect(t).toContain('Juan Coach');
    expect(t).not.toContain('Fuera del rango');
  });

  it('las observaciones del alumno van con su ejercicio, con la semana y el día', () => {
    const t = textoDe(docInforme(foto(1, 1), 'x'));
    expect(t).toMatch(/Semana 1 · Lunes 19\/10: Me molestó el codo/);
  });

  it('un informe generado con las observaciones aparte (antes de este cambio) las sigue mostrando', () => {
    const vieja = {
      ...foto(1, 1),
      observaciones: [
        { semana: 'Semana 1', dias: [{ dia: 'Lunes', items: [{ titulo: 'Remo', nota: 'Me dolió la espalda' }] }] },
      ],
    };
    const t = textoDe(docInforme(vieja, 'x'));
    expect(t).toMatch(/observaciones del alumno/i);
    expect(t).toContain('Me dolió la espalda');
  });

  it('los ejercicios de una superserie van juntos, con lo que escribió el alumno de la superserie', () => {
    const conSuperserie = {
      ...plan,
      weeks: [
        semana(1, {
          id: 'd1',
          name: 'Lunes',
          blocks: [
            {
              id: 'b1',
              type: 'fuerza',
              exercises: [
                { ...ej('p1', 'Press banca'), group: 'A' },
                ej('k1', 'Plancha'),
                { ...ej('r1', 'Remo'), group: 'A' },
              ],
            },
          ],
        }),
      ],
    };
    const reporte = calcularReporte(conSuperserie, registro, sesiones, { 'ss:p1|r1': 'Muy cansado' });
    const t = textoDe(docInforme({ ...foto(1, 1), reporte }, 'x'));
    expect(t).toMatch(/Superserie: Press banca \+ Remo/);
    expect(t).toMatch(/Semana 1 · Lunes 19\/10: Muy cansado/);
  });
});
