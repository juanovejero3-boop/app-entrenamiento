// Pantalla «Informes» de un ciclo (la ve el coach desde la lista de ciclos del alumno).
//   - Lista: los informes del ciclo (borradores y generados) y «Nuevo informe», que propone las 2 semanas que
//     siguen al último generado (o todas, para el de cierre, si ya se informó todo).
//   - Borrador: elegir las semanas, ver sus números, las observaciones del alumno y las notas del coach de esas semanas, y escribir la conclusión.
//   - Generar: con confirmación, lo que quedó sin marcar en esas semanas pasa a no entrenado / no hecho, se congela
//     la foto de los números y se abre el PDF. Un informe generado ya no se edita: se mira su PDF o se borra.
// Pensada para el celular: tarjetas y secciones plegables.
import { registrarAcciones } from '../../../lib/acciones.js';
import { escapeAttr as esc } from '../../../lib/dom.js';
import { fechaYHora, hoyISO } from '../../../lib/fecha.js';
import { mostrarProcesando, ocultarProcesando, toast } from '../../../lib/ui.js';
import { fechasDeSemana } from '../entrenamiento/plan.js';
import { nombreDelAlumno } from '../pdf/alumno.js';
import { repo } from '../repo/index.js';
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
import { mostrarPdfInforme } from './mostrarPdfReporte.js';
import { calcularReporte } from './reporte.js';
import { dibujarReporte } from './reporteVista.js';

/**
 * @type {{
 *   content: HTMLElement, alumno: { id: string, name?: string, email?: string },
 *   ciclo: { id: string, estado: string, plan: object }, alVolver: () => void, hoy: string,
 *   pdf: typeof mostrarPdfInforme, informes: import('../repo/supabase.js').InformeDelCiclo[],
 *   registro: object, sesiones: object, notas: import('../repo/supabase.js').NotaDelCoach[],
 *   editando: { id: string, desde: number, hasta: number, conclusion: string, notasEnPdf: boolean } | null
 * } | null}
 */
let actual = null;

const claseBoton =
  'min-h-10 text-[10px] font-bold uppercase tracking-wider px-3 py-2 rounded-lg border transition whitespace-nowrap';
const claseNeutro = `${claseBoton} border-gray-600 text-gray-300 hover:border-neonRed hover:text-neonRed`;
const clasePeligro = `${claseBoton} border-red-900 text-red-400 hover:bg-red-950`;
const claseInput =
  'w-full min-h-11 bg-cyberDark border border-gray-700 rounded-lg p-2 text-sm text-white outline-none focus:border-neonRed';

/**
 * Abre los informes del ciclo dentro de `content`.
 * @param {HTMLElement} content
 * @param {{ id: string, name?: string, email?: string }} alumno
 * @param {{ id: string, estado: string, plan: object }} ciclo
 * @param {{ alVolver: () => void, hoy?: string, pdf?: typeof mostrarPdfInforme }} opciones  pdf se reemplaza en los tests
 */
export async function abrirInformesDelCiclo(
  content,
  alumno,
  ciclo,
  { alVolver, hoy = hoyISO(), pdf = mostrarPdfInforme },
) {
  actual = {
    content,
    alumno,
    ciclo,
    alVolver,
    hoy,
    pdf,
    informes: [],
    registro: {},
    sesiones: {},
    notas: [],
    observaciones: {},
    editando: null,
  };
  content.innerHTML = '<p class="text-sm text-gray-400 text-center py-10">Cargando los informes…</p>';
  try {
    const [informes, registro, sesiones, notas, observaciones] = await Promise.all([
      repo.listarInformes(ciclo.id),
      repo.cargarRegistroDelCiclo(ciclo.id),
      repo.cargarSesionesDelCiclo(ciclo.id),
      repo.cargarNotas(ciclo.id),
      repo.cargarObservaciones(ciclo.id),
    ]);
    Object.assign(actual, { informes, registro, sesiones, notas, observaciones });
  } catch (error) {
    console.error('No se pudieron cargar los informes', error);
    content.innerHTML = `<div class="space-y-4 pb-24">${dibujarEncabezado('informesVolver')}<p class="text-sm text-red-300">No se pudieron cargar los informes: ${esc(error.message)}</p></div>`;
    return;
  }
  dibujar();
}

