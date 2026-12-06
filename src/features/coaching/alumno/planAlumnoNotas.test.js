// Notas internas del coach debajo de cada día del entrenamiento del alumno: solo en la vista del coach.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../lib/ui.js'; // modales propios (confirm)
import { ALUMNO, planCompleto } from '../pdf/test-utils.js';
import { clienteDePrueba, repo } from '../repo/index.js';
import { sembrarPlan } from '../repo/test-utils.js';
import { abrirPlanAlumno } from './planAlumno.js';

let content;
let cicloId;
beforeEach(async () => {
  content = document.createElement('div');
  document.body.appendChild(content);
  cicloId = await sembrarPlan(ALUMNO.id, planCompleto({ superserie: false }));
});
afterEach(() => {
  document.body.innerHTML = '';
});

const $ = (selector) => content.querySelector(selector);
const $$ = (selector) => [...content.querySelectorAll(selector)];
const esperar = () => new Promise((r) => setTimeout(r, 0));
const SEMANA_1 = '2026-10-20';
const abrirCoach = (extra = {}) =>
  abrirPlanAlumno(content, ALUMNO, { hoy: SEMANA_1, soloLectura: true, notasCoach: true, ...extra });
const modal = () => document.getElementById('app-modal-overlay');
const notas = () => $$('[data-notas-coach] [data-nota]').map((n) => n.querySelector('[data-nota-texto]').textContent);

async function escribirNota(texto) {
  $('[data-click="alumnoNotaNueva"]').click();
  modal().querySelector('[data-nota-campo]').value = texto;
  modal().querySelector('[data-click="alumnoNotaGuardar"]').click();
  await esperar();
  await esperar();
}

async function responderConfirmacion(acepta) {
  const aux = document.getElementById('app-modal-overlay-aux');
  const texto = aux.textContent;
  aux.querySelector(`[data-click="resolverModal"][data-valor="${acepta}"]`).click();
  await esperar();
  await esperar();
  return texto;
}

describe('notas del coach: quién las ve', () => {
  it('el coach ve la sección de notas debajo del día, vacía al principio', async () => {
    await abrirCoach();
    const seccion = $('[data-notas-coach]');
    expect(seccion).not.toBeNull();
    expect(seccion.textContent).toMatch(/notas del coach/i);
    expect(seccion.textContent).toMatch(/el alumno no las ve/i);
    expect(seccion.textContent).toMatch(/sin notas/i);
    // va después de los ejercicios del día
    const ultimoBloque = $$('[data-ejercicio]').at(-1);
    expect(ultimoBloque.compareDocumentPosition(seccion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('el alumno no ve la sección ni se piden las notas (tampoco en sus ciclos anteriores en solo lectura)', async () => {
    await abrirPlanAlumno(content, ALUMNO, { hoy: SEMANA_1 });
    expect($('[data-notas-coach]')).toBeNull();
    await abrirPlanAlumno(content, ALUMNO, { hoy: SEMANA_1, soloLectura: true });
    expect($('[data-notas-coach]')).toBeNull();
    expect(clienteDePrueba.llamadas.some((l) => l.tabla === 'training_notes')).toBe(false);
  });
});

describe('notas del coach: crear y borrar', () => {
  it('escribe una nota en el día y queda con su fecha', async () => {
    await abrirCoach();
    await escribirNota('Llegó con dolor de hombro, bajamos el press');

    expect(notas()).toEqual(['Llegó con dolor de hombro, bajamos el press']);
    expect($('[data-nota] [data-nota-fecha]').textContent).toMatch(/\d{1,2}\/\d{1,2}/);
    expect(modal().style.display).toBe('none');
    expect(clienteDePrueba.tablas.training_notes).toMatchObject([{ cycle_id: cicloId, day_id: 'd1' }]);

    await abrirCoach(); // sigue ahí al volver a entrar
    expect(notas()).toEqual(['Llegó con dolor de hombro, bajamos el press']);
  });

  it('muestra quién la escribió', async () => {
    await repo.agregarNota(cicloId, 'd1', 'Hola');
    clienteDePrueba.tablas.training_notes[0].author_name = 'Juan Coach';
    await abrirCoach();
    expect($('[data-nota]').textContent).toContain('Juan Coach');
  });

  it('cada día muestra solo sus notas, de la más vieja a la más nueva', async () => {
    await repo.agregarNota(cicloId, 'd1', 'Primera');
    await repo.agregarNota(cicloId, 'd2', 'Del jueves');
    await repo.agregarNota(cicloId, 'd1', 'Segunda');
    await abrirCoach();
    expect(notas()).toEqual(['Primera', 'Segunda']);
  });

  it('una nota vacía no se guarda y el cuadro queda abierto', async () => {
    await abrirCoach();
    await escribirNota('   ');
    expect(clienteDePrueba.tablas.training_notes).toEqual([]);
    expect(modal().style.display).not.toBe('none');
  });

  it('se borra después de confirmar; si cancela, queda', async () => {
    await repo.agregarNota(cicloId, 'd1', 'Borrame');
    await abrirCoach();

    $('[data-click="alumnoNotaBorrar"]').click();
    await esperar();
    expect(await responderConfirmacion(false)).toMatch(/borrar/i);
    expect(notas()).toEqual(['Borrame']);

    $('[data-click="alumnoNotaBorrar"]').click();
    await esperar();
    await responderConfirmacion(true);
    expect(notas()).toEqual([]);
    expect(clienteDePrueba.tablas.training_notes).toEqual([]);
  });

  it('escapa el texto de la nota', async () => {
    await repo.agregarNota(cicloId, 'd1', '<img src=x onerror=alert(1)>');
    await abrirCoach();
    expect($('[data-notas-coach] img')).toBeNull();
    expect(notas()).toEqual(['<img src=x onerror=alert(1)>']);
  });
});

describe('notas del coach: en vivo', () => {
  it('la nota que escribe otro coach aparece sola', async () => {
    await abrirCoach({ enVivo: true, esperaEnVivoMs: 0, resaltadoMs: 10 });
    await repo.agregarNota(cicloId, 'd1', 'De otro coach');
    await vi.waitFor(() => expect(notas()).toEqual(['De otro coach'])); // con la máquina cargada puede tardar
  });
});
