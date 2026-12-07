import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../lib/ui.js';
import { crearPlan } from '../entrenamiento/plan.js';
import { ALUMNO, planCompleto } from '../pdf/test-utils.js';
import { repo } from '../repo/index.js';
import { guardarRegistroDe, guardarSesionesDe, sembrarPlan } from '../repo/test-utils.js';
import { abrirReporteDelCiclo } from './reporteVista.js';

vi.mock('../pdf/generar.js', () => ({ generarPdfBlob: vi.fn() }));
vi.mock('../pdf/paginasPdf.js', () => ({ dibujarPaginasPdf: vi.fn() }));

let content;
let alVolver;
beforeEach(() => {
  content = document.createElement('div');
  document.body.appendChild(content);
  alVolver = vi.fn();
});
afterEach(() => {
  document.body.innerHTML = '';
});

const $ = (selector) => content.querySelector(selector);
const $$ = (selector) => [...content.querySelectorAll(selector)];
const texto = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const hecha = (kg, reps = '8') => ({ kg, reps, done: true, skipped: false });
const hecho = (fecha) => ({ fecha, terminadaEn: `${fecha}T20:00:00.000Z`, estado: 'hecha' });

/** El plan de prueba (superserie A: Press banca + Remo, y Fondos) con la semana 2 igual a la 1 pero con ids propios. */
function planDeDosSemanas({ superserie = false } = {}) {
  const plan = planCompleto({ superserie });
  const copia = structuredClone(plan.weeks[0]);
  copia.id = 'w2';
  copia.name = 'Semana 2';
  for (const dia of copia.days) {
    dia.id += '-s2';
    for (const bloque of dia.blocks) {
      bloque.id += '-s2';
      for (const ej of bloque.exercises) ej.id += '-s2';
    }
  }
  plan.weeks[1] = copia;
  return plan;
}
async function abrirReporte({
  registro = {},
  sesiones = {},
  observaciones = {},
  estado = 'activo',
  plan = planDeDosSemanas(),
} = {}) {
  await sembrarPlan(ALUMNO.id, plan);
  await guardarRegistroDe(ALUMNO.id, registro);
  await guardarSesionesDe(ALUMNO.id, sesiones);
  const [ciclo] = await repo.listarCiclos(ALUMNO.id);
  for (const [clave, nota] of Object.entries(observaciones)) await repo.guardarObservacion(ciclo.id, clave, nota);
  await abrirReporteDelCiclo(content, ALUMNO, { ...ciclo, estado }, { alVolver });
}
const resumen = (clave) => texto($(`[data-resumen="${clave}"]`));

describe('reporte del ciclo: encabezado', () => {
  it('muestra el nombre del ciclo, el alumno, las fechas y el estado', async () => {
    await abrirReporte();
    expect($('[data-reporte-titulo]').textContent).toBe('Reporte del ciclo');
    expect($('[data-reporte-ciclo]').textContent).toBe('Hipertrofia base');
    expect(content.textContent).toContain('Franco Soria');
    expect(content.textContent).toContain('19/10/2026');
    expect(content.textContent).toContain('En curso');
  });

  it('un ciclo finalizado se marca como finalizado', async () => {
    await abrirReporte({ estado: 'finalizado' });
    expect(content.textContent).toContain('Finalizado');
  });

  it('«Volver» llama a quien abrió el reporte', async () => {
    await abrirReporte();
    $('[data-click="reporteVolver"]').click();
    expect(alVolver).toHaveBeenCalledTimes(1);
  });

  it('el nombre del ciclo se muestra como texto, sin interpretar HTML', async () => {
    await abrirReporte({ plan: { ...planDeDosSemanas(), macroName: '<img src=x onerror=alert(1)>' } });
    expect($('[data-reporte-ciclo]').textContent).toBe('<img src=x onerror=alert(1)>');
    expect($('img')).toBeNull();
  });
});

