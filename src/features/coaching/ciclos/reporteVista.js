// Pantalla del reporte de un ciclo (la ve el coach desde la lista de ciclos del alumno): cuánto del plan hizo el
// alumno (adherencia a los días y series), cómo fue semana por semana y cómo cambió el peso de cada ejercicio.
// Pensada para el celular: tarjetas en vez de tablas y secciones plegables.
import { registrarAcciones } from '../../../lib/acciones.js';
import { escapeAttr as esc } from '../../../lib/dom.js';
import { nombreDelAlumno } from '../pdf/alumno.js';
import { repo } from '../repo/index.js';
import { rangoDelPlan } from '../entrenamiento/plan.js';
import { mostrarPdfReporte } from './mostrarPdfReporte.js';
import {
  calcularReporte,
  cambioDelEjercicio,
  gruposDeCarga,
  mayoresMejoras,
  textoDeCarga,
  textoDeSeries,
} from './reporte.js';

/** Qué hacer al tocar «Volver»; lo define quien abre la pantalla. */
let alVolverActual = null;
/** Baja en PDF el reporte que se está mirando. */
let pdfActual = null;

const ESTADOS = {
  activo: { etiqueta: 'En curso', clase: 'border-emerald-700 text-emerald-300 bg-emerald-950/40' },
  finalizado: { etiqueta: 'Finalizado', clase: 'border-sky-800 text-sky-300 bg-sky-950/40' },
  borrador: { etiqueta: 'Borrador', clase: 'border-gray-600 text-gray-300 bg-black' },
};

/**
 * Muestra el reporte del ciclo dentro de `content`.
 * @param {HTMLElement} content
 * @param {{ id: string, name?: string, email?: string }} alumno
 * @param {{ id: string, estado: string, plan: object }} ciclo
 * @param {{ alVolver: () => void, pdf?: typeof mostrarPdfReporte }} opciones  pdf se puede reemplazar en los tests
 */
export async function abrirReporteDelCiclo(content, alumno, ciclo, { alVolver, pdf = mostrarPdfReporte }) {
  alVolverActual = alVolver;
  pdfActual = null;
  content.innerHTML = '<p class="text-sm text-gray-400 text-center py-10">Calculando el reporte…</p>';
  let reporte;
  try {
    const [registro, sesiones, observaciones] = await Promise.all([
      repo.cargarRegistroDelCiclo(ciclo.id),
      repo.cargarSesionesDelCiclo(ciclo.id),
      // Sin las observaciones el reporte igual sirve: que no lo trabe
      repo.cargarObservaciones(ciclo.id).catch((error) => {
        console.error('No se pudieron cargar las observaciones', error);
        return {};
      }),
    ]);
    reporte = calcularReporte(ciclo.plan, registro, sesiones, observaciones);
    pdfActual = () => pdf(ciclo.plan, alumno, reporte, { estado: ciclo.estado });
  } catch (error) {
    console.error('No se pudo armar el reporte', error);
    content.innerHTML = `${dibujarEncabezado(alumno, ciclo)}<p class="text-sm text-red-300">No se pudo armar el reporte: ${esc(error.message)}</p>`;
    return;
  }
  content.innerHTML = `
    <div class="space-y-4 pb-24">
      ${dibujarEncabezado(alumno, ciclo, reporte.dias.total > 0)}
      ${reporte.dias.total === 0 ? dibujarSinDias() : dibujarReporte(reporte)}
    </div>`;
}

const diaYMes = (fecha) => {
  const [, mes, dia] = fecha.split('-');
  return `${Number(dia)}/${Number(mes)}`;
};
const kg = (n) => `${String(n).replace('.', ',')} kg`;

function dibujarEncabezado(alumno, ciclo, conPdf = false) {
  const rango = rangoDelPlan(ciclo.plan);
  const estado = ESTADOS[ciclo.estado] ?? ESTADOS.borrador;
  return `
    <div class="flex items-center gap-3">
      <button data-click="reporteVolver" class="w-10 h-10 shrink-0 inline-flex items-center justify-center text-gray-400 hover:text-neonRed" title="Volver" aria-label="Volver">
        <i class="fa-solid fa-arrow-left"></i>
      </button>
      <div class="flex-1 min-w-0">
        <h2 data-reporte-titulo class="text-lg font-black text-white uppercase tracking-wide">Reporte del ciclo</h2>
        <p data-reporte-ciclo class="text-sm font-bold text-gray-200 break-words">${esc(ciclo.plan.macroName)}</p>
        <p class="text-xs text-gray-400">${esc(nombreDelAlumno(alumno))}${rango ? ` · ${esc(rango.inicio)} – ${esc(rango.fin)}` : ''}</p>
      </div>
      <span class="shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded border ${estado.clase}">${estado.etiqueta}</span>
    </div>
    ${conPdf ? '<button data-click="reportePdf" class="w-full min-h-11 neon-glow-button text-white rounded-lg text-xs font-bold uppercase tracking-wider"><i class="fa-solid fa-file-pdf mr-1.5"></i>Exportar a PDF</button>' : ''}`;
}

