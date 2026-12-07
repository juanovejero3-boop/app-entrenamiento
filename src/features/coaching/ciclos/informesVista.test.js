// Pantalla «Informes» de un ciclo (vista del coach): borradores con semanas y conclusión, generar (cierra lo
// pendiente de esas semanas y congela los números) y el PDF.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../lib/ui.js'; // modales propios (confirm)
import { crearPlan } from '../entrenamiento/plan.js';
import { ALUMNO, planCompleto } from '../pdf/test-utils.js';
import { clienteDePrueba, repo } from '../repo/index.js';
import { guardarRegistroDe, guardarSesionesDe, sembrarPlan } from '../repo/test-utils.js';
import { abrirCiclosDelAlumno } from './ciclosDelAlumno.js';
import { abrirInformesDelCiclo } from './informesVista.js';

vi.mock('../pdf/generar.js', () => ({ generarPdfBlob: vi.fn() }));
vi.mock('../pdf/paginasPdf.js', () => ({ dibujarPaginasPdf: vi.fn() }));

let content;
let alVolver;
let pdf;
beforeEach(() => {
  content = document.createElement('div');
  document.body.appendChild(content);
  alVolver = vi.fn();
  pdf = vi.fn();
});
afterEach(() => {
  document.body.innerHTML = '';
});

const $ = (selector) => content.querySelector(selector);
const $$ = (selector) => [...content.querySelectorAll(selector)];
const texto = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const esperar = async (veces = 3) => {
  for (let i = 0; i < veces; i++) await new Promise((r) => setTimeout(r, 0));
};
const hecha = (kg) => ({ kg, reps: '8', done: true, skipped: false });
const hecho = (fecha) => ({ fecha, terminadaEn: `${fecha}T20:00:00.000Z`, estado: 'hecha' });
const HOY = '2026-12-06';

/** 4 semanas iguales (lunes con Press banca 4 series, Remo 4 y Fondos 3; jueves vacío), con ids propios: d1, d1-s2… */
function planDeCuatroSemanas() {
  const plan = planCompleto({ superserie: false });
  const base = plan.weeks[0];
  plan.weeks = [1, 2, 3, 4].map((n) => {
    const copia = structuredClone(base);
    const sufijo = n === 1 ? '' : `-s${n}`;
    copia.id = `w${n}`;
    copia.name = `Semana ${n}`;
    for (const dia of copia.days) {
      dia.id += sufijo;
      for (const bloque of dia.blocks) {
        bloque.id += sufijo;
        for (const ej of bloque.exercises) ej.id += sufijo;
      }
    }
    return copia;
  });
  return plan;
}

let cicloId;
async function abrir({ registro = {}, sesiones = {}, plan = planDeCuatroSemanas() } = {}) {
  cicloId = await sembrarPlan(ALUMNO.id, plan);
  await guardarRegistroDe(ALUMNO.id, registro);
  await guardarSesionesDe(ALUMNO.id, sesiones);
  return reabrir();
}
async function reabrir() {
  const ciclo = (await repo.listarCiclos(ALUMNO.id)).find((c) => c.id === cicloId);
  await abrirInformesDelCiclo(content, ALUMNO, ciclo, { alVolver, hoy: HOY, pdf });
}
async function tocar(selector) {
  $(selector).click();
  await esperar();
}
async function elegirSemanas(desde, hasta) {
  $('[data-informe-desde]').value = String(desde);
  $('[data-informe-hasta]').value = String(hasta);
  $('[data-informe-hasta]').dispatchEvent(new Event('change', { bubbles: true }));
  await esperar();
}
async function responderConfirmacion(acepta) {
  const aux = document.getElementById('app-modal-overlay-aux');
  const mensaje = aux.textContent;
  aux.querySelector(`[data-click="resolverModal"][data-valor="${acepta}"]`).click();
  await esperar(6);
  return mensaje;
}
const informes = () => clienteDePrueba.tablas.training_reports;

describe('informes: la lista', () => {
  it('muestra el ciclo y, sin informes, lo explica', async () => {
    await abrir();
    expect($('[data-informes-titulo]').textContent).toBe('Informes');
    expect(content.textContent).toContain('Hipertrofia base');
    expect(content.textContent).toContain('Franco Soria');
    expect($('[data-informes-vacio]')).not.toBeNull();
  });

  it('«Volver» llama a quien abrió la pantalla', async () => {
    await abrir();
    await tocar('[data-click="informesVolver"]');
    expect(alVolver).toHaveBeenCalledTimes(1);
  });

  it('un ciclo sin semanas no deja crear informes', async () => {
    await abrir({ plan: crearPlan({ fechaInicio: '2026-10-19' }) });
    expect($('[data-click="informeNuevo"]')).toBeNull();
    expect(content.textContent).toMatch(/no tiene semanas/i);
  });
});