describe('reporte del ciclo: resumen', () => {
  it('sin actividad avisa que el alumno todavía no registró nada y muestra todo en cero', async () => {
    await abrirReporte();
    expect($('[data-sin-actividad]')).not.toBeNull();
    expect(resumen('adherencia')).toContain('0 %');
    expect(resumen('adherencia')).toContain('0 de 2 días');
    expect($('[data-mejoras]')).toBeNull();
  });

  it('muestra la adherencia, las series hechas, los días no entrenados y las omitidas', async () => {
    await abrirReporte({
      registro: {
        e1: { 1: hecha('60'), 2: hecha('60'), 3: hecha('60'), 4: { kg: '', reps: '', done: false, skipped: true } },
        e3: { 1: hecha('20') },
      },
      sesiones: {
        d1: hecho('2026-10-19'),
        'd1-s2': { fecha: '2026-10-22', terminadaEn: '2026-10-22T20:00:00.000Z', estado: 'omitida' },
      },
    });
    expect($('[data-sin-actividad]')).toBeNull();
    // 2 semanas × (lunes con 3 ejercicios + jueves sin ejercicios) = 2 días con ejercicios
    expect(resumen('adherencia')).toContain('50 %');
    expect(resumen('adherencia')).toContain('1 de 2 días');
    expect(resumen('series')).toContain('4 de 22');
    expect(resumen('no-entrenados')).toContain('1');
    expect(resumen('omitidas')).toContain('1');
  });

  it('lo que todavía no se terminó se cuenta como pendiente en la adherencia, no como no entrenado', async () => {
    await abrirReporte();
    expect(resumen('adherencia')).toContain('2 pendientes');
    expect(resumen('no-entrenados')).not.toContain('pendiente'); // lo pendiente no es lo mismo que lo no entrenado
    expect(resumen('no-entrenados')).toContain('Ninguno');
  });
});

describe('reporte del ciclo: semana por semana', () => {
  it('muestra cada semana con sus series y el estado de cada día (con la fecha en que se entrenó)', async () => {
    await abrirReporte({
      registro: { e1: { 1: hecha('60'), 2: hecha('60') } },
      sesiones: { d1: hecho('2026-11-02') },
    });
    const semanas = $$('[data-semana]');
    expect(semanas).toHaveLength(2);
    expect(texto(semanas[0])).toContain('Semana 1');
    expect(texto(semanas[0].querySelector('[data-semana-series]'))).toBe('2 / 11 series');
    expect(texto(semanas[0].querySelector('[data-dia-estado="hecho"]'))).toContain('2/11');
    expect(texto(semanas[1].querySelector('[data-dia-estado="pendiente"]'))).toContain('Lunes');
  });

  it('un día no entrenado se marca distinto', async () => {
    await abrirReporte({
      sesiones: { d1: { fecha: '2026-11-04', terminadaEn: '2026-11-04T20:00:00.000Z', estado: 'omitida' } },
    });
    expect($('[data-dia-estado="omitido"]')).not.toBeNull();
  });
});