const totalSemanas = () => actual.ciclo.plan.weeks.length;

function dibujar() {
  actual.content.innerHTML = `
    <div class="space-y-4 pb-24">
      ${actual.editando ? dibujarEditor() : dibujarLista()}
    </div>`;
  if (actual.editando) {
    // Se fija también por código: algún DOM (happy-dom) no siempre toma la opción marcada con `selected`
    actual.content.querySelector('[data-informe-desde]').value = String(actual.editando.desde);
    actual.content.querySelector('[data-informe-hasta]').value = String(actual.editando.hasta);
  }
}

function dibujarEncabezado(accionVolver, subtitulo = '') {
  const { alumno, ciclo } = actual;
  return `
    <div class="flex items-center gap-3">
      <button data-click="${accionVolver}" class="w-10 h-10 shrink-0 inline-flex items-center justify-center text-gray-400 hover:text-neonRed" title="Volver" aria-label="Volver">
        <i class="fa-solid fa-arrow-left"></i>
      </button>
      <div class="flex-1 min-w-0">
        <h2 data-informes-titulo class="text-lg font-black text-white uppercase tracking-wide">${subtitulo || 'Informes'}</h2>
        <p class="text-sm font-bold text-gray-200 break-words">${esc(ciclo.plan.macroName)}</p>
        <p class="text-xs text-gray-400">${esc(nombreDelAlumno(alumno))}</p>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------------

function dibujarLista() {
  const recientes = [...actual.informes].reverse();
  const nuevo = totalSemanas()
    ? '<button data-click="informeNuevo" class="w-full min-h-12 neon-glow-button text-white font-black text-sm rounded-xl uppercase tracking-wider"><i class="fa-solid fa-plus mr-2"></i>Nuevo informe</button>'
    : '<p class="bg-cyberCard p-4 rounded-xl border border-gray-800 text-sm text-gray-400">Este ciclo no tiene semanas armadas: todavía no hay nada para informar.</p>';
  const lista = recientes.length
    ? recientes.map(dibujarTarjeta).join('')
    : '<div data-informes-vacio class="bg-cyberCard p-5 rounded-xl border border-gray-800 text-center text-sm text-gray-400"><i class="fa-solid fa-file-lines text-2xl text-neonRed mb-2 block"></i>Todavía no hay informes. Cada uno cubre las semanas que elijas (por ejemplo, de a 2) y el de cierre, todo el ciclo.</div>';
  return `${dibujarEncabezado('informesVolver')}${nuevo}${lista}`;
}

function dibujarTarjeta(informe) {
  const id = esc(informe.id);
  const rango = rangoDeSemanas(actual.ciclo.plan, informe.desde, informe.hasta) ?? informe.foto?.rango;
  const generado = informe.estado === 'generado';
  const cierre = generado && informe.foto?.cierre;
  const chip = generado
    ? '<span class="shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded border border-emerald-700 text-emerald-300 bg-emerald-950/40">Generado</span>'
    : '<span class="shrink-0 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded border border-gray-600 text-gray-300">Borrador</span>';
  const detalle = generado
    ? `Generado ${esc(fechaYHora(informe.generadoEn) || informe.foto?.fecha?.split('-').reverse().join('/') || '')}${informe.autor ? ` · ${esc(informe.autor)}` : ''}`
    : `Creado ${esc(fechaYHora(informe.creadoEn))}${informe.autor ? ` · ${esc(informe.autor)}` : ''}`;
  const boton = (accion, clase, contenido) =>
    `<button data-click="${accion}" data-id="${id}" class="${clase}">${contenido}</button>`;
  const acciones = [
    generado
      ? boton('informePdf', claseNeutro, '<i class="fa-solid fa-file-pdf mr-1"></i>PDF')
      : boton('informeAbrir', claseNeutro, '<i class="fa-solid fa-pen mr-1"></i>Seguir editando'),
    boton('informeEliminar', clasePeligro, '<i class="fa-solid fa-trash mr-1"></i>Eliminar'),
  ];
  return `
    <div data-informe="${id}" class="bg-cyberCard p-4 rounded-xl border border-gray-800 space-y-2">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h3 class="font-black text-white uppercase tracking-wide">${esc(textoDeSemanas(informe.desde, informe.hasta))}${cierre ? ' · Cierre' : ''}</h3>
          ${rango ? `<p class="text-xs text-gray-400">${esc(rango.inicio)} – ${esc(rango.fin)}</p>` : ''}
          <p class="text-[11px] text-gray-500">${detalle}</p>
        </div>
        ${chip}
      </div>
      ${informe.conclusion ? `<p class="text-sm text-gray-300 whitespace-pre-line break-words line-clamp-3">${esc(informe.conclusion)}</p>` : ''}
      <div class="flex flex-wrap gap-2">${acciones.join('')}</div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Borrador
// ---------------------------------------------------------------------------

function opcionesDeSemana(elegida) {
  const { plan } = actual.ciclo;
  return plan.weeks
    .map((semana, i) => {
      const n = i + 1;
      const fechas = plan.startDate ? ` · ${fechasDeSemana(plan.startDate, i)}` : '';
      return `<option value="${n}" ${n === elegida ? 'selected' : ''}>Semana ${n}${esc(fechas)}</option>`;
    })
    .join('');
}

function dibujarEditor() {
  const { ciclo, registro, sesiones, notas, observaciones, editando } = actual;
  const { desde, hasta } = editando;
  const plan = ciclo.plan;
  const rango = rangoDeSemanas(plan, desde, hasta);
  const reporte = calcularReporte(planDeSemanas(plan, desde, hasta), registro, sesiones);
  const pendientes = pendientesDeSemanas(plan, registro, sesiones, desde, hasta);
  const cuerpo =
    reporte.dias.total === 0
      ? '<p class="bg-cyberCard p-4 rounded-xl border border-gray-800 text-sm text-gray-400">Estas semanas no tienen días con ejercicios.</p>'
      : dibujarReporte(reporte);
  return `
    ${dibujarEncabezado('informeCerrar', 'Informe · borrador')}
    <div class="bg-cyberCard p-4 rounded-xl border border-gray-800 space-y-3">
      <div class="grid grid-cols-2 gap-2">
        <label class="block">
          <span class="text-[10px] text-gray-400 uppercase font-bold">Desde</span>
          <select data-informe-desde data-change="informeSemanas" class="${claseInput}">${opcionesDeSemana(desde)}</select>
        </label>
        <label class="block">
          <span class="text-[10px] text-gray-400 uppercase font-bold">Hasta</span>
          <select data-informe-hasta data-change="informeSemanas" class="${claseInput}">${opcionesDeSemana(hasta)}</select>
        </label>
      </div>
      <div class="flex items-center justify-between gap-2">
        <p class="text-xs text-gray-300">${esc(textoDeSemanas(desde, hasta))}${rango ? ` · ${esc(rango.inicio)} – ${esc(rango.fin)}` : ''}</p>
        <button data-click="informeTodo" class="${claseNeutro}">Todo el ciclo</button>
      </div>
      ${dibujarPendientes(pendientes)}
    </div>
    <div data-informe-numeros class="space-y-4">${cuerpo}</div>
    ${dibujarObservaciones(observacionesDeSemanas(plan, observaciones, desde, hasta))}
    ${dibujarNotas(notasDeSemanas(plan, notas, desde, hasta))}
    <div class="bg-cyberCard p-4 rounded-xl border border-gray-800 space-y-3">
      <label class="block space-y-1">
        <span class="text-[10px] text-neonRed uppercase font-bold tracking-wider">Conclusión del coach</span>
        <textarea data-informe-conclusion maxlength="8000" rows="6" placeholder="Cómo vio estas semanas, qué ajustar y qué sigue…" class="${claseInput} text-base">${esc(editando.conclusion)}</textarea>
      </label>
      <label class="flex items-start gap-2 text-xs text-gray-300">
        <input type="checkbox" data-informe-notas-pdf ${editando.notasEnPdf ? 'checked' : ''} class="mt-0.5 w-5 h-5 accent-red-600">
        <span>Incluir las notas internas en el PDF. Si se lo vas a pasar al alumno, dejalo sin tildar.</span>
      </label>
    </div>
    <div class="grid grid-cols-2 gap-2">
      <button data-click="informeGuardar" class="min-h-12 rounded-xl border border-gray-600 text-gray-200 text-xs font-bold uppercase tracking-wider hover:border-neonRed">Guardar borrador</button>
      <button data-click="informeGenerar" class="min-h-12 neon-glow-button text-white rounded-xl text-xs font-black uppercase tracking-wider"><i class="fa-solid fa-file-pdf mr-1.5"></i>Generar informe</button>
    </div>`;
}

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function dibujarPendientes({ dias, series }) {
  if (!dias && !series)
    return '<p data-informe-pendientes class="text-[11px] text-emerald-300">Todo lo de estas semanas está marcado.</p>';
  const partes = [dias && plural(dias, 'día', 'días'), series && plural(series, 'serie', 'series')].filter(Boolean);
  return `<p data-informe-pendientes class="text-[11px] text-amber-300 bg-amber-950/30 border border-amber-900 rounded-lg p-2">
      <i class="fa-solid fa-triangle-exclamation mr-1"></i>Sin marcar en estas semanas: ${partes.join(' y ')}. Al generar el informe pasan a no entrenados / no hechos.
    </p>`;
}

function dibujarObservaciones(grupos) {
  const cuerpo = grupos.length
    ? grupos
        .map(
          (g) => `
      <div data-observaciones-semana="${esc(g.semana)}" class="space-y-2">
        <p class="text-sm font-bold text-white">${esc(g.semana)}</p>
        ${g.dias
          .flatMap((d) =>
            d.items.map(
              (i) => `
          <article class="bg-black/40 rounded-lg border border-gray-800 p-3 space-y-1">
            <p class="text-[11px] text-gray-400"><span class="font-bold text-gray-200">${esc(d.dia)}</span> · ${esc(i.titulo)}</p>
            <p class="text-sm text-gray-100 whitespace-pre-line break-words">${esc(i.nota)}</p>
          </article>`,
            ),
          )
          .join('')}
      </div>`,
        )
        .join('')
    : '<p class="text-xs text-gray-500 italic">El alumno no dejó observaciones en estas semanas.</p>';
  return `
    <section data-informe-observaciones class="bg-cyberCard rounded-xl border border-gray-800 p-4 space-y-3">
      <h3 class="font-bold text-neonRed uppercase tracking-wide text-sm">Observaciones del alumno</h3>
      ${cuerpo}
    </section>`;
}

function dibujarNotas(grupos) {
  const cuerpo = grupos.length
    ? grupos
        .map(
          (g) => `
      <div data-notas-semana="${esc(g.semana)}" class="space-y-2">
        <p class="text-sm font-bold text-white">${esc(g.semana)}</p>
        ${g.dias
          .flatMap((d) =>
            d.notas.map(
              (n) => `
          <article class="bg-black/40 rounded-lg border border-gray-800 p-3 space-y-1">
            <p class="text-[11px] text-gray-400"><span class="font-bold text-gray-200">${esc(d.dia)}</span> · ${esc(fechaYHora(n.creadaEn))}${n.autor ? ` · ${esc(n.autor)}` : ''}</p>
            <p class="text-sm text-gray-100 whitespace-pre-line break-words">${esc(n.nota)}</p>
          </article>`,
            ),
          )
          .join('')}
      </div>`,
        )
        .join('')
    : '<p class="text-xs text-gray-500 italic">No hay notas del coach en estas semanas.</p>';
  return `
    <section data-informe-notas class="bg-cyberCard rounded-xl border border-gray-800 p-4 space-y-3">
      <h3 class="font-bold text-neonRed uppercase tracking-wide text-sm">Notas del coach</h3>
      ${cuerpo}
    </section>`;
}

// ---------------------------------------------------------------------------
// Acciones
// ---------------------------------------------------------------------------

/** Pasa lo que hay en el formulario del borrador al estado (antes de redibujar o guardar). */
function leerFormulario() {
  const { content, editando } = actual;
  if (!editando) return;
  const $ = (selector) => content.querySelector(selector);
  const total = totalSemanas();
  const acotar = (n) => Math.min(total, Math.max(1, Number(n) || 1));
  editando.desde = acotar($('[data-informe-desde]')?.value ?? editando.desde);
  editando.hasta = acotar($('[data-informe-hasta]')?.value ?? editando.hasta);
  editando.conclusion = $('[data-informe-conclusion]')?.value ?? editando.conclusion;
  editando.notasEnPdf = $('[data-informe-notas-pdf]')?.checked ?? editando.notasEnPdf;
}

function editar(informe) {
  const total = totalSemanas();
  actual.editando = {
    id: informe.id,
    desde: Math.min(informe.desde, total),
    hasta: Math.min(informe.hasta, total),
    conclusion: informe.conclusion,
    notasEnPdf: false,
  };
  dibujar();
}

const informeDe = (id) => actual.informes.find((i) => i.id === id);

async function recargarInformes() {
  actual.informes = await repo.listarInformes(actual.ciclo.id);
}

async function nuevo() {
  try {
    const informe = await repo.crearInforme(actual.ciclo.id, semanasPropuestas(actual.informes, totalSemanas()));
    actual.informes.push(informe);
    editar(informe);
  } catch (error) {
    console.error('No se pudo crear el informe', error);
    toast(`No se pudo crear el informe: ${error.message}`, false);
  }
}

function cambiarSemanas(el) {
  leerFormulario();
  const e = actual.editando;
  if (e.desde > e.hasta) {
    if (el.matches('[data-informe-desde]')) e.hasta = e.desde;
    else e.desde = e.hasta;
  }
  dibujar();
}

/** Guarda el borrador. Devuelve si se pudo. */
async function guardarBorrador() {
  leerFormulario();
  const { id, desde, hasta, conclusion } = actual.editando;
  try {
    await repo.guardarBorradorDeInforme(id, { desde, hasta, conclusion });
    Object.assign(informeDe(id) ?? {}, { desde, hasta, conclusion: conclusion.trim() });
    return true;
  } catch (error) {
    console.error('No se pudo guardar el informe', error);
    toast(`No se pudo guardar el informe: ${error.message}`, false);
    return false;
  }
}

async function guardarYVolver() {
  if (!(await guardarBorrador())) return;
  actual.editando = null;
  dibujar();
}

async function generar() {
  leerFormulario();
  const { ciclo, alumno, hoy, editando } = actual;
  const { id, desde, hasta, conclusion, notasEnPdf } = editando;
  const plan = ciclo.plan;
  const { dias, series } = pendientesDeSemanas(plan, actual.registro, actual.sesiones, desde, hasta);
  const pendiente = [
    dias && `${plural(dias, 'día', 'días')} como no entrenados`,
    series && `${plural(series, 'serie', 'series')} como no hechas`,
  ]
    .filter(Boolean)
    .join(' y ');
  const ok = await window.confirm(
    `¿Generar el informe de ${textoDeSemanas(desde, hasta).toLowerCase()}?${pendiente ? ` Lo que quedó sin marcar se marca: ${pendiente}.` : ''} Los números quedan guardados como están ahora y el informe ya no se edita.`,
  );
  if (!ok) return;

  mostrarProcesando('Generando el informe...');
  let informe;
  try {
    // Se vuelve a leer lo anotado justo antes, por si el alumno marcó algo mientras tanto
    const [registro, sesiones, notas, observaciones] = await Promise.all([
      repo.cargarRegistroDelCiclo(ciclo.id),
      repo.cargarSesionesDelCiclo(ciclo.id),
      repo.cargarNotas(ciclo.id),
      repo.cargarObservaciones(ciclo.id),
    ]);
    const cerrado = cerrarPendientes(plan, registro, sesiones, desde, hasta, { hoy, ahora: new Date().toISOString() });
    await repo.guardarRegistroDelCiclo(ciclo.id, cerrado.registro);
    await repo.guardarSesionesDelCiclo(ciclo.id, cerrado.sesiones);
    Object.assign(actual, { registro: cerrado.registro, sesiones: cerrado.sesiones, notas, observaciones });
    const foto = armarFoto({
      plan,
      alumno,
      desde,
      hasta,
      reporte: calcularReporte(planDeSemanas(plan, desde, hasta), cerrado.registro, cerrado.sesiones),
      notas: notasDeSemanas(plan, notas, desde, hasta),
      observaciones: observacionesDeSemanas(plan, observaciones, desde, hasta),
      fecha: hoy,
      notasEnPdf,
    });
    informe = await repo.generarInforme(id, { desde, hasta, conclusion, foto });
    actual.editando = null;
    await recargarInformes();
  } catch (error) {
    console.error('No se pudo generar el informe', error);
    toast(`No se pudo generar el informe: ${error.message}`, false);
    return;
  } finally {
    ocultarProcesando();
  }
  dibujar();
  await actual.pdf(informe.foto, informe.conclusion);
}

function verPdf(id) {
  const informe = informeDe(id);
  if (informe?.foto) return actual.pdf(informe.foto, informe.conclusion);
}

async function eliminar(id) {
  const informe = informeDe(id);
  if (!informe) return;
  const cual = textoDeSemanas(informe.desde, informe.hasta).toLowerCase();
  const ok = await window.confirm(
    informe.estado === 'generado'
      ? `¿Borrar el informe de ${cual}? Lo que se marcó como no hecho al generarlo queda como está. No se puede deshacer.`
      : `¿Borrar el borrador del informe de ${cual}? No se puede deshacer.`,
  );
  if (!ok) return;
  try {
    await repo.borrarInforme(id);
  } catch (error) {
    console.error('No se pudo borrar el informe', error);
    toast(`No se pudo borrar el informe: ${error.message}`, false);
  }
  try {
    await recargarInformes();
  } catch (error) {
    console.error('No se pudieron recargar los informes', error);
  }
  dibujar();
}

registrarAcciones({
  informesVolver: () => actual?.alVolver(),
  informeNuevo: () => nuevo(),
  informeAbrir: (el) => {
    const informe = informeDe(el.dataset.id);
    if (informe) editar(informe);
  },
  informeSemanas: (el) => cambiarSemanas(el),
  informeTodo: () => {
    leerFormulario();
    Object.assign(actual.editando, { desde: 1, hasta: totalSemanas() });
    dibujar();
  },
  informeGuardar: () => guardarYVolver(),
  informeCerrar: () => guardarYVolver(),
  informeGenerar: () => generar(),
  informePdf: (el) => verPdf(el.dataset.id),
  informeEliminar: (el) => eliminar(el.dataset.id),
});
