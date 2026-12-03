import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../lib/ui.js'; // modales propios (alert/confirm) que usa mostrarPdf al fallar
import { generarPdfBlob } from '../pdf/generar.js';
import { ALUMNO, planCompleto } from '../pdf/test-utils.js';
import { clienteDePrueba, repo } from '../repo/index.js';
import { sembrarPlan, registroDe, sesionesDe, guardarRegistroDe, guardarSesionesDe } from '../repo/test-utils.js';
import { abrirPlanAlumno } from './planAlumno.js';

// Solo se reemplaza el motor de PDF y el dibujo de las páginas (pdfmake y pdf.js necesitan el
// navegador real); el documento que se genera se arma con el código real.
vi.mock('../pdf/generar.js', () => ({
  generarPdfBlob: vi.fn(async () => new Blob(['%PDF-1.7'], { type: 'application/pdf' })),
}));
vi.mock('../pdf/paginasPdf.js', () => ({ dibujarPaginasPdf: vi.fn(async () => {}) }));

let content;
beforeEach(() => {
  content = document.createElement('div');
  document.body.appendChild(content);
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.mocked(generarPdfBlob).mockClear();
});

const $ = (selector) => content.querySelector(selector);
const $$ = (selector) => [...content.querySelectorAll(selector)];
const esperar = () => new Promise((r) => setTimeout(r, 0));
const SEMANA_1 = '2026-10-20'; // el plan de prueba arranca el lunes 19/10/2026
const SEMANA_2 = '2026-10-27';

async function guardarPlan(plan = planCompleto({ superserie: false })) {
  await sembrarPlan(ALUMNO.id, plan);
}
const abrir = (opciones = {}) => abrirPlanAlumno(content, ALUMNO, { hoy: SEMANA_1, ...opciones });

/** Simula escribir un valor y salir del campo. */
function escribir(el, valor) {
  el.value = valor;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}
const campo = (ejercicio, serie, nombre) =>
  $(`[data-change="alumnoSerie"][data-e="${ejercicio}"][data-n="${serie}"][data-campo="${nombre}"]`);
const check = (ejercicio, serie) => $(`[data-click="alumnoCheck"][data-e="${ejercicio}"][data-n="${serie}"]`);

describe('vista del alumno: sin plan', () => {
  it('el alumno ve que su entrenador todavía no cargó el plan', async () => {
    await abrir();
    expect(content.textContent).toContain('todavía no cargó tu plan');
    expect($('[data-click="alumnoSemana"]')).toBeNull();
  });

  it('un plan sin semanas cuenta como sin plan', async () => {
    await guardarPlan({ ...planCompleto({ superserie: false }), weeks: [] });
    await abrir();
    expect(content.textContent).toContain('todavía no cargó tu plan');
  });

  it('en modo lectura el coach ve que ese alumno no tiene plan', async () => {
    await abrir({ soloLectura: true });
    expect(content.textContent).toContain('todavía no tiene un plan');
  });
});

describe('vista del alumno: el plan', () => {
  beforeEach(() => guardarPlan());

  it('muestra el macrociclo con sus fechas y duración', async () => {
    await abrir();
    expect(content.textContent).toContain('Hipertrofia base');
    expect(content.textContent).toContain('19/10/2026');
    expect(content.textContent).toContain('01/11/2026');
    expect(content.textContent).toContain('2 semanas');
  });

  it('abre en la semana que corresponde a hoy y la marca como actual', async () => {
    await abrir({ hoy: SEMANA_2 });
    const chips = $$('[data-click="alumnoSemana"]');
    expect(chips.map((c) => c.getAttribute('aria-current'))).toEqual([null, 'true']);
    expect(content.textContent).toContain('Sin días cargados');
  });

  it('deja la semana seleccionada al inicio de la fila, con un scroll suave', async () => {
    const caja = (left) => ({ left, right: left + 120, top: 0, bottom: 40, width: 120, height: 40, x: left, y: 0 });
    const original = HTMLElement.prototype.getBoundingClientRect;
    const scrolls = [];
    const scrollTo = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.matches('[data-click="alumnoSemana"][aria-current="true"]')) return caja(480);
      if (this.querySelector(':scope > [data-click="alumnoSemana"]')) return caja(16);
      return original.call(this);
    };
    HTMLElement.prototype.scrollTo = function (opciones) {
      if (this.querySelector(':scope > [data-click="alumnoSemana"]')) scrolls.push(opciones);
    };
    try {
      await abrir({ hoy: SEMANA_2 });
      expect(scrolls.at(-1)).toEqual({ left: 424, behavior: 'smooth' });
    } finally {
      HTMLElement.prototype.getBoundingClientRect = original;
      HTMLElement.prototype.scrollTo = scrollTo;
    }
  });

  it('en la primera semana muestra su fase, volumen objetivo y días', async () => {
    await abrir();
    expect(content.textContent).toContain('Acumulación');
    expect(content.textContent).toContain('Pecho 12s, Espalda 14s');
    expect($$('[data-click="alumnoDia"]').map((d) => d.textContent.trim())).toEqual([
      'Lunes - Torso',
      'Jueves - Pierna',
    ]);
  });

  it('cambiar de semana y de día muestra su contenido', async () => {
    await abrir();
    expect($('[data-ejercicio="e1"]')).not.toBeNull();

    $('[data-click="alumnoDia"][data-d="1"]').click();
    expect($('[data-ejercicio]')).toBeNull();
    expect(content.textContent).toContain('Sin ejercicios cargados');

    $('[data-click="alumnoSemana"][data-w="1"]').click();
    expect(content.textContent).toContain('Sin días cargados');

    $('[data-click="alumnoSemana"][data-w="0"]').click();
    expect($('[data-ejercicio="e1"]')).not.toBeNull(); // vuelve al primer día de esa semana
    expect($('[data-click="alumnoDia"][data-d="0"]').getAttribute('aria-current')).toBe('true');
  });

  it('cada ejercicio muestra series, reps, intensidad, descanso, técnica y notas', async () => {
    await abrir();
    const press = $('[data-ejercicio="e1"]').textContent;
    expect(press).toContain('Press banca');
    expect(press).toContain('8-10');
    expect(press).toContain('RIR 2');
    expect(press).toContain('2 min');
    const fondos = $('[data-ejercicio="e3"]').textContent;
    expect(fondos).toContain('Rest-Pause');
    expect(fondos).toContain('Pausa abajo');
    const nota = $('[data-ejercicio="e3"] [data-nota-coach]');
    expect(nota.textContent).toContain('Nota del coach');
    expect($('[data-ejercicio="e3"] [data-ej-cuerpo]').contains(nota)).toBe(false);
  });

  it('muestra el tipo de cada bloque', async () => {
    await abrir();
    expect(content.textContent).toContain('Fuerza Máxima');
  });

  it('muestra lo que escribió el entrenador como texto, sin interpretar HTML', async () => {
    const plan = planCompleto({ superserie: false });
    plan.weeks[0].days[0].blocks[0].exercises[0].name = '<img src=x onerror="window.__xss=1"> Press';
    plan.weeks[0].days[0].blocks[0].exercises[0].notes = '<b>fuerte</b>';
    await guardarPlan(plan);
    await abrir();
    expect(content.querySelector('img')).toBeNull();
    expect(content.querySelector('b')).toBeNull();
    expect($('[data-ejercicio="e1"]').textContent).toContain('<b>fuerte</b>');
  });
});

describe('vista del alumno: legibilidad', () => {
  beforeEach(() => guardarPlan());

  it('las insignias de cada ejercicio (reps, intensidad, descanso) se leen grandes y con buen contraste', async () => {
    await abrir();
    const insignias = $$('[data-ejercicio="e1"] [data-insignia]');
    expect(insignias.map((i) => i.textContent)).toEqual(
      expect.arrayContaining(['Reps 8-10', 'RIR 2', 'Descanso 2 min']),
    );
    for (const i of insignias) {
      expect(i.className).toContain('text-sm');
      expect(i.className).toContain('text-gray-100');
    }
  });
});