const dibujarSinDias = () =>
  '<div class="bg-cyberCard p-5 rounded-xl border border-gray-800 text-center text-sm text-gray-400">Este ciclo todavía no tiene días con ejercicios, así que no hay nada para reportar.</div>';

/** El cuerpo del reporte (resumen, mejoras, semanas y carga por ejercicio); lo usa también la pantalla de informes. */
export function dibujarReporte(r) {
  const sinActividad = r.dias.hechos === 0 && r.dias.omitidos === 0 && r.series.hechas === 0;
  return `
    ${sinActividad ? '<p data-sin-actividad class="bg-cyberCard p-4 rounded-xl border border-gray-800 text-sm text-gray-400">El alumno todavía no registró entrenamientos en este ciclo.</p>' : ''}
    ${dibujarResumen(r)}
    ${dibujarMejoras(r)}
    ${seccion('semanas', 'Semana por semana', dibujarSemanas(r), true)}
    ${seccion('ejercicios', 'Carga por ejercicio', dibujarEjercicios(r), true)}
  `;
}

function baldosa(clave, titulo, principal, detalle, color) {
  return `
    <div data-resumen="${clave}" class="bg-cyberCard rounded-xl border border-gray-800 p-3">
      <p class="text-[10px] uppercase font-bold ${color}">${titulo}</p>
      <p class="text-2xl font-black text-white">${principal}</p>
      <p class="text-[11px] text-gray-400">${detalle}</p>
    </div>`;
}

const pct = (n) => (n === null ? '—' : `${n} %`);

function dibujarResumen({ dias, series }) {
  return `
    <div class="grid grid-cols-2 gap-2">
      ${baldosa('adherencia', 'Adherencia', pct(dias.pct), `${dias.hechos} de ${dias.total} días entrenados${dias.pendientes ? ` · ${dias.pendientes} ${dias.pendientes === 1 ? 'pendiente' : 'pendientes'}` : ''}`, 'text-emerald-300')}
      ${baldosa('series', 'Series hechas', pct(series.pct), `${series.hechas} de ${series.total}${series.pendientes ? ` · ${series.pendientes} pendientes` : ''}`, 'text-sky-300')}
      ${baldosa('no-entrenados', 'Días no entrenados', String(dias.omitidos), dias.omitidos ? (dias.omitidos === 1 ? 'Marcado como no entrenado' : 'Marcados como no entrenados') : 'Ninguno', 'text-red-300')}
      ${baldosa('omitidas', 'Series omitidas', String(series.omitidas), series.omitidas ? 'Marcadas como no hechas' : 'Ninguna', 'text-amber-300')}
    </div>`;
}

function dibujarMejoras({ ejercicios }) {
  const mejoras = mayoresMejoras(ejercicios);
  if (!mejoras.length) return '';
  return `
    <div data-mejoras class="bg-cyberCard rounded-xl border border-emerald-900 p-4 space-y-2">
      <p class="text-[10px] uppercase font-bold text-emerald-300"><i class="fa-solid fa-arrow-trend-up mr-1"></i>Lo que más subió</p>
      ${mejoras
        .map(
          (e) => `
        <div data-mejora class="flex items-center justify-between gap-3">
          <p class="text-sm font-bold text-white min-w-0 break-words">${esc(nombreCorto(e.nombre))}</p>
          <p class="shrink-0 text-sm font-black text-emerald-300">${esc(cambioDelEjercicio(e).texto)}</p>
        </div>`,
        )
        .join('')}
    </div>`;
}

/** El nombre sin la lista de músculos que suele venir después del guion. */
const nombreCorto = (nombre) => nombre.split(' - ')[0].trim() || nombre;

