import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALUMNO, planCompleto } from '../coaching/pdf/test-utils.js';
import { repo } from '../coaching/repo/index.js';
import { abrirPlanesDelAlumno } from '../coaching/alumno/planesDelAlumno.js';
import { state } from '../../state.js';
import { renderTabEntrenamiento, resetPlanillaPestanas } from './planilla.js';

vi.mock('../coaching/pdf/generar.js', () => ({ generarPdfBlob: vi.fn() }));
vi.mock('../coaching/pdf/paginasPdf.js', () => ({ dibujarPaginasPdf: vi.fn() }));

const PERFIL = { ...ALUMNO, role: 'alumno', sheet_url: 'https://docs.google.com/entrenamiento' };
const plan = (nombre) => ({ ...planCompleto({ superserie: false }), macroName: nombre });

let content;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 20));
  localStorage.clear();
  content = document.createElement('div');
  content.id = 'app-content';
  document.body.appendChild(content);
  Object.assign(state, { currentUser: { id: ALUMNO.id }, userProfile: PERFIL, adminAllUsers: [] });
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
  resetPlanillaPestanas();
  Object.assign(state, { currentUser: null, userProfile: null, adminAllUsers: [] });
});

const $ = (selector) => content.querySelector(selector);
const $$ = (selector) => [...content.querySelectorAll(selector)];
const botonReporte = (id) => $(`[data-click="historialReporte"][data-id="${id}"]`);

describe('reporte del ciclo para el alumno: solo cuando el ciclo terminó', () => {
  it('un ciclo finalizado tiene el botón «Ver mi reporte»', async () => {
    const viejo = await repo.crearCiclo(ALUMNO.id, plan('Ciclo viejo'), 'finalizado');
    await renderTabEntrenamiento(content);
    expect(botonReporte(viejo.id)).not.toBeNull();
    expect(botonReporte(viejo.id).textContent).toMatch(/ver mi reporte/i);
  });

  it('el ciclo en curso NO tiene reporte para el alumno', async () => {
    await repo.crearCiclo(ALUMNO.id, plan('Ciclo actual'), 'activo');
    await renderTabEntrenamiento(content);
    expect($('[data-click="historialReporte"]')).toBeNull();
    expect(content.textContent).not.toMatch(/ver mi reporte/i);
  });

  it('con un ciclo en curso y otro finalizado, solo el finalizado lo ofrece', async () => {
    const viejo = await repo.crearCiclo(ALUMNO.id, plan('Ciclo viejo'), 'finalizado');
    const actual = await repo.crearCiclo(ALUMNO.id, plan('Ciclo actual'), 'activo');
    await renderTabEntrenamiento(content);
    expect($$('[data-click="historialReporte"]').map((b) => b.dataset.id)).toEqual([viejo.id]);
    expect(botonReporte(actual.id)).toBeNull();
  });

  it('un borrador no se muestra ni tiene reporte', async () => {
    await repo.crearCiclo(ALUMNO.id, plan('Borrador'), 'borrador');
    await renderTabEntrenamiento(content);
    expect($('[data-click="historialReporte"]')).toBeNull();
  });

  it('tocarlo abre el reporte de ese ciclo, con el nombre del alumno y «Finalizado»', async () => {
    const viejo = await repo.crearCiclo(ALUMNO.id, plan('Ciclo viejo'), 'finalizado');
    await renderTabEntrenamiento(content);
    botonReporte(viejo.id).click();
    await vi.waitFor(() => expect($('[data-reporte-titulo]')).not.toBeNull());
    expect($('[data-reporte-ciclo]').textContent).toBe('Ciclo viejo');
    expect(content.textContent).toContain('Franco Soria');
    expect(content.textContent).toContain('Finalizado');
  });

  it('el reporte del alumno también se puede exportar a PDF', async () => {
    const viejo = await repo.crearCiclo(ALUMNO.id, plan('Ciclo viejo'), 'finalizado');
    await renderTabEntrenamiento(content);
    botonReporte(viejo.id).click();
    await vi.waitFor(() => expect($('[data-reporte-titulo]')).not.toBeNull());
    expect($('[data-click="reportePdf"]')).not.toBeNull();
  });

  it('«Volver» regresa a la Planilla del alumno, con sus pestañas', async () => {
    const viejo = await repo.crearCiclo(ALUMNO.id, plan('Ciclo viejo'), 'finalizado');
    await renderTabEntrenamiento(content);
    botonReporte(viejo.id).click();
    await vi.waitFor(() => expect($('[data-reporte-titulo]')).not.toBeNull());
    $('[data-click="reporteVolver"]').click();
    await vi.waitFor(() => expect($('[data-click="planillaSubpestana"]')).not.toBeNull());
    expect($('[data-reporte-titulo]')).toBeNull();
    await vi.waitFor(() => expect(botonReporte(viejo.id)).not.toBeNull()); // los ciclos se cargan después de dibujar la Planilla
  });

  it('no mezcla el reporte con el ciclo de otro alumno', async () => {
    await repo.crearCiclo('otro-alumno', plan('Ciclo ajeno'), 'finalizado');
    await renderTabEntrenamiento(content);
    expect($('[data-click="historialReporte"]')).toBeNull();
  });
});

describe('reporte del ciclo: el coach lo sigue viendo desde sus propias pantallas', () => {
  it('en la vista en solo lectura de los planes del alumno no aparece el botón del alumno', async () => {
    await repo.crearCiclo(ALUMNO.id, plan('Ciclo viejo'), 'finalizado');
    await abrirPlanesDelAlumno(content, ALUMNO, { soloLectura: true, alVerReporte: vi.fn() });
    expect($('[data-click="historialReporte"]')).toBeNull();
  });

  it('sin quien lo atienda, el botón no se ofrece', async () => {
    await repo.crearCiclo(ALUMNO.id, plan('Ciclo viejo'), 'finalizado');
    await abrirPlanesDelAlumno(content, ALUMNO, {});
    expect($('[data-click="historialReporte"]')).toBeNull();
  });

  it('el botón le pasa el ciclo finalizado a quien lo atiende', async () => {
    const viejo = await repo.crearCiclo(ALUMNO.id, plan('Ciclo viejo'), 'finalizado');
    const alVerReporte = vi.fn();
    await abrirPlanesDelAlumno(content, ALUMNO, { alVerReporte });
    botonReporte(viejo.id).click();
    expect(alVerReporte).toHaveBeenCalledTimes(1);
    expect(alVerReporte.mock.calls[0][0]).toMatchObject({ id: viejo.id, estado: 'finalizado' });
    expect(alVerReporte.mock.calls[0][0].plan.macroName).toBe('Ciclo viejo');
  });
});