describe('reporte del ciclo: carga por ejercicio', () => {
  const registroConProgreso = {
    e1: { 1: hecha('60'), 2: hecha('62.5') },
    'e1-s2': { 1: hecha('65'), 2: hecha('67.5') },
    e3: { 1: hecha('20') },
  };
  const tarjetaDe = (nombre) =>
    $$('[data-ejercicio-reporte]').find((t) => t.querySelector('[data-ej-nombre]').textContent === nombre);

  it('une las dos semanas de un ejercicio y muestra de qué peso a qué peso fue', async () => {
    await abrirReporte({ registro: registroConProgreso });
    const press = tarjetaDe('Press banca');
    expect(texto(press.querySelector('[data-ej-peso]'))).toBe('62,5 kg × 8 → 67,5 kg × 8');
    expect(texto(press.querySelector('[data-ej-cambio]'))).toBe('+5 kg (+8 %)');
    expect(texto(press.querySelector('[data-ej-detalle]'))).toContain('2 sesiones');
    expect(texto(press.querySelector('[data-ej-detalle]'))).toContain('mejor 67,5 kg');
  });

  it('un ejercicio con una sola sesión no tiene comparación', async () => {
    await abrirReporte({ registro: registroConProgreso });
    const fondos = tarjetaDe('Fondos');
    expect(texto(fondos.querySelector('[data-ej-peso]'))).toBe('20 kg × 8');
    expect(texto(fondos.querySelector('[data-ej-cambio]'))).toBe('Sin comparación');
  });

  it('un ejercicio sin nada hecho lo dice', async () => {
    await abrirReporte({ registro: registroConProgreso });
    expect(texto(tarjetaDe('Remo con barra').querySelector('[data-ej-peso]'))).toBe('Sin pesos registrados');
  });

  it('si bajó el peso se ve en rojo', async () => {
    await abrirReporte({ registro: { e1: { 1: hecha('70') }, 'e1-s2': { 1: hecha('60') } } });
    const cambio = tarjetaDe('Press banca').querySelector('[data-ej-cambio] span');
    expect(cambio.textContent).toBe('-10 kg (-14 %)');
    expect(cambio.className).toContain('text-red-300');
  });

  it('compara también las repeticiones, aunque una sesión sea sin peso', async () => {
    await abrirReporte({ registro: { e1: { 1: hecha('5', '4') }, 'e1-s2': { 1: hecha('0', '6') } } });
    const press = tarjetaDe('Press banca');
    expect(texto(press.querySelector('[data-ej-peso]'))).toBe('5 kg × 4 → 0 kg × 6');
    const cambio = press.querySelector('[data-ej-cambio] span');
    expect(cambio.textContent).toBe('-5 kg (-100 %) · +2 reps');
    expect(cambio.className).toContain('text-amber-300');
  });

  it('muestra las repeticiones como las anotó el alumno, también las por lado', async () => {
    await abrirReporte({ registro: { e1: { 1: hecha('5', '4/4') }, 'e1-s2': { 1: hecha('0', '6/6') } } });
    expect(texto(tarjetaDe('Press banca').querySelector('[data-ej-peso]'))).toBe('5 kg × 4/4 → 0 kg × 6/6');
  });

  it('cada ejercicio despliega sus sesiones con todas las series', async () => {
    await abrirReporte({
      registro: { e1: { 1: hecha('60', '10'), 2: hecha('62.5', '8') }, 'e1-s2': { 1: hecha('65', '6') } },
    });
    const press = tarjetaDe('Press banca');
    const sesiones = press.querySelector('[data-ej-sesiones]');
    expect(sesiones.hidden).toBe(true);
    const boton = press.querySelector('[data-click="reporteEjercicio"]');
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    boton.click();
    expect(sesiones.hidden).toBe(false);
    expect(boton.getAttribute('aria-expanded')).toBe('true');
    const filas = [...sesiones.querySelectorAll('[data-ej-sesion]')].map(texto);
    expect(filas).toHaveLength(2);
    expect(filas[0]).toContain('Semana 1');
    expect(filas[0]).toContain('60×10 · 62,5×8');
    expect(filas[1]).toContain('65×6');
    boton.click();
    expect(sesiones.hidden).toBe(true);
  });

  it('un ejercicio sin nada hecho no tiene sesiones para desplegar', async () => {
    await abrirReporte({ registro: { e1: { 1: hecha('60') } } });
    expect(tarjetaDe('Remo con barra').querySelector('[data-click="reporteEjercicio"]')).toBeNull();
  });

  it('con el mismo peso y más repeticiones es una mejora', async () => {
    await abrirReporte({ registro: { e1: { 1: hecha('60', '8') }, 'e1-s2': { 1: hecha('60', '10') } } });
    const cambio = tarjetaDe('Press banca').querySelector('[data-ej-cambio] span');
    expect(cambio.textContent).toBe('+2 reps');
    expect(cambio.className).toContain('text-emerald-300');
    expect(texto($('[data-mejora]'))).toContain('+2 reps');
  });

  it('lo que más subió aparece destacado arriba, de mayor a menor', async () => {
    await abrirReporte({
      registro: {
        e1: { 1: hecha('60') },
        'e1-s2': { 1: hecha('66') },
        e2: { 1: hecha('40') },
        'e2-s2': { 1: hecha('50') },
      },
    });
    const mejoras = $$('[data-mejora]').map((m) => texto(m));
    expect(mejoras).toHaveLength(2);
    expect(mejoras[0]).toContain('Remo con barra');
    expect(mejoras[0]).toContain('+10 kg (+25 %)');
    expect(mejoras[1]).toContain('Press banca');
  });

  it('sin ninguna mejora no hay bloque de destacados', async () => {
    await abrirReporte({ registro: { e1: { 1: hecha('60') } } });
    expect($('[data-mejoras]')).toBeNull();
  });

  it('un nombre con la lista de músculos se muestra corto y con el nombre completo al mantener apretado', async () => {
    const plan = planDeDosSemanas();
    plan.weeks[0].days[0].blocks[0].exercises[2].name = 'Fondos - Pecho, tríceps';
    plan.weeks[1].days[0].blocks[0].exercises[2].name = 'Fondos - Pecho, tríceps';
    await abrirReporte({ plan, registro: { e3: { 1: hecha('20') } } });
    const nombre = $$('[data-ej-nombre]').find((n) => n.textContent === 'Fondos');
    expect(nombre.title).toBe('Fondos - Pecho, tríceps');
  });
});