const CLASE_DIA = {
  hecho: 'border-emerald-700 text-emerald-300 bg-emerald-950/30',
  omitido: 'border-red-900 text-red-300 bg-red-950/30',
  pendiente: 'border-gray-700 text-gray-500 bg-black',
};
const ICONO_DIA = { hecho: 'fa-check', omitido: 'fa-xmark', pendiente: 'fa-minus' };

function dibujarSemanas({ semanas }) {
  return `<div class="space-y-3">${semanas
    .map((s, i) => {
      const porc = s.series.total ? Math.round((s.series.hechas / s.series.total) * 100) : 0;
      return `
      <div data-semana="${i}" class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <p class="text-sm font-bold text-white">${esc(s.nombre)}</p>
          <p data-semana-series class="text-[11px] text-gray-400">${s.series.hechas} / ${s.series.total} series</p>
        </div>
        <div class="h-1.5 bg-gray-800 rounded overflow-hidden"><div class="h-1.5 bg-emerald-500" style="width: ${porc}%"></div></div>
        ${
          s.dias.length
            ? `<div class="flex flex-wrap gap-1.5">${s.dias
                .map(
                  (d) => `
          <span data-dia-estado="${d.estado}" class="text-[11px] font-bold px-2 py-1 rounded-lg border ${CLASE_DIA[d.estado]}"><i class="fa-solid ${ICONO_DIA[d.estado]} mr-1"></i>${esc(d.nombre)}${d.fecha ? ` · ${esc(diaYMes(d.fecha))}` : ''}</span>`,
                )
                .join('')}</div>`
            : '<p class="text-[11px] text-gray-500 italic">Sin días con ejercicios.</p>'
        }
      </div>`;
    })
    .join('')}</div>`;
}

function dibujarEjercicios(r) {
  if (!r.ejercicios.length) return '<p class="text-xs text-gray-500">No hay ejercicios en este ciclo.</p>';
  return `
    <div class="space-y-2">
      ${gruposDeCarga(r)
        .map((g) => (g.superserie ? dibujarSuperserie(g) : dibujarEjercicio(g.ejercicios[0])))
        .join('')}
      <p class="text-[10px] text-gray-500">Cada sesión se compara por su serie más pesada (sin peso cuenta como 0 kg) y sus repeticiones. El volumen es kg × repeticiones de las series hechas (no cuenta las que son por tiempo).</p>
    </div>`;
}

const COLOR_CAMBIO = {
  sube: 'text-emerald-300',
  baja: 'text-red-300',
  mixto: 'text-amber-300',
  igual: 'text-gray-300',
};

function dibujarEjercicio(e) {
  const delta = cambioDelEjercicio(e);
  const cambio = delta
    ? `<span class="${COLOR_CAMBIO[delta.tendencia]}">${esc(delta.texto)}</span>`
    : '<span class="text-gray-500">Sin comparación</span>';
  const inicio = textoDeCarga(e.primero, e.repsTextoPrimero ?? e.repsPrimero);
  const peso =
    e.primero === null
      ? 'Sin pesos registrados'
      : delta
        ? `${inicio} → ${textoDeCarga(e.ultimo, e.repsTextoUltimo ?? e.repsUltimo)}`
        : inicio;
  return `
    <div data-ejercicio-reporte class="bg-black/40 rounded-lg border border-gray-800 p-3 space-y-1">
      <p data-ej-nombre title="${esc(e.nombre)}" class="text-sm font-bold text-white break-words">${esc(nombreCorto(e.nombre))}</p>
      <div class="flex items-center justify-between gap-2 text-xs">
        <span data-ej-peso class="text-gray-200">${peso}</span>
        <span data-ej-cambio class="font-black">${cambio}</span>
      </div>
      <p data-ej-detalle class="text-[11px] text-gray-400">${e.sesiones} ${e.sesiones === 1 ? 'sesión' : 'sesiones'} · ${e.seriesHechas} ${e.seriesHechas === 1 ? 'serie hecha' : 'series hechas'}${e.mejor !== null ? ` · mejor ${kg(e.mejor)}` : ''}${e.volumen > 0 ? ` · volumen ${Math.round(e.volumen).toLocaleString('es-AR')} kg` : ''}</p>
      ${dibujarObservaciones(e.observaciones, 'data-ej-observaciones')}
      ${dibujarSesionesDelEjercicio(e.detalle ?? [])}
    </div>`;
}