describe('informes: el borrador', () => {
  it('«Nuevo informe» crea un borrador con las primeras 2 semanas y lo abre', async () => {
    await abrir();
    await tocar('[data-click="informeNuevo"]');
    expect(informes()).toMatchObject([{ cycle_id: cicloId, semana_desde: 1, semana_hasta: 2, estado: 'borrador' }]);
    expect($('[data-informe-desde]').value).toBe('1');
    expect($('[data-informe-hasta]').value).toBe('2');
    expect(content.textContent).toContain('19/10/2026');
    expect(content.textContent).toContain('01/11/2026');
  });

  it('muestra los números de esas semanas solamente', async () => {
    await abrir({
      registro: { e1: { 1: hecha('60') }, 'e1-s3': { 1: hecha('70') } },
      sesiones: { d1: hecho('2026-10-19'), 'd1-s3': hecho('2026-11-02') },
    });
    await tocar('[data-click="informeNuevo"]');
    const adherencia = () => texto($('[data-informe-numeros] [data-resumen="adherencia"]'));
    const series = () => texto($('[data-informe-numeros] [data-resumen="series"]'));
    expect(adherencia()).toContain('1 de 2 días');
    expect(series()).toContain('1 de 22');

    await elegirSemanas(3, 4);
    expect(adherencia()).toContain('1 de 2 días');
    await elegirSemanas(1, 4);
    expect(adherencia()).toContain('2 de 4 días');
    expect(series()).toContain('2 de 44');
  });

  it('avisa cuánto quedó sin marcar en esas semanas', async () => {
    await abrir({ registro: { e1: { 1: hecha('60') } }, sesiones: { d1: hecho('2026-10-19') } });
    await tocar('[data-click="informeNuevo"]');
    // semana 1: el lunes hecho con 1 de 11 series; semana 2: el lunes y sus 11 series
    expect(texto($('[data-informe-pendientes]'))).toContain('1 día');
    expect(texto($('[data-informe-pendientes]'))).toContain('21 series');
  });

  it('trae las notas del coach de esas semanas, por semana y día', async () => {
    await abrir();
    await repo.agregarNota(cicloId, 'd1', 'Llegó con dolor de hombro');
    await repo.agregarNota(cicloId, 'd1-s3', 'De la semana 3');
    await repo.agregarNota(cicloId, 'd1-s2', '<img src=x onerror=alert(1)>');
    await reabrir();
    await tocar('[data-click="informeNuevo"]');
    const notas = $('[data-informe-notas]');
    expect(notas.textContent).toContain('Llegó con dolor de hombro');
    expect(notas.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(notas.querySelector('img')).toBeNull();
    expect(notas.textContent).not.toContain('De la semana 3');
    expect($$('[data-informe-notas] [data-notas-semana]').map((s) => s.dataset.notasSemana)).toEqual([
      'Semana 1',
      'Semana 2',
    ]);

    await elegirSemanas(4, 4);
    expect($('[data-informe-notas]').textContent).toMatch(/no hay notas/i);
  });

  it('cada observación del alumno de esas semanas aparece en la tarjeta de su ejercicio', async () => {
    await abrir();
    await repo.guardarObservacion(cicloId, 'e1', 'Me molestó el codo');
    await repo.guardarObservacion(cicloId, 'e1-s3', 'De la semana 3');
    await repo.guardarObservacion(cicloId, 'e1-s2', '<img src=x onerror=alert(1)>');
    await reabrir();
    await tocar('[data-click="informeNuevo"]');
    expect($('[data-informe-observaciones]')).toBeNull(); // ya no va aparte
    const press = $$('[data-informe-numeros] [data-ejercicio-reporte]').find(
      (t) => t.querySelector('[data-ej-nombre]').textContent === 'Press banca',
    );
    const obs = press.querySelector('[data-ej-observaciones]');
    expect(obs.textContent).toContain('Me molestó el codo');
    expect(obs.textContent).toContain('Semana 1');
    expect(obs.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(obs.querySelector('img')).toBeNull();
    expect(obs.textContent).not.toContain('De la semana 3');

    await elegirSemanas(4, 4);
    expect($('[data-ej-observaciones]')).toBeNull();
  });

  it('cambiar las semanas no borra la conclusión que se está escribiendo; «Todo el ciclo» elige todas', async () => {
    await abrir();
    await tocar('[data-click="informeNuevo"]');
    $('[data-informe-conclusion]').value = 'Viene muy bien';
    await elegirSemanas(2, 3);
    expect($('[data-informe-conclusion]').value).toBe('Viene muy bien');
    await tocar('[data-click="informeTodo"]');
    expect([$('[data-informe-desde]').value, $('[data-informe-hasta]').value]).toEqual(['1', '4']);
    expect($('[data-informe-conclusion]').value).toBe('Viene muy bien');
  });

  it('si «desde» queda después de «hasta», se acomoda', async () => {
    await abrir();
    await tocar('[data-click="informeNuevo"]');
    $('[data-informe-desde]').value = '4';
    $('[data-informe-desde]').dispatchEvent(new Event('change', { bubbles: true }));
    await esperar();
    expect([$('[data-informe-desde]').value, $('[data-informe-hasta]').value]).toEqual(['4', '4']);
  });

  it('«Guardar borrador» guarda semanas y conclusión; vuelve a la lista y se puede seguir editando', async () => {
    await abrir();
    await tocar('[data-click="informeNuevo"]');
    await elegirSemanas(1, 3);
    $('[data-informe-conclusion]').value = 'Primer borrador';
    await tocar('[data-click="informeGuardar"]');
    expect(informes()[0]).toMatchObject({ semana_desde: 1, semana_hasta: 3, conclusion: 'Primer borrador' });

    const tarjeta = $('[data-informe]');
    expect(texto(tarjeta)).toContain('Semanas 1 a 3');
    expect(texto(tarjeta)).toMatch(/borrador/i);
    await tocar('[data-click="informeAbrir"]');
    expect($('[data-informe-conclusion]').value).toBe('Primer borrador');
    expect($('[data-informe-hasta]').value).toBe('3');
  });

  it('«Volver» desde el borrador también lo guarda', async () => {
    await abrir();
    await tocar('[data-click="informeNuevo"]');
    $('[data-informe-conclusion]').value = 'Sin perder nada';
    await tocar('[data-click="informeCerrar"]');
    expect(informes()[0].conclusion).toBe('Sin perder nada');
    expect($('[data-informe]')).not.toBeNull();
  });
});

describe('informes: generar', () => {
  async function generarConConfirmacion(acepta = true) {
    await tocar('[data-click="informeGenerar"]');
    return responderConfirmacion(acepta);
  }

  it('pide confirmación contando lo que va a quedar como no hecho; si cancela, no toca nada', async () => {
    await abrir({ registro: { e1: { 1: hecha('60') } }, sesiones: { d1: hecho('2026-10-19') } });
    await tocar('[data-click="informeNuevo"]');
    const mensaje = await generarConConfirmacion(false);
    expect(mensaje).toContain('1 día');
    expect(mensaje).toContain('21 series');
    expect(informes()[0].estado).toBe('borrador');
    expect(clienteDePrueba.tablas.training_sessions).toHaveLength(1);
    expect(pdf).not.toHaveBeenCalled();
  });

  it('marca lo pendiente de esas semanas, congela los números y abre el PDF', async () => {
    await abrir({ registro: { e1: { 1: hecha('60') } }, sesiones: { d1: hecho('2026-10-19') } });
    await repo.agregarNota(cicloId, 'd1-s2', 'No vino, viaje');
    await repo.guardarObservacion(cicloId, 'e1', 'Pesado el press');
    await reabrir();
    await tocar('[data-click="informeNuevo"]');
    $('[data-informe-conclusion]').value = 'Hay que sostener la frecuencia';
    $('[data-informe-notas-pdf]').checked = true;
    await generarConConfirmacion(true);

    // el lunes de la semana 2 quedó como no entrenado, con la fecha del fin de su semana; la semana 3 no se tocó
    const sesiones = clienteDePrueba.tablas.training_sessions;
    expect(sesiones.find((s) => s.day_id === 'd1-s2')).toMatchObject({ estado: 'omitida', fecha: '2026-11-01' });
    expect(sesiones.find((s) => s.day_id === 'd1-s3')).toBeUndefined();
    const series = clienteDePrueba.tablas.training_set_logs;
    expect(series.find((s) => s.exercise_id === 'e1' && s.set_n === 2)).toMatchObject({ skipped: true, done: false });
    expect(series.find((s) => s.exercise_id === 'e1' && s.set_n === 1)).toMatchObject({ done: true });
    expect(series.some((s) => s.exercise_id === 'e1-s3')).toBe(false);

    const [fila] = informes();
    expect(fila).toMatchObject({ estado: 'generado', conclusion: 'Hay que sostener la frecuencia' });
    expect(fila.snapshot).toMatchObject({ desde: 1, hasta: 2, alumno: 'Franco Soria', notasEnPdf: true });
    expect(fila.snapshot.reporte.dias).toMatchObject({ total: 2, hechos: 1, omitidos: 1, pendientes: 0 });
    expect(fila.snapshot.notas[0].dias[0].notas[0].nota).toBe('No vino, viaje');
    const press = fila.snapshot.reporte.ejercicios.find((e) => e.nombre === 'Press banca');
    expect(press.observaciones).toEqual([expect.objectContaining({ semana: 'Semana 1', nota: 'Pesado el press' })]);

    expect(pdf).toHaveBeenCalledTimes(1);
    expect(pdf.mock.calls[0]).toEqual([fila.snapshot, 'Hay que sostener la frecuencia']);
    expect($('[data-informe]')).not.toBeNull(); // volvió a la lista
    expect(texto($('[data-informe]'))).toMatch(/generado/i);
  });

  it('el informe que sigue propone las 2 semanas siguientes', async () => {
    await abrir();
    await tocar('[data-click="informeNuevo"]');
    await generarConConfirmacion(true);
    await tocar('[data-click="informeNuevo"]');
    expect([$('[data-informe-desde]').value, $('[data-informe-hasta]').value]).toEqual(['3', '4']);
  });

  it('el generado ya no se edita: ofrece el PDF de su foto, aunque después cambie lo anotado', async () => {
    await abrir();
    await tocar('[data-click="informeNuevo"]');
    await generarConConfirmacion(true);
    const foto = informes()[0].snapshot;
    pdf.mockClear();
    await guardarRegistroDe(ALUMNO.id, { e1: { 1: hecha('100') } });
    await reabrir();

    expect($('[data-click="informeAbrir"]')).toBeNull();
    await tocar('[data-click="informePdf"]');
    expect(pdf).toHaveBeenCalledWith(foto, '');
  });

  it('si falla al guardar, lo avisa y el informe sigue en borrador', async () => {
    await abrir();
    await tocar('[data-click="informeNuevo"]');
    await tocar('[data-click="informeGenerar"]');
    clienteDePrueba.fallarLaProxima('sin conexión');
    await responderConfirmacion(true);
    expect(informes()[0].estado).toBe('borrador');
    expect(pdf).not.toHaveBeenCalled();
    expect(document.body.textContent).toMatch(/sin conexión/);
  });
});

describe('informes: borrar', () => {
  it('se borra después de confirmar; si cancela, queda', async () => {
    await abrir();
    await tocar('[data-click="informeNuevo"]');
    await tocar('[data-click="informeGuardar"]');

    await tocar('[data-click="informeEliminar"]');
    expect(await responderConfirmacion(false)).toMatch(/borrar/i);
    expect(informes()).toHaveLength(1);

    await tocar('[data-click="informeEliminar"]');
    await responderConfirmacion(true);
    expect(informes()).toHaveLength(0);
    expect($('[data-informes-vacio]')).not.toBeNull();
  });
});

describe('informes: desde la lista de ciclos', () => {
  const abrirLista = () => abrirCiclosDelAlumno(content, ALUMNO, { alVolver, hoy: HOY });

  it('el botón «Informes» abre los informes de ese ciclo y «Volver» regresa a la lista', async () => {
    const { id } = await repo.crearCiclo(ALUMNO.id, { ...planDeCuatroSemanas(), macroName: 'Mi ciclo' }, 'finalizado');
    await abrirLista();
    await tocar(`[data-click="cicloInformes"][data-id="${id}"]`);
    expect($('[data-informes-titulo]')).not.toBeNull();
    expect(content.textContent).toContain('Mi ciclo');
    await tocar('[data-click="informesVolver"]');
    expect($(`[data-ciclo="${id}"]`)).not.toBeNull();
  });

  it('un borrador no tiene informes', async () => {
    const { id } = await repo.crearCiclo(ALUMNO.id, crearPlan({ fechaInicio: '2026-10-19' }), 'borrador');
    await abrirLista();
    expect($(`[data-click="cicloInformes"][data-id="${id}"]`)).toBeNull();
  });
});