describe('reporte del ciclo: superseries y observaciones del alumno', () => {
  const tarjetaDe = (nombre) =>
    $$('[data-ejercicio-reporte]').find((t) => t.querySelector('[data-ej-nombre]').textContent === nombre);

  it('los ejercicios de una superserie van juntos en un mismo recuadro', async () => {
    await abrirReporte({ plan: planDeDosSemanas({ superserie: true }) });
    const superseries = $$('[data-superserie-reporte]');
    expect(superseries).toHaveLength(1);
    expect(texto(superseries[0].querySelector('[data-ss-titulo]'))).toMatch(/superserie/i);
    expect([...superseries[0].querySelectorAll('[data-ej-nombre]')].map((n) => n.textContent)).toEqual([
      'Press banca',
      'Remo con barra',
    ]);
    expect(tarjetaDe('Fondos').closest('[data-superserie-reporte]')).toBeNull();
  });

  it('sin superseries no hay recuadros de superserie', async () => {
    await abrirReporte();
    expect($$('[data-superserie-reporte]')).toHaveLength(0);
  });

  it('cada observación del alumno aparece en su ejercicio o su superserie, con la semana y el día', async () => {
    await abrirReporte({
      plan: planDeDosSemanas({ superserie: true }),
      sesiones: { d1: hecho('2026-10-19') },
      observaciones: {
        e3: 'Me molestó el codo',
        'e3-s2': '<img src=x onerror=alert(1)>',
        'ss:e1|e2': 'Muy cansado',
      },
    });
    const fondos = texto(tarjetaDe('Fondos').querySelector('[data-ej-observaciones]'));
    expect(fondos).toContain('Semana 1 · Lunes - Torso 19/10');
    expect(fondos).toContain('Me molestó el codo');
    expect(fondos).toContain('<img src=x onerror=alert(1)>');
    expect($('[data-ej-observaciones] img')).toBeNull();
    expect(texto($('[data-superserie-reporte] [data-ss-observaciones]'))).toContain('Muy cansado');
    expect(tarjetaDe('Press banca').querySelector('[data-ej-observaciones]')).toBeNull();
  });
});

describe('reporte del ciclo: secciones plegables y casos raros', () => {
  it('las secciones se pliegan y se abren', async () => {
    await abrirReporte();
    const boton = $('[data-seccion="ejercicios"] [data-click="reporteSeccion"]');
    const cuerpo = $('[data-seccion="ejercicios"] [data-seccion-cuerpo]');
    expect(cuerpo.hidden).toBe(false);
    boton.click();
    expect(cuerpo.hidden).toBe(true);
    expect(boton.getAttribute('aria-expanded')).toBe('false');
    boton.click();
    expect(cuerpo.hidden).toBe(false);
  });

  it('un ciclo sin días con ejercicios avisa que no hay nada para reportar', async () => {
    await abrirReporte({ plan: { ...crearPlan({ fechaInicio: '2026-10-19' }), weeks: [] } });
    expect(content.textContent).toContain('no hay nada para reportar');
    expect($('[data-resumen]')).toBeNull();
  });

  it('si la base falla muestra el error en vez de quedarse cargando', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const falla = vi.spyOn(repo, 'cargarRegistroDelCiclo').mockRejectedValue(new Error('sin conexión'));
    await sembrarPlan(ALUMNO.id, planDeDosSemanas());
    const [ciclo] = await repo.listarCiclos(ALUMNO.id);
    await abrirReporteDelCiclo(content, ALUMNO, ciclo, { alVolver });
    expect(content.textContent).toContain('No se pudo armar el reporte: sin conexión');
    expect(content.textContent).not.toContain('Calculando');
    falla.mockRestore();
    error.mockRestore();
  });
});

describe('reporte del ciclo: exportar a PDF', () => {
  it('el botón genera el PDF con el plan, el alumno, el reporte y el estado del ciclo', async () => {
    const pdf = vi.fn();
    await sembrarPlan(ALUMNO.id, planDeDosSemanas());
    await guardarRegistroDe(ALUMNO.id, { e1: { 1: hecha('60') } });
    const [ciclo] = await repo.listarCiclos(ALUMNO.id);
    await abrirReporteDelCiclo(content, ALUMNO, { ...ciclo, estado: 'finalizado' }, { alVolver, pdf });
    $('[data-click="reportePdf"]').click();
    expect(pdf).toHaveBeenCalledTimes(1);
    const [plan, alumno, reporte, opciones] = pdf.mock.calls[0];
    expect(plan.macroName).toBe('Hipertrofia base');
    expect(alumno).toEqual(ALUMNO);
    expect(reporte.series.hechas).toBe(1);
    expect(opciones).toEqual({ estado: 'finalizado' });
  });

  it('un ciclo sin días con ejercicios no ofrece el PDF', async () => {
    await abrirReporte({ plan: { ...crearPlan({ fechaInicio: '2026-10-19' }), weeks: [] } });
    expect($('[data-click="reportePdf"]')).toBeNull();
  });
});