describe('vista del alumno: registro de series', () => {
  beforeEach(() => guardarPlan());

  it('cada ejercicio tiene una fila por serie', async () => {
    await abrir();
    expect($$('[data-ejercicio="e1"] [data-serie]')).toHaveLength(4); // Press banca: 4 series
    expect($$('[data-ejercicio="e3"] [data-serie]')).toHaveLength(3); // Fondos: 3 series
  });

  it('deja una observación en el ejercicio y se ve al volver a abrir', async () => {
    await abrir();
    $('[data-ejercicio="e1"] [data-click="alumnoObservacion"]').click();
    const cuadro = document.querySelector('#app-modal-overlay [data-observacion]');
    cuadro.value = 'Me molestó el hombro';
    document.querySelector('[data-click="alumnoGuardarObservacion"]').click();
    await esperar();

    expect($('[data-ejercicio="e1"] [data-click="alumnoObservacion"]').getAttribute('data-con-nota')).toBe('true');
    expect(document.getElementById('app-modal-overlay').style.display).toBe('none');

    await abrir();
    $('[data-ejercicio="e1"] [data-click="alumnoObservacion"]').click();
    expect(document.querySelector('#app-modal-overlay [data-observacion]').value).toBe('Me molestó el hombro');
  });

  it('las reps objetivo aparecen como ayuda en el campo de reps', async () => {
    await abrir();
    expect(campo('e1', 1, 'reps').getAttribute('placeholder')).toBe('8-10');
    expect(campo('e1', 1, 'kg').getAttribute('placeholder')).toBe('0');
  });

  it('marcar la serie sin escribir guarda las reps del coach, y los kilos si los cargó', async () => {
    const plan = planCompleto({ superserie: false });
    const press = plan.weeks[0].days[0].blocks[0].exercises[0];
    press.reps = '4/4';
    press.usaKg = true;
    press.kgPorSerie = ['20', '22.5', '22.5', '20'];
    await guardarPlan(plan);
    await abrir();

    expect(campo('e1', 1, 'reps').getAttribute('inputmode')).toBe('text');
    expect(campo('e1', 1, 'reps').value).toBe('');
    expect(campo('e1', 1, 'kg').getAttribute('placeholder')).toBe('20');
    expect(campo('e1', 2, 'kg').getAttribute('placeholder')).toBe('22.5');

    check('e1', 1).click();
    await esperar();
    expect((await registroDe(ALUMNO.id)).e1[1]).toMatchObject({ kg: '20', reps: '4/4', done: true });

    escribir(campo('e1', 2, 'kg'), '25');
    await esperar();
    check('e1', 2).click();
    await esperar();
    expect((await registroDe(ALUMNO.id)).e1[2]).toMatchObject({ kg: '25', reps: '4/4', done: true });
  });

  it('lo que anota se guarda en el registro del alumno y está al volver a abrir', async () => {
    await abrir();
    escribir(campo('e1', 1, 'kg'), '80');
    escribir(campo('e1', 1, 'reps'), '9');
    await esperar();

    expect((await registroDe(ALUMNO.id)).e1[1]).toEqual({ kg: '80', reps: '9', done: false, skipped: false });

    await abrir();
    expect(campo('e1', 1, 'kg').value).toBe('80');
    expect(campo('e1', 1, 'reps').value).toBe('9');
  });

  it('marcar la serie como hecha se guarda, se ve marcada y actualiza el progreso del día', async () => {
    await abrir();
    expect($('[data-progreso]').textContent).toContain('0 / 11');

    check('e1', 1).click();
    await esperar();
    check('e2', 3).click();
    await esperar();

    expect(check('e1', 1).getAttribute('aria-pressed')).toBe('true');
    expect(check('e1', 2).getAttribute('aria-pressed')).toBe('false');
    expect($('[data-progreso]').textContent).toContain('2 / 11');
    const registro = await registroDe(ALUMNO.id);
    expect(registro.e1[1]).toMatchObject({ kg: '0', done: true });
    expect(registro.e2[3].done).toBe(true);

    check('e1', 1).click(); // se puede desmarcar
    await esperar();
    expect($('[data-progreso]').textContent).toContain('1 / 11');
  });

  it('anotar no redibuja la pantalla (no se pierde el foco al pasar de campo)', async () => {
    await abrir();
    const kg = campo('e1', 1, 'kg');
    escribir(kg, '80');
    await esperar();
    check('e1', 2).click();
    await esperar();
    expect(campo('e1', 1, 'kg')).toBe(kg);
  });

  it('el progreso es por día', async () => {
    await abrir();
    check('e1', 1).click();
    await esperar();
    $('[data-click="alumnoDia"][data-d="1"]').click();
    expect($('[data-progreso]')).toBeNull(); // un día sin ejercicios no tiene progreso
  });

  it('si no se puede guardar avisa en lugar de perder el dato en silencio', async () => {
    await abrir();
    vi.spyOn(repo, 'guardarRegistroDelCiclo').mockRejectedValueOnce(new Error('Quota exceeded'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    escribir(campo('e1', 1, 'kg'), '80');
    await esperar();

    expect(document.body.textContent).toContain('No se pudo guardar');
  });
});

describe('modo lectura del coach', () => {
  beforeEach(() => guardarPlan());

  it('muestra el aviso, el botón Volver y no deja anotar', async () => {
    const alVolver = vi.fn();
    await abrir({ soloLectura: true, alVolver });

    expect(content.textContent).toContain('Modo lectura');
    expect($$('[data-change="alumnoSerie"]').every((i) => i.disabled)).toBe(true);
    expect($$('[data-click="alumnoCheck"]').every((b) => b.disabled)).toBe(true);

    $('[data-click="alumnoVolver"]').click();
    expect(alVolver).toHaveBeenCalledTimes(1);
  });

  it('muestra lo que el alumno ya anotó, sin poder cambiarlo', async () => {
    await guardarRegistroDe(ALUMNO.id, { e1: { 1: { kg: '82.5', reps: '8', done: true } } });
    await abrir({ soloLectura: true });

    expect(campo('e1', 1, 'kg').value).toBe('82.5');
    expect(check('e1', 1).getAttribute('aria-pressed')).toBe('true');
    expect($('[data-progreso]').textContent).toContain('1 / 11');
  });

  it('un clic en el check no cambia el registro', async () => {
    await abrir({ soloLectura: true });
    check('e1', 1).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await esperar();
    expect(await registroDe(ALUMNO.id)).toEqual({});
  });

  it('aunque alguien le saque el disabled a un campo, en modo lectura no se guarda', async () => {
    await abrir({ soloLectura: true });
    campo('e1', 1, 'kg').disabled = false; // como desde las herramientas del navegador
    escribir(campo('e1', 1, 'kg'), '99');
    await esperar();
    expect(await registroDe(ALUMNO.id)).toEqual({});
  });

  it('la vista del alumno logueado no tiene aviso de lectura ni botón Volver', async () => {
    await abrir();
    expect(content.textContent).not.toContain('Modo lectura');
    expect($('[data-click="alumnoVolver"]')).toBeNull();
    expect($$('[data-change="alumnoSerie"]').some((i) => i.disabled)).toBe(false);
  });
});

describe('vista del alumno: PDF', () => {
  beforeEach(() => guardarPlan());

  it('el alumno puede ver el plan completo y los lineamientos en PDF', async () => {
    await abrir();

    $('[data-click="alumnoPdf"][data-tipo="entrenamiento"]').click();
    await esperar();
    expect(document.getElementById('pdf-vista-previa').textContent).toContain('PDF del entrenamiento');
    document.querySelector('#pdf-vista-previa [data-click="vistaPreviaCerrar"]').click();

    $('[data-click="alumnoPdf"][data-tipo="lineamientos"]').click();
    await esperar();
    expect(document.getElementById('pdf-vista-previa').textContent).toContain('PDF de lineamientos');
    expect(generarPdfBlob).toHaveBeenCalledTimes(2);
  });

  it('sin lineamientos cargados no ofrece el PDF de lineamientos', async () => {
    const plan = planCompleto({ superserie: false });
    plan.report = { objective: '', priorities: [], focus: '', evaluation: '', guidelines: '' };
    await guardarPlan(plan);
    await abrir();
    expect($('[data-click="alumnoPdf"][data-tipo="lineamientos"]')).toBeNull();
    expect($('[data-click="alumnoPdf"][data-tipo="entrenamiento"]')).not.toBeNull();
  });
});

describe('vista del alumno: video de demostración', () => {
  it('ofrece "Demo" solo para los ejercicios que están en la base de ejercicios con video', async () => {
    const plan = planCompleto({ superserie: false });
    plan.weeks[0].days[0].blocks[0].exercises[0].name = '  02 paused air squat '; // sin importar mayúsculas ni espacios
    await guardarPlan(plan);
    await abrir();

    const demo = $('[data-ejercicio="e1"] [data-click="materialAbrirLink"]');
    expect(demo.dataset.link).toBe('https://www.youtube.com/watch?v=lnMehhkv56Y');
    expect(demo.dataset.nombre).toBe('  02 paused air squat '.trim());
    expect($('[data-ejercicio="e2"] [data-click="materialAbrirLink"]')).toBeNull(); // "Remo con barra"
  });
});

describe('vista del alumno: series con rango y series omitidas', () => {
  beforeEach(() => guardarPlan());
  const omitir = (ejercicio, serie) => $(`[data-click="alumnoOmitir"][data-e="${ejercicio}"][data-n="${serie}"]`);

  it('un ejercicio con rango de series (3-4) muestra una fila por cada serie hasta el máximo', async () => {
    const plan = planCompleto({ superserie: false });
    plan.weeks[0].days[0].blocks[0].exercises[0].sets = '3-4';
    await guardarPlan(plan);
    await abrir();

    expect($$('[data-ejercicio="e1"] [data-serie]')).toHaveLength(4);
    expect($('[data-progreso]').textContent).toContain('0 / 11 series'); // 4 + 4 + 3
  });

  it('cada serie tiene un botón para marcarla como "no la hice", pendiente al principio', async () => {
    await abrir();
    expect($$('[data-click="alumnoOmitir"]')).toHaveLength(11);
    expect(omitir('e1', 1).getAttribute('aria-pressed')).toBe('false');
  });

  it('omitir una serie la marca, se guarda y el progreso cuenta las omitidas', async () => {
    await abrir();
    omitir('e1', 4).click();
    await esperar();

    expect(omitir('e1', 4).getAttribute('aria-pressed')).toBe('true');
    expect(check('e1', 4).getAttribute('aria-pressed')).toBe('false');
    expect((await registroDe(ALUMNO.id)).e1[4]).toMatchObject({ done: false, skipped: true });
    expect($('[data-progreso]').textContent).toContain('0 / 11 series · 1 omitida');

    omitir('e2', 4).click();
    await esperar();
    expect($('[data-progreso]').textContent).toContain('2 omitidas');
  });

  it('hecha y omitida se excluyen: marcar una desmarca la otra', async () => {
    await abrir();
    check('e1', 1).click();
    await esperar();
    omitir('e1', 1).click();
    await esperar();
    expect(check('e1', 1).getAttribute('aria-pressed')).toBe('false');
    expect(omitir('e1', 1).getAttribute('aria-pressed')).toBe('true');
    expect($('[data-progreso]').textContent).toContain('0 / 11 series · 1 omitida');

    check('e1', 1).click();
    await esperar();
    expect(omitir('e1', 1).getAttribute('aria-pressed')).toBe('false');
    expect(check('e1', 1).getAttribute('aria-pressed')).toBe('true');
    expect($('[data-progreso]').textContent).toBe('1 / 11 series');
  });

  it('tocar de nuevo "no la hice" la devuelve a pendiente', async () => {
    await abrir();
    omitir('e1', 1).click();
    await esperar();
    omitir('e1', 1).click();
    await esperar();
    expect(omitir('e1', 1).getAttribute('aria-pressed')).toBe('false');
    expect((await registroDe(ALUMNO.id)).e1[1].skipped).toBe(false);
    expect($('[data-progreso]').textContent).toBe('0 / 11 series');
  });

  it('lo omitido se ve al volver a abrir y no redibuja la pantalla al marcarlo', async () => {
    await abrir();
    const kg = campo('e1', 1, 'kg');
    omitir('e1', 2).click();
    await esperar();
    expect(campo('e1', 1, 'kg')).toBe(kg);

    await abrir();
    expect(omitir('e1', 2).getAttribute('aria-pressed')).toBe('true');
  });

  it('en modo lectura se ve lo omitido pero no se puede cambiar', async () => {
    await guardarRegistroDe(ALUMNO.id, { e1: { 1: { kg: '', reps: '', done: false, skipped: true } } });
    await abrir({ soloLectura: true });

    expect(omitir('e1', 1).getAttribute('aria-pressed')).toBe('true');
    expect($$('[data-click="alumnoOmitir"]').every((b) => b.disabled)).toBe(true);

    omitir('e1', 1).disabled = false; // como desde las herramientas del navegador
    omitir('e1', 1).click();
    await esperar();
    expect((await registroDe(ALUMNO.id)).e1[1].skipped).toBe(true); // sigue igual
  });
});

describe('vista del alumno: botón Volver', () => {
  beforeEach(() => guardarPlan());

  it('con alVolver pero sin modo lectura muestra Volver y no el aviso de lectura (es el plan propio)', async () => {
    const alVolver = vi.fn();
    await abrir({ alVolver });

    expect(content.textContent).not.toContain('Modo lectura');
    $('[data-click="alumnoVolver"]').click();
    expect(alVolver).toHaveBeenCalledTimes(1);
    expect($$('[data-change="alumnoSerie"]').some((i) => i.disabled)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Terminar sesión
// ---------------------------------------------------------------------------

/** Responde el modal de confirmación de la app (Confirmar / Cancelar) y devuelve su texto. */
async function responderConfirmacion(acepta) {
  const modal = document.getElementById('app-modal-overlay-aux');
  const texto = modal.textContent;
  modal.querySelector(`[data-click="resolverModal"][data-valor="${acepta}"]`).click();
  await esperar();
  return texto;
}
const textoDelAviso = () => document.getElementById('app-modal-overlay-aux')?.textContent ?? '';

/** El primer día con un solo ejercicio de 1 serie (para terminarlo sin series pendientes). */
function planDeUnaSerie() {
  const plan = planCompleto({ superserie: false });
  plan.weeks[0].days[0].blocks[0].exercises = [{ ...plan.weeks[0].days[0].blocks[0].exercises[0], sets: '1' }];
  return plan;
}
const fechaDeSesion = () => $('[data-fecha-sesion]');
const terminar = async () => {
  $('[data-click="alumnoTerminar"]').click();
  await esperar();
};
const barra = () => ({
  hechas: $('[data-progreso-barra]').style.width,
  omitidas: $('[data-progreso-omitidas]').style.width,
});

describe('vista del alumno: terminar sesión', () => {
  beforeEach(() => guardarPlan());

  it('cada día con ejercicios tiene un botón "Terminar sesión" y una fecha que arranca en hoy', async () => {
    await abrir();
    expect($('[data-click="alumnoTerminar"]').textContent).toContain('Terminar sesión');
    expect(fechaDeSesion().value).toBe(SEMANA_1);
    expect(fechaDeSesion().max).toBe(SEMANA_1); // no deja elegir una fecha futura
  });

  it('un día sin ejercicios no tiene botón para terminar', async () => {
    await abrir();
    $('[data-click="alumnoDia"][data-d="1"]').click();
    expect($('[data-click="alumnoTerminar"]')).toBeNull();
  });

  it('sin series pendientes termina directo: guarda el día con su fecha y lo muestra terminado', async () => {
    await guardarPlan(planDeUnaSerie());
    await abrir();
    check('e1', 1).click();
    await esperar();

    await terminar();

    expect(document.getElementById('app-modal-overlay-aux')).toBeNull(); // no pidió confirmación
    const sesion = (await sesionesDe(ALUMNO.id)).d1;
    expect(sesion.fecha).toBe(SEMANA_1);
    expect(sesion.terminadaEn).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    expect($('[data-sesion-terminada]').textContent).toContain('20/10/2026');
    expect($('[data-click="alumnoTerminar"]')).toBeNull();
  });

  it('con series sin marcar pide confirmación; si se cancela no cambia nada', async () => {
    await abrir();
    check('e1', 1).click();
    await esperar();

    await terminar();
    const pregunta = await responderConfirmacion(false);

    expect(pregunta).toContain('Quedan 10 series sin marcar');
    expect(pregunta).toContain('omitidas');
    expect(await sesionesDe(ALUMNO.id)).toEqual({});
    expect($('[data-progreso]').textContent).toBe('1 / 11 series');
  });

  it('si se confirma, las pendientes pasan a omitidas y la sesión queda terminada', async () => {
    await abrir();
    check('e1', 1).click();
    await esperar();

    await terminar();
    await responderConfirmacion(true);

    const registro = await registroDe(ALUMNO.id);
    expect(registro.e1[1]).toMatchObject({ done: true, skipped: false }); // lo hecho sigue hecho
    expect(registro.e1[2]).toMatchObject({ done: false, skipped: true });
    expect(registro.e3[3]).toMatchObject({ skipped: true });
    expect($('[data-progreso]').textContent).toBe('1 / 11 series · 10 omitidas');
    expect((await sesionesDe(ALUMNO.id)).d1.fecha).toBe(SEMANA_1);
  });

  it('la fecha se puede cambiar a un día anterior', async () => {
    await guardarPlan(planDeUnaSerie());
    await abrir();
    check('e1', 1).click();
    await esperar();

    fechaDeSesion().value = '2026-10-18';
    await terminar();

    expect((await sesionesDe(ALUMNO.id)).d1.fecha).toBe('2026-10-18');
    expect($('[data-sesion-terminada]').textContent).toContain('18/10/2026');
  });

  it('no deja terminar con una fecha futura ni sin fecha', async () => {
    await guardarPlan(planDeUnaSerie());
    await abrir();
    check('e1', 1).click();
    await esperar();

    fechaDeSesion().value = '2026-10-21'; // mañana
    await terminar();
    expect(textoDelAviso()).toContain('no puede ser futura');
    expect(await sesionesDe(ALUMNO.id)).toEqual({});
    document.querySelector('#app-modal-overlay-aux [data-click="cerrarModalAux"]').click();

    fechaDeSesion().value = '';
    await terminar();
    expect(textoDelAviso()).toContain('Elegí la fecha');
    expect(await sesionesDe(ALUMNO.id)).toEqual({});
  });

  it('un día terminado queda bloqueado: no se puede anotar ni marcar series', async () => {
    await guardarPlan(planDeUnaSerie());
    await abrir();
    check('e1', 1).click();
    await esperar();
    await terminar();

    expect($$('[data-change="alumnoSerie"]').every((i) => i.disabled)).toBe(true);
    expect($$('[data-click="alumnoCheck"], [data-click="alumnoOmitir"]').every((b) => b.disabled)).toBe(true);

    campo('e1', 1, 'kg').disabled = false; // aunque le saquen el disabled desde las herramientas del navegador
    escribir(campo('e1', 1, 'kg'), '99');
    await esperar();
    expect((await registroDe(ALUMNO.id)).e1[1].kg).toBe('0');
  });

  it('"Reabrir sesión" quita la sesión y deja volver a anotar', async () => {
    await guardarPlan(planDeUnaSerie());
    await abrir();
    check('e1', 1).click();
    await esperar();
    await terminar();

    $('[data-click="alumnoReabrir"]').click();
    await esperar();

    expect(await sesionesDe(ALUMNO.id)).toEqual({});
    expect($('[data-sesion-terminada]')).toBeNull();
    expect($('[data-click="alumnoTerminar"]')).not.toBeNull();
    expect($$('[data-change="alumnoSerie"]').some((i) => i.disabled)).toBe(false);
    expect(check('e1', 1).getAttribute('aria-pressed')).toBe('true'); // lo anotado se conserva
  });

  it('el día terminado se marca en su chip y la semana cuenta los días hechos', async () => {
    const plan = planDeUnaSerie();
    plan.weeks[0].days[1].blocks = [
      { id: 'b9', type: 'fuerza', exercises: [{ id: 'e9', name: 'Peso muerto', sets: '1' }] },
    ];
    await guardarPlan(plan);
    await abrir();
    expect($('[data-click="alumnoDia"][data-d="0"]').dataset.hecho).toBeUndefined();
    expect($('[data-click="alumnoSemana"][data-w="0"]').textContent).not.toContain('días');

    check('e1', 1).click();
    await esperar();
    await terminar();

    expect($('[data-click="alumnoDia"][data-d="0"]').dataset.hecho).toBe('true');
    expect($('[data-click="alumnoDia"][data-d="1"]').dataset.hecho).toBeUndefined();
    expect($('[data-click="alumnoSemana"][data-w="0"]').textContent).toContain('1/1 días'); // sobre los días marcados, no sobre los pendientes
  });

  it('la sesión terminada sigue ahí al volver a abrir la vista', async () => {
    await guardarPlan(planDeUnaSerie());
    await abrir();
    check('e1', 1).click();
    await esperar();
    await terminar();

    await abrir();

    expect($('[data-sesion-terminada]').textContent).toContain('20/10/2026');
  });

  it('si no se puede guardar la sesión avisa en lugar de perderla en silencio', async () => {
    await guardarPlan(planDeUnaSerie());
    await abrir();
    check('e1', 1).click();
    await esperar();
    vi.spyOn(repo, 'guardarSesionesDelCiclo').mockRejectedValueOnce(new Error('Quota exceeded'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await terminar();
    await esperar();

    expect(document.body.textContent).toContain('No se pudo guardar');
  });
});

describe('vista del alumno: barra de progreso con omitidas en rojo', () => {
  beforeEach(() => guardarPlan());

  it('las hechas llenan la barra en verde y las omitidas en rojo, a continuación', async () => {
    await abrir();
    expect(barra()).toEqual({ hechas: '0%', omitidas: '0%' });

    check('e1', 1).click();
    await esperar();
    $('[data-click="alumnoOmitir"][data-e="e1"][data-n="2"]').click();
    await esperar();

    expect(barra()).toEqual({ hechas: '9%', omitidas: '9%' }); // 1 de 11 cada una
  });

  it('al terminar la sesión con pendientes, la barra queda completa (verde + rojo)', async () => {
    await abrir();
    check('e1', 1).click();
    await esperar();
    await terminar();
    await responderConfirmacion(true);

    expect(barra()).toEqual({ hechas: '9%', omitidas: '91%' });
  });

  it('las dos partes nunca pasan del 100 % por el redondeo', async () => {
    const plan = planCompleto({ superserie: false });
    plan.weeks[0].days[0].blocks[0].exercises = [{ ...plan.weeks[0].days[0].blocks[0].exercises[0], sets: '8' }];
    await guardarPlan(plan);
    await abrir();
    for (const n of [1, 2, 3]) check('e1', n).click(); // 3 de 8 = 37,5 -> 38 %
    for (const n of [4, 5, 6, 7, 8]) $(`[data-click="alumnoOmitir"][data-e="e1"][data-n="${n}"]`).click(); // 62,5 -> 63 %
    await esperar();

    const { hechas, omitidas } = barra();
    expect(parseInt(hechas) + parseInt(omitidas)).toBeLessThanOrEqual(100);
  });
});

describe('modo lectura del coach: sesiones', () => {
  beforeEach(() => guardarPlan());

  it('ve que el alumno terminó el día y cuándo, sin botones para cambiarlo', async () => {
    await guardarSesionesDe(ALUMNO.id, { d1: { fecha: '2026-10-19', terminadaEn: '2026-10-19T20:00:00.000Z' } });
    await abrir({ soloLectura: true });

    expect($('[data-sesion-terminada]').textContent).toContain('19/10/2026');
    expect($('[data-click="alumnoReabrir"]')).toBeNull();
    expect($('[data-click="alumnoTerminar"]')).toBeNull();
    expect($('[data-fecha-sesion]')).toBeNull();
    expect($('[data-click="alumnoDia"][data-d="0"]').dataset.hecho).toBe('true');
  });

  it('si el día no se terminó lo dice, sin botón para terminarlo', async () => {
    await abrir({ soloLectura: true });
    expect($('[data-sin-terminar]').textContent).toContain('Sesión sin terminar');
    expect($('[data-click="alumnoTerminar"]')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Día no entrenado
// ---------------------------------------------------------------------------

const noEntrene = async () => {
  $('[data-click="alumnoNoEntrene"]').click();
  await esperar();
};

describe('vista del alumno: día no entrenado', () => {
  beforeEach(() => guardarPlan());

  it('al lado de "Terminar sesión" hay un botón "No entrené este día" que usa la misma fecha', async () => {
    await abrir();
    expect($('[data-click="alumnoNoEntrene"]').textContent).toContain('No entrené este día');
    expect(fechaDeSesion().value).toBe(SEMANA_1);
  });

  it('pide confirmación; si se cancela no cambia nada', async () => {
    await abrir();
    await noEntrene();
    const pregunta = await responderConfirmacion(false);

    expect(pregunta).toContain('11 series');
    expect(pregunta).toContain('omitidas');
    expect(await sesionesDe(ALUMNO.id)).toEqual({});
    expect($('[data-progreso]').textContent).toBe('0 / 11 series');
  });

  it('si se confirma guarda el día como no entrenado, con la fecha elegida, y omite todas las series', async () => {
    await abrir();
    fechaDeSesion().value = '2026-10-18';
    await noEntrene();
    await responderConfirmacion(true);

    const sesion = (await sesionesDe(ALUMNO.id)).d1;
    expect(sesion).toMatchObject({ fecha: '2026-10-18', estado: 'omitida' });
    const registro = await registroDe(ALUMNO.id);
    expect(registro.e1[1]).toMatchObject({ skipped: true, done: false });
    expect(registro.e3[3]).toMatchObject({ skipped: true });
    expect(barra()).toEqual({ hechas: '0%', omitidas: '100%' });
    expect($('[data-sesion-terminada]')).toBeNull();
    expect($('[data-dia-no-entrenado]').textContent).toContain('18/10/2026');
    const marca = $('[data-click="alumnoDia"][aria-current="true"] [data-marca-dia="no"]');
    expect(marca.className).toContain('bg-white');
    expect(marca.className).toContain('text-red-600');
  });

  it('aunque haya series hechas, al no entrenar el día todas pasan a omitidas', async () => {
    await abrir();
    check('e1', 1).click();
    await esperar();
    await noEntrene();
    const pregunta = await responderConfirmacion(true);

    expect(pregunta).toContain('11 series');
    const registro = await registroDe(ALUMNO.id);
    expect(registro.e1[1]).toMatchObject({ done: false, skipped: true });
    expect($('[data-progreso]').textContent).toBe('0 / 11 series · 11 omitidas');
  });

  it('no deja marcar el día con una fecha futura ni sin fecha', async () => {
    await abrir();
    fechaDeSesion().value = '2026-10-21';
    await noEntrene();
    expect(textoDelAviso()).toContain('no puede ser futura');
    expect(await sesionesDe(ALUMNO.id)).toEqual({});
    document.querySelector('#app-modal-overlay-aux [data-click="cerrarModalAux"]').click();

    fechaDeSesion().value = '';
    await noEntrene();
    expect(textoDelAviso()).toContain('Elegí la fecha');
  });

  it('el día queda bloqueado y su chip lleva una marca propia (no la de día hecho)', async () => {
    await abrir();
    await noEntrene();
    await responderConfirmacion(true);

    expect($$('[data-change="alumnoSerie"]').every((i) => i.disabled)).toBe(true);
    expect($('[data-click="alumnoTerminar"]')).toBeNull();
    expect($('[data-click="alumnoNoEntrene"]')).toBeNull();
    const chip = $('[data-click="alumnoDia"][data-d="0"]');
    expect(chip.dataset.hecho).toBeUndefined();
    expect(chip.dataset.noEntrenado).toBe('true');
  });

  it('"Reabrir" lo deja otra vez sin terminar', async () => {
    await abrir();
    await noEntrene();
    await responderConfirmacion(true);

    $('[data-click="alumnoReabrir"]').click();
    await esperar();

    expect(await sesionesDe(ALUMNO.id)).toEqual({});
    expect($('[data-dia-no-entrenado]')).toBeNull();
    expect($('[data-click="alumnoNoEntrene"]')).not.toBeNull();
    expect($('[data-click="alumnoDia"][data-d="0"]').dataset.noEntrenado).toBeUndefined();
  });

  it('el contador de la semana cuenta los entrenados sobre los marcados (entrenados y no entrenados)', async () => {
    const plan = planDeUnaSerie();
    plan.weeks[0].days[1].blocks = [
      { id: 'b9', type: 'fuerza', exercises: [{ id: 'e9', name: 'Peso muerto', sets: '1' }] },
    ];
    await guardarPlan(plan);
    await abrir();
    await noEntrene();
    await responderConfirmacion(true);
    expect($('[data-click="alumnoSemana"][data-w="0"]').textContent).toContain('0/1 días');

    $('[data-click="alumnoDia"][data-d="1"]').click();
    check('e9', 1).click();
    await esperar();
    await terminar();

    expect($('[data-click="alumnoSemana"][data-w="0"]').textContent).toContain('1/2 días');
  });

  it('el coach en modo lectura ve que no entrenó, sin botones', async () => {
    await guardarSesionesDe(ALUMNO.id, {
      d1: { fecha: '2026-10-19', terminadaEn: '2026-10-19T20:00:00.000Z', estado: 'omitida' },
    });
    await abrir({ soloLectura: true });

    expect($('[data-dia-no-entrenado]').textContent).toContain('19/10/2026');
    expect($('[data-click="alumnoReabrir"]')).toBeNull();
    expect($('[data-click="alumnoNoEntrene"]')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Barra fija y ejercicios plegables
// ---------------------------------------------------------------------------

describe('vista del alumno: barra fija de semanas y días', () => {
  beforeEach(() => guardarPlan());

  it('las semanas y los días van en una barra que queda pegada al tope al scrollear', async () => {
    await abrir();
    const barra = $('[data-barra-fija]');

    expect(barra.className).toContain('sticky');
    expect(barra.className).toContain('top-0');
    expect(barra.querySelectorAll('[data-click="alumnoSemana"]')).toHaveLength(2);
    expect(barra.querySelectorAll('[data-click="alumnoDia"]')).toHaveLength(2);
  });

  it('el contador de series del día va en la barra, así se ve siempre', async () => {
    await abrir();
    const barra = $('[data-barra-fija]');
    expect(barra.querySelector('[data-progreso]').textContent).toBe('0 / 11 series');
    expect(barra.querySelector('[data-progreso-barra]')).not.toBeNull();
    expect(barra.querySelector('[data-progreso-omitidas]')).not.toBeNull();
    expect($$('[data-progreso]')).toHaveLength(1); // y no está repetido en el día
  });

  it('el contador sigue el avance de las series y el cambio de día', async () => {
    await abrir();
    check('e1', 1).click();
    await esperar();
    expect($('[data-barra-fija] [data-progreso]').textContent).toBe('1 / 11 series');

    $('[data-click="alumnoDia"][data-d="1"]').click(); // el día 2 del plan de prueba no tiene ejercicios
    expect($('[data-barra-fija] [data-progreso]')).toBeNull();

    $('[data-click="alumnoDia"][data-d="0"]').click();
    expect($('[data-barra-fija] [data-progreso]').textContent).toBe('1 / 11 series');
  });

  it('un día sin ejercicios no muestra contador en la barra', async () => {
    await guardarPlan({
      ...planCompleto({ superserie: false }),
      weeks: [{ ...planCompleto({ superserie: false }).weeks[0], days: [{ id: 'dv', name: 'Vacío', blocks: [] }] }],
    });
    await abrir();
    expect($('[data-barra-fija]')).not.toBeNull();
    expect($('[data-barra-fija] [data-progreso]')).toBeNull();
  });

  it('los ejercicios y el resto del día quedan fuera de la barra (son lo que scrollea)', async () => {
    await abrir();
    const barra = $('[data-barra-fija]');
    expect(barra.querySelector('[data-ejercicio]')).toBeNull();
    expect(barra.querySelector('[data-click="alumnoEjerciciosTodos"]')).toBeNull();
  });

  it('la barra se mantiene al cambiar de día y de semana', async () => {
    await abrir();
    $('[data-click="alumnoDia"][data-d="1"]').click();
    expect($$('[data-barra-fija]')).toHaveLength(1);
    expect($('[data-barra-fija] [data-click="alumnoDia"][aria-current="true"]').dataset.d).toBe('1');

    $('[data-click="alumnoSemana"][data-w="1"]').click(); // la semana 2 del plan de prueba no tiene días
    expect($$('[data-barra-fija]')).toHaveLength(1);
    expect($('[data-barra-fija] [data-click="alumnoSemana"][aria-current="true"]').dataset.w).toBe('1');
  });

  it('en modo lectura del coach también está', async () => {
    await abrir({ soloLectura: true });
    expect($('[data-barra-fija] [data-click="alumnoDia"]')).not.toBeNull();
  });
});

describe('vista del alumno: ejercicios plegables', () => {
  beforeEach(() => guardarPlan());

  const ejercicio = (id) => $(`[data-ejercicio="${id}"]`);
  const cuerpo = (id) => ejercicio(id).querySelector('[data-ej-cuerpo]');
  const encabezado = (id) => ejercicio(id).querySelector('[data-click="alumnoEjercicio"]');
  const alternar = async (id) => {
    encabezado(id).click();
    await esperar();
  };

  it('los ejercicios arrancan plegados: se ve el nombre y los datos, no las series', async () => {
    await abrir();

    expect(cuerpo('e1').hidden).toBe(true);
    expect(encabezado('e1').getAttribute('aria-expanded')).toBe('false');
    expect(encabezado('e1').textContent).toContain('Press banca');
    expect(ejercicio('e1').textContent).toContain('Reps 8-10');
    expect(ejercicio('e1').querySelector('[data-insignia]')).not.toBeNull();
  });

  it('tocar el ejercicio lo abre y tocarlo de nuevo lo pliega', async () => {
    await abrir();

    await alternar('e1');
    expect(cuerpo('e1').hidden).toBe(false);
    expect(encabezado('e1').getAttribute('aria-expanded')).toBe('true');
    expect(cuerpo('e2').hidden).toBe(true); // los demás siguen plegados

    await alternar('e1');
    expect(cuerpo('e1').hidden).toBe(true);
    expect(encabezado('e1').getAttribute('aria-expanded')).toBe('false');
  });

  it('abrir un ejercicio no redibuja la pantalla (no se pierde lo que se está haciendo)', async () => {
    await abrir();
    const antes = ejercicio('e2');
    await alternar('e1');
    expect(ejercicio('e2')).toBe(antes);
  });

  it('lo que se abrió sigue abierto al cambiar de día y volver', async () => {
    await abrir();
    await alternar('e1');

    $('[data-click="alumnoDia"][data-d="1"]').click();
    $('[data-click="alumnoDia"][data-d="0"]').click();

    expect(cuerpo('e1').hidden).toBe(false);
    expect(cuerpo('e2').hidden).toBe(true);
  });

  it('el botón de Demo queda a la vista y no pliega ni abre el ejercicio', async () => {
    await abrir();
    const demo = ejercicio('e1').querySelector('[data-click="materialAbrirLink"]');
    if (demo) expect(encabezado('e1').contains(demo)).toBe(false); // es un botón aparte, no está dentro del que pliega
  });

  it('"Abrir todos" despliega todos los ejercicios del día y pasa a decir "Plegar todos"', async () => {
    await abrir();
    const todos = () => $('[data-click="alumnoEjerciciosTodos"]');
    expect(todos().textContent).toContain('Abrir todos');

    todos().click();
    await esperar();
    expect($$('[data-ej-cuerpo]').every((c) => !c.hidden)).toBe(true);
    expect(todos().textContent).toContain('Plegar todos');

    todos().click();
    await esperar();
    expect($$('[data-ej-cuerpo]').every((c) => c.hidden)).toBe(true);
    expect(todos().textContent).toContain('Abrir todos');
  });

  it('si se abren todos a mano el botón cambia a "Plegar todos"', async () => {
    await abrir();
    for (const c of $$('[data-ej-cuerpo]'))
      c.closest('[data-ejercicio]').querySelector('[data-click="alumnoEjercicio"]').click();
    await esperar();
    expect($('[data-click="alumnoEjerciciosTodos"]').textContent).toContain('Plegar todos');
  });

  it('el encabezado muestra cuántas series se hicieron y se actualiza al marcarlas', async () => {
    await abrir();
    const resumen = () => ejercicio('e1').querySelector('[data-ej-resumen]');
    expect(resumen().textContent).toBe('0/4');
    expect(resumen().dataset.completo).toBeUndefined();

    await alternar('e1');
    check('e1', 1).click();
    await esperar();
    expect(resumen().textContent).toBe('1/4');

    for (const n of [2, 3, 4]) check('e1', n).click();
    await esperar();
    expect(resumen().textContent).toBe('4/4');
    expect(resumen().dataset.completo).toBe('true');

    check('e1', 4).click(); // la desmarca
    await esperar();
    expect(resumen().dataset.completo).toBeUndefined();
  });

  it('las series omitidas se cuentan aparte en el encabezado', async () => {
    await abrir();
    await alternar('e1');
    check('e1', 1).click();
    $('[data-click="alumnoOmitir"][data-e="e1"][data-n="2"]').click();
    await esperar();
    expect(ejercicio('e1').querySelector('[data-ej-resumen]').textContent).toBe('1/4 · 1 omitida');
  });

  it('un día terminado conserva el resumen y los ejercicios se pueden seguir abriendo para consultarlos', async () => {
    await guardarPlan(planDeUnaSerie());
    await abrir();
    await alternar('e1');
    check('e1', 1).click();
    await esperar();
    await terminar();

    expect(ejercicio('e1').querySelector('[data-ej-resumen]').textContent).toBe('1/1');
    expect(cuerpo('e1').hidden).toBe(false); // el estado abierto se mantiene al redibujar
    await alternar('e1');
    expect(cuerpo('e1').hidden).toBe(true);
  });

  it('en modo lectura del coach también se pliegan y abren', async () => {
    await abrir({ soloLectura: true });
    expect(cuerpo('e1').hidden).toBe(true);
    await alternar('e1');
    expect(cuerpo('e1').hidden).toBe(false);
  });

  it('cada ciclo tiene sus ejercicios abiertos por separado', async () => {
    await abrir();
    await alternar('e1');
    const otro = document.createElement('div');
    document.body.appendChild(otro);
    await abrirPlanAlumno(otro, ALUMNO, { hoy: SEMANA_1 });
    expect(otro.querySelector('[data-ejercicio="e1"] [data-ej-cuerpo]').hidden).toBe(true);
    expect(cuerpo('e1').hidden).toBe(false);
  });
});

describe('vista del alumno: el peso se copia a las series siguientes', () => {
  beforeEach(() => guardarPlan());

  const kgs = (id, cantidad = 4) => Array.from({ length: cantidad }, (_, i) => campo(id, i + 1, 'kg').value);

  it('al cargar los kilos de una serie, las que siguen se completan con el mismo valor', async () => {
    await abrir();
    escribir(campo('e1', 1, 'kg'), '80');
    await esperar();

    expect(kgs('e1')).toEqual(['80', '80', '80', '80']);
  });

  it('el ejemplo del entrenador: 80, después 100 en la segunda y 120 en la tercera', async () => {
    await abrir();
    escribir(campo('e1', 1, 'kg'), '80');
    escribir(campo('e1', 2, 'kg'), '100');
    expect(kgs('e1')).toEqual(['80', '100', '100', '100']);

    escribir(campo('e1', 3, 'kg'), '120');
    await esperar();
    expect(kgs('e1')).toEqual(['80', '100', '120', '120']);
  });

  it('lo copiado también queda guardado', async () => {
    await abrir();
    escribir(campo('e1', 1, 'kg'), '80');
    await esperar();

    const registro = await registroDe(ALUMNO.id);
    expect([1, 2, 3, 4].map((n) => registro.e1[n].kg)).toEqual(['80', '80', '80', '80']);
  });

  it('no se copia a las series que ya se marcaron como hechas ni a las omitidas', async () => {
    await abrir();
    escribir(campo('e1', 2, 'kg'), '100');
    check('e1', 2).click();
    $('[data-click="alumnoOmitir"][data-e="e1"][data-n="3"]').click();
    await esperar();

    escribir(campo('e1', 1, 'kg'), '80');
    await esperar();

    // la 3 recibió el 100 de la 2 antes de omitirla; el 80 ya no la pisa, ni a la hecha (la 2)
    expect(kgs('e1')).toEqual(['80', '100', '100', '80']);
    const registro = await registroDe(ALUMNO.id);
    expect(registro.e1[2]).toMatchObject({ kg: '100', done: true });
    expect(registro.e1[3]).toMatchObject({ kg: '100', skipped: true });
    expect(registro.e1[4].kg).toBe('80');
  });

  it('solo se copian los kilos: las repeticiones de cada serie se anotan por separado', async () => {
    await abrir();
    escribir(campo('e1', 1, 'reps'), '8');
    await esperar();
    expect([1, 2, 3, 4].map((n) => campo('e1', n, 'reps').value)).toEqual(['8', '', '', '']);
  });

  it('borrar los kilos de una serie no borra los de las siguientes', async () => {
    await abrir();
    escribir(campo('e1', 1, 'kg'), '80');
    escribir(campo('e1', 1, 'kg'), '');
    await esperar();
    expect(kgs('e1')).toEqual(['', '80', '80', '80']);
  });

  it('no se copia a otros ejercicios', async () => {
    await abrir();
    escribir(campo('e1', 1, 'kg'), '80');
    await esperar();
    expect(kgs('e2', 3)).toEqual(['', '', '']);
  });

  it('con un rango de series llega hasta la última fila', async () => {
    const plan = planCompleto({ superserie: false });
    plan.weeks[0].days[0].blocks[0].exercises[0].sets = '3-4';
    await guardarPlan(plan);
    await abrir();
    escribir(campo('e1', 2, 'kg'), '60');
    await esperar();
    expect(kgs('e1')).toEqual(['', '60', '60', '60']);
  });

  it('en modo lectura del coach no se copia nada, ni siquiera si le sacan el disabled', async () => {
    await abrir({ soloLectura: true });
    campo('e1', 1, 'kg').disabled = false;
    escribir(campo('e1', 1, 'kg'), '80');
    await esperar();
    expect(kgs('e1')).toEqual(['80', '', '', '']); // lo escrito en el campo, pero sin copiar ni guardar
    expect(await registroDe(ALUMNO.id)).toEqual({});
  });

  it('en un día terminado no se copia ni se guarda nada, ni siquiera si le sacan el disabled', async () => {
    await guardarSesionesDe(ALUMNO.id, {
      d1: { fecha: '2026-10-19', terminadaEn: '2026-10-19T20:00:00.000Z', estado: 'hecha' },
    });
    await abrir();

    campo('e1', 1, 'kg').disabled = false;
    escribir(campo('e1', 1, 'kg'), '99');
    await esperar();

    expect(kgs('e1')).toEqual(['99', '', '', '']);
    expect(await registroDe(ALUMNO.id)).toEqual({});
  });

  it('si no se puede guardar avisa, y lo copiado queda en pantalla para reintentar', async () => {
    await abrir();
    vi.spyOn(repo, 'guardarRegistroDelCiclo').mockRejectedValueOnce(new Error('sin conexión'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    escribir(campo('e1', 1, 'kg'), '80');
    await esperar();
    expect(document.body.textContent).toContain('No se pudo guardar');
    expect(kgs('e1')).toEqual(['80', '80', '80', '80']);
  });
});

describe('vista en vivo del coach', () => {
  let cicloId;
  /** La misma semana 1, con un segundo día que también tiene ejercicios (e9). */
  function planConDosDias() {
    const plan = planCompleto({ superserie: false });
    plan.weeks[0].days[1].blocks = [
      {
        id: 'b9',
        type: 'fuerza',
        exercises: [
          {
            id: 'e9',
            name: 'Sentadilla',
            sets: '3',
            reps: '8',
            intensityType: 'RIR',
            intensityValue: '2',
            tech: '',
            rest: '2 min',
            notes: '',
            group: '',
          },
        ],
      },
    ];
    return plan;
  }
  const hecha = (kg = '80') => ({ kg, reps: '8', done: true, skipped: false });
  const abrirVivo = (extra = {}) =>
    abrir({ soloLectura: true, enVivo: true, esperaEnVivoMs: 0, resaltadoMs: 60, ...extra });
  /** Lo que hace el alumno desde su celular: guarda sus series. */
  const alumnoAnota = (registro) => repo.guardarRegistroDelCiclo(cicloId, registro);
  const chipDia = (d) => $(`[data-barra-fija] [data-click="alumnoDia"][data-d="${d}"]`);
  const cuerpoEj = (id) => $(`[data-ejercicio="${id}"] [data-ej-cuerpo]`);

  beforeEach(async () => {
    await guardarPlan(planConDosDias());
    cicloId = (await repo.listarCiclos(ALUMNO.id))[0].id;
  });

  it('avisa que está observando cambios, es de solo lectura y no tiene el botón de volver', async () => {
    await abrirVivo();
    expect($('[data-en-vivo]').textContent).toContain('Observando cambios');
    expect($('[data-en-vivo]').textContent).not.toContain('En vivo'); // no promete más de lo que hace
    expect($('[data-en-vivo]').textContent).toContain('modo lectura');
    expect($('[data-click="alumnoVolver"]')).toBeNull();
    expect($$('[data-change="alumnoSerie"]').every((i) => i.disabled)).toBe(true);
  });

  it('las series que completa el alumno aparecen solas, sin recargar', async () => {
    await abrirVivo();
    expect(check('e1', 1).getAttribute('aria-pressed')).toBe('false');

    await alumnoAnota({ e1: { 1: hecha('80') } });

    await vi.waitFor(() => expect(check('e1', 1).getAttribute('aria-pressed')).toBe('true'));
    expect(campo('e1', 1, 'kg').value).toBe('80');
    expect($('[data-barra-fija] [data-progreso]').textContent).toBe('1 / 11 series');
    expect($('[data-actualizado]').textContent).toContain('Actualizado');
  });

  it('resalta las series que acaban de cambiar y después deja de resaltarlas', async () => {
    await abrirVivo();
    await alumnoAnota({ e1: { 1: hecha() } });

    await vi.waitFor(() => expect($('[data-serie="e1-1"]').dataset.reciente).toBe('true'));
    expect($('[data-serie="e2-1"]').dataset.reciente).toBeUndefined();
    await vi.waitFor(() => expect($('[data-serie="e1-1"]').dataset.reciente).toBeUndefined());
  });

  it('abre el ejercicio donde el alumno está anotando', async () => {
    await abrirVivo();
    expect(cuerpoEj('e1').hidden).toBe(true);
    await alumnoAnota({ e1: { 1: hecha() } });
    await vi.waitFor(() => expect(cuerpoEj('e1').hidden).toBe(false));
    expect(cuerpoEj('e2').hidden).toBe(true);
  });

  it('cuando el alumno termina el día se ve el aviso, y desaparece si lo reabre', async () => {
    await abrirVivo();
    await repo.guardarSesionesDelCiclo(cicloId, {
      d1: { fecha: '2026-10-20', terminadaEn: '2026-10-20T20:00:00.000Z', estado: 'hecha' },
    });
    await vi.waitFor(() => expect($('[data-sesion-terminada]')).not.toBeNull());
    expect($('[data-click="alumnoDia"][data-d="0"]').dataset.hecho).toBe('true');

    await repo.guardarSesionesDelCiclo(cicloId, {});
    await vi.waitFor(() => expect($('[data-sesion-terminada]')).toBeNull());
  });

  it('sigue al alumno: si anota en otro día, la vista se pasa a ese día', async () => {
    await abrirVivo();
    expect(chipDia(0).getAttribute('aria-current')).toBe('true');

    await alumnoAnota({ e9: { 1: hecha('100') } });

    await vi.waitFor(() => expect(chipDia(1).getAttribute('aria-current')).toBe('true'));
    expect($('[data-serie="e9-1"]').dataset.reciente).toBe('true');
    expect(campo('e9', 1, 'kg').value).toBe('100');
  });

  it('el botón de seguir explica con qué hace y en qué estado está', async () => {
    await abrirVivo();
    const boton = () => $('[data-click="alumnoSeguir"]');
    expect(boton().textContent).toContain('Siguiendo al alumno');
    expect(boton().title).toContain('dejar de acompañar');
    expect(boton().className).toContain('emerald'); // activado: se ve verde

    boton().click();
    expect(boton().textContent).toContain('Seguir al alumno');
    expect(boton().title).toContain('acompañe al alumno');
    expect(boton().className).not.toContain('emerald');
  });

  it('si el coach navega a mano deja de seguir, y puede volver a seguir con el botón', async () => {
    await abrirVivo();
    expect($('[data-click="alumnoSeguir"]').textContent).toContain('Siguiendo');

    $('[data-click="alumnoDia"][data-d="1"]').click(); // el coach elige mirar el día 2
    expect($('[data-click="alumnoSeguir"]').textContent).toContain('Seguir al alumno');

    await alumnoAnota({ e1: { 1: hecha() } }); // el alumno anota en el día 1
    await vi.waitFor(() => expect($('[data-actualizado]')).not.toBeNull()); // la vista ya se actualizó
    expect(chipDia(1).getAttribute('aria-current')).toBe('true'); // pero el coach sigue en el día 2
    expect($('[data-ejercicio="e9"]')).not.toBeNull();
    expect(check('e1', 1)).toBeNull(); // y no lo arrastró al día 1

    $('[data-click="alumnoSeguir"]').click();
    expect($('[data-click="alumnoSeguir"]').textContent).toContain('Siguiendo');
    await alumnoAnota({ e1: { 1: hecha(), 2: hecha() } });
    await vi.waitFor(() => expect(chipDia(0).getAttribute('aria-current')).toBe('true')); // vuelve al día de la actividad
    expect(check('e1', 1).getAttribute('aria-pressed')).toBe('true'); // y ahí se ve lo que ya había anotado
  });

  it('varias anotaciones seguidas se muestran juntas, con una sola recarga', async () => {
    await abrirVivo({ esperaEnVivoMs: 40 });
    const cargas = vi.spyOn(repo, 'cargarRegistroDelCiclo');
    cargas.mockClear();

    await alumnoAnota({ e1: { 1: hecha() } });
    await alumnoAnota({ e1: { 1: hecha(), 2: hecha() } });
    await alumnoAnota({ e1: { 1: hecha(), 2: hecha(), 3: hecha() } });

    await vi.waitFor(() => expect(check('e1', 3).getAttribute('aria-pressed')).toBe('true'));
    expect(cargas).toHaveBeenCalledTimes(1);
  });

  it('si falla una recarga no se rompe y se actualiza con el próximo cambio', async () => {
    await abrirVivo();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(repo, 'cargarRegistroDelCiclo').mockRejectedValueOnce(new Error('sin conexión'));

    await alumnoAnota({ e1: { 1: hecha() } });
    await vi.waitFor(() => expect(error).toHaveBeenCalled());
    expect(check('e1', 1).getAttribute('aria-pressed')).toBe('false'); // todavía no se vio

    await alumnoAnota({ e1: { 1: hecha(), 2: hecha() } });
    await vi.waitFor(() => expect(check('e1', 2).getAttribute('aria-pressed')).toBe('true'));
    expect(check('e1', 1).getAttribute('aria-pressed')).toBe('true');
  });

  describe('suscripción', () => {
    it('escucha mientras la vista está abierta, y abrir de nuevo en el mismo lugar no deja una suscripción de más', async () => {
      await abrirVivo();
      expect(clienteDePrueba.canalesActivos()).toBe(1);
      await abrirVivo();
      expect(clienteDePrueba.canalesActivos()).toBe(1);
    });

    it('si la pantalla se cierra deja de escuchar apenas llega el próximo aviso', async () => {
      await abrirVivo();
      content.remove();
      await alumnoAnota({ e1: { 1: hecha() } });
      await vi.waitFor(() => expect(clienteDePrueba.canalesActivos()).toBe(0));
    });

    it('al abrir otra vista en vivo limpia las de pantallas que ya no están', async () => {
      await abrirVivo();
      content.remove();
      const otra = document.createElement('div');
      document.body.appendChild(otra);
      await abrirPlanAlumno(otra, ALUMNO, { soloLectura: true, enVivo: true, esperaEnVivoMs: 0, hoy: SEMANA_1 });
      expect(clienteDePrueba.canalesActivos()).toBe(1);
    });

    it('sin enVivo, o siendo el propio alumno, no se suscribe a nada', async () => {
      await abrir({ soloLectura: true });
      await abrir({ enVivo: true });
      expect(clienteDePrueba.canalesActivos()).toBe(0);
    });

    it('un alumno sin plan no tiene nada que seguir', async () => {
      await clienteDePrueba.from('training_cycles').delete().eq('id', cicloId);
      await abrirVivo();
      expect(clienteDePrueba.canalesActivos()).toBe(0);
    });
  });
});