/** Los ejercicios de una superserie juntos, con lo que escribió el alumno de la superserie entera. */
function dibujarSuperserie({ superserie, ejercicios }) {
  return `
    <div data-superserie-reporte class="rounded-lg border border-dashed border-neonRed/70 p-2 space-y-2">
      <p data-ss-titulo class="text-[11px] font-black uppercase tracking-wider text-neonRed px-1"><i class="fa-solid fa-link mr-1"></i>Superserie</p>
      ${ejercicios.map(dibujarEjercicio).join('')}
      ${dibujarObservaciones(superserie.observaciones, 'data-ss-observaciones')}
    </div>`;
}

/** Lo que escribió el alumno: cada nota con su semana, día y fecha. */
function dibujarObservaciones(observaciones = [], atributo) {
  if (!observaciones.length) return '';
  return `
      <div ${atributo} class="space-y-1.5 rounded-lg bg-sky-950/30 border border-sky-900 p-2">
        <p class="text-[10px] uppercase font-bold text-sky-300"><i class="fa-regular fa-comment mr-1"></i>Observaciones del alumno</p>
        ${observaciones
          .map(
            (o) => `
        <div class="text-xs">
          <p class="text-[11px] text-gray-400">${esc(textoDeSesion(o))}${o.superserie ? ` · superserie ${esc(o.superserie)}` : ''}</p>
          <p class="text-gray-100 whitespace-pre-line break-words">${esc(o.nota)}</p>
        </div>`,
          )
          .join('')}
      </div>`;
}

/** Texto de una sesión: «Semana 1 · Lunes 19/10». */
const textoDeSesion = (d) => `${d.semana} · ${d.dia}${d.fecha ? ` ${diaYMes(d.fecha)}` : ''}`;

function dibujarSesionesDelEjercicio(detalle) {
  if (!detalle.length) return '';
  return `
      <button type="button" data-click="reporteEjercicio" aria-expanded="false" class="w-full flex items-center justify-between gap-2 min-h-10 text-[11px] font-bold uppercase tracking-wide text-gray-300">
        <span>Ver series por sesión</span><i data-chevron class="fa-solid fa-chevron-down transition-transform"></i>
      </button>
      <div data-ej-sesiones hidden class="space-y-1.5 border-t border-gray-800 pt-2">
        ${detalle
          .map(
            (d) => `
        <div data-ej-sesion class="text-xs">
          <p class="text-[11px] text-gray-400">${esc(textoDeSesion(d))}</p>
          <p class="text-gray-100 break-words">${esc(textoDeSeries(d.series))}</p>
        </div>`,
          )
          .join('')}
      </div>`;
}

function alternarSesiones(boton) {
  const cuerpo = boton.closest('[data-ejercicio-reporte]').querySelector('[data-ej-sesiones]');
  cuerpo.hidden = !cuerpo.hidden;
  boton.setAttribute('aria-expanded', String(!cuerpo.hidden));
  boton.querySelector('[data-chevron]').classList.toggle('rotate-180', !cuerpo.hidden);
}

function seccion(id, titulo, cuerpo, abierta) {
  return `
    <section data-seccion="${id}" class="bg-cyberCard rounded-xl border border-gray-800 overflow-clip">
      <button type="button" data-click="reporteSeccion" aria-expanded="${abierta}" class="w-full flex items-center gap-3 px-4 py-3 min-h-14 text-left">
        <h3 class="flex-1 font-bold text-neonRed uppercase tracking-wide text-sm">${titulo}</h3>
        <i data-chevron class="fa-solid fa-chevron-down text-gray-400 transition-transform ${abierta ? 'rotate-180' : ''}"></i>
      </button>
      <div data-seccion-cuerpo ${abierta ? '' : 'hidden'} class="p-4 border-t border-gray-800">${cuerpo}</div>
    </section>`;
}

function alternarSeccion(boton) {
  const sec = boton.closest('[data-seccion]');
  const cuerpo = sec.querySelector('[data-seccion-cuerpo]');
  const abrir = cuerpo.hidden;
  cuerpo.hidden = !abrir;
  boton.setAttribute('aria-expanded', String(abrir));
  sec.querySelector('[data-chevron]').classList.toggle('rotate-180', abrir);
}

registrarAcciones({
  reporteVolver: () => alVolverActual?.(),
  reportePdf: () => pdfActual?.(),
  reporteSeccion: (el) => alternarSeccion(el),
  reporteEjercicio: (el) => alternarSesiones(el),
});
