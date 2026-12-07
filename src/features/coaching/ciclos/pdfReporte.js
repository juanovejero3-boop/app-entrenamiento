// PDF del reporte de un ciclo: el resumen (adherencia y series), lo que más subió, cómo fue cada semana y cómo
// cambió el peso de cada ejercicio. Mismo estilo que los otros PDF de Prime Physique.
import { nombreDelAlumno } from '../pdf/alumno.js';
import { fechaYHora } from '../../../lib/fecha.js';
import {
  COLOR,
  cajaTexto,
  celdaNombre,
  documento,
  encabezado,
  tabla,
  tarjeta,
  textoVacio,
  tituloSeccion,
} from '../pdf/documento.js';
import { rangoDelPlan } from '../entrenamiento/plan.js';
import { textoDeSemanas } from './informes.js';
import { cambioDelEjercicio, gruposDeCarga, mayoresMejoras, textoDeCarga, textoDeSeries } from './reporte.js';

const ESTADOS = { activo: 'En curso', finalizado: 'Finalizado', borrador: 'Borrador' };

const kg = (n) => `${String(n).replace('.', ',')} kg`;
const pct = (n) => (n === null ? '—' : `${n} %`);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const diaYMes = (fecha) => {
  const [, mes, dia] = fecha.split('-');
  return `${Number(dia)}/${Number(mes)}`;
};
/** El nombre sin la lista de músculos que suele venir después del guion. */
const nombreCorto = (nombre) => nombre.split(' - ')[0].trim() || nombre;

const TEXTO_DE_DIA = { hecho: 'hecho', omitido: 'no entrenado', pendiente: 'pendiente' };
const COLOR_DE_DIA = { hecho: '#15803d', omitido: COLOR.rojo, pendiente: COLOR.grisClaro };

function resumen({ dias, series }) {
  return tarjeta([
    [
      'Adherencia',
      `${pct(dias.pct)} · ${dias.hechos} de ${dias.total} días entrenados${dias.pendientes ? ` · ${plural(dias.pendientes, 'pendiente', 'pendientes')}` : ''}`,
    ],
    ['Series hechas', `${pct(series.pct)} · ${series.hechas} de ${series.total}`],
    [
      'Días no entrenados',
      dias.omitidos
        ? `${plural(dias.omitidos, 'día marcado como no entrenado', 'días marcados como no entrenados')}`
        : 'Ninguno',
    ],
    [
      'Series omitidas',
      series.omitidas ? `${plural(series.omitidas, 'marcada como no hecha', 'marcadas como no hechas')}` : 'Ninguna',
    ],
  ]);
}

function mejoras(ejercicios) {
  const lista = mayoresMejoras(ejercicios);
  if (!lista.length) return [];
  return [
    tituloSeccion('Lo que más subió'),
    tabla(
      ['Ejercicio', 'Peso', 'Cambio'],
      lista.map((e) => [
        celdaNombre(nombreCorto(e.nombre)),
        {
          text: `${textoDeCarga(e.primero, e.repsTextoPrimero ?? e.repsPrimero)} a ${textoDeCarga(e.ultimo, e.repsTextoUltimo ?? e.repsUltimo)}`,
        },
        { text: cambioDelEjercicio(e).texto, bold: true, color: '#15803d', alignment: 'center' },
      ]),
      ['*', 120, 100],
    ),
  ];
}

function semanas({ semanas: lista }) {
  return [
    tituloSeccion('Semana por semana'),
    tabla(
      ['Semana', 'Series', 'Días'],
      lista.map((s) => [
        celdaNombre(s.nombre),
        { text: `${s.series.hechas} / ${s.series.total}`, alignment: 'center' },
        {
          text: s.dias.length
            ? s.dias.flatMap((d, i) => [
                ...(i ? [{ text: '\n' }] : []),
                { text: `${d.nombre} · ` },
                {
                  text: `${TEXTO_DE_DIA[d.estado]}${d.fecha ? ` ${diaYMes(d.fecha)}` : ''}`,
                  color: COLOR_DE_DIA[d.estado],
                  bold: d.estado !== 'pendiente',
                },
              ])
            : 'Sin días con ejercicios',
          fontSize: 9,
        },
      ]),
      ['*', 45, 220],
    ),
  ];
}

const COLOR_CAMBIO = { sube: '#15803d', baja: COLOR.rojo, mixto: '#b45309', igual: COLOR.gris };

/** Una fila de la tabla de carga: el ejercicio, de qué peso a qué peso fue, el cambio, las series y el volumen. */
function filaDeCarga(e) {
  const delta = cambioDelEjercicio(e);
  const inicio = textoDeCarga(e.primero, e.repsTextoPrimero ?? e.repsPrimero);
  const peso =
    e.primero === null
      ? 'Sin pesos'
      : delta
        ? `${inicio} a ${textoDeCarga(e.ultimo, e.repsTextoUltimo ?? e.repsUltimo)}`
        : inicio;
  const cambio = delta
    ? { text: delta.texto, bold: true, alignment: 'center', color: COLOR_CAMBIO[delta.tendencia] }
    : { text: 'Sin comparación', color: COLOR.grisClaro, fontSize: 8, alignment: 'center' };
  return [
    celdaNombre(
      nombreCorto(e.nombre),
      e.mejor !== null ? `Mejor ${kg(e.mejor)} · ${plural(e.sesiones, 'sesión', 'sesiones')}` : '',
    ),
    { text: peso },
    cambio,
    { text: String(e.seriesHechas), alignment: 'center' },
    { text: e.volumen > 0 ? `${Math.round(e.volumen).toLocaleString('es-AR')} kg` : '—', alignment: 'center' },
  ];
}

const COLUMNAS_DE_CARGA = 5;
/** Una celda que ocupa toda la fila de la tabla de carga (pdfmake pide las celdas tapadas vacías). */
const filaEntera = (celda) => [
  { ...celda, colSpan: COLUMNAS_DE_CARGA },
  ...Array.from({ length: COLUMNAS_DE_CARGA - 1 }, () => ({})),
];
/** «Semana 1 · Lunes 19/10». */
const textoDeCuando = (o) => `${o.semana} · ${o.dia}${o.fecha ? ` ${diaYMes(o.fecha)}` : ''}`;

/** Lo que escribió el alumno de un ejercicio o superserie, debajo de su fila. */
function filaDeObservaciones(observaciones = []) {
  if (!observaciones.length) return [];
  return [
    filaEntera({
      stack: [
        { text: 'Observaciones del alumno', bold: true, fontSize: 7, color: COLOR.gris },
        ...observaciones.map((o) => ({
          text: `${textoDeCuando(o)}${o.superserie ? ` (superserie ${o.superserie})` : ''}: ${o.nota}`,
          fontSize: 8,
          italics: true,
        })),
      ],
      margin: [8, 0, 0, 0],
    }),
  ];
}

function ejercicios(reporte) {
  if (!reporte.ejercicios.length) return [];
  return [
    // En hoja nueva: así el título nunca queda solo al pie de la página anterior, separado de su tabla
    tituloSeccion('Carga por ejercicio', { pageBreak: 'before' }),
    tabla(
      ['Ejercicio', 'Peso (inicio a fin)', 'Cambio', 'Series', 'Volumen'],
      gruposDeCarga(reporte).flatMap(({ superserie, ejercicios: miembros }) => [
        ...(superserie
          ? [
              filaEntera({
                text: `Superserie: ${superserie.nombres.map(nombreCorto).join(' + ')}`,
                bold: true,
                fontSize: 9,
                color: COLOR.rojo,
              }),
            ]
          : []),
        ...miembros.flatMap((e) => [filaDeCarga(e), ...filaDeObservaciones(e.observaciones)]),
        ...filaDeObservaciones(superserie?.observaciones),
      ]),
      ['*', 95, 80, 35, 60],
    ),
    {
      text: 'Cada sesión se compara por su serie más pesada (sin peso cuenta como 0 kg) y sus repeticiones. El volumen es kg × repeticiones de las series hechas (no cuenta las que son por tiempo).',
      fontSize: 8,
      color: COLOR.grisClaro,
      margin: [0, 6, 0, 0],
    },
  ];
}

/** Todas las series de cada sesión, por ejercicio: lo que hizo el alumno sin resumir. */
function detallePorSesion(reporte) {
  // En el mismo orden que la carga: los de una superserie juntos
  const conDetalle = gruposDeCarga(reporte)
    .flatMap((g) => g.ejercicios)
    .filter((e) => e.detalle?.length);
  if (!conDetalle.length) return [];
  return [
    tituloSeccion('Detalle por sesión'),
    tabla(
      ['Ejercicio', 'Sesión', 'Series (kg×reps)'],
      conDetalle.flatMap((e) =>
        e.detalle.map((d, i) => [
          i === 0 ? celdaNombre(nombreCorto(e.nombre)) : { text: '' },
          { text: `${d.semana} · ${d.dia}${d.fecha ? ` ${diaYMes(d.fecha)}` : ''}`, fontSize: 9 },
          { text: textoDeSeries(d.series), fontSize: 9 },
        ]),
      ),
      [110, 110, '*'],
    ),
  ];
}

/**
 * @param {{ macroName: string, startDate?: string, weeks: object[] }} plan
 * @param {{ name?: string, email?: string }} alumno
 * @param {ReturnType<typeof import('./reporte.js').calcularReporte>} reporte
 * @param {{ fecha: string, estado: 'activo' | 'finalizado' | 'borrador' }} opciones  fecha de emisión (AAAA-MM-DD)
 */
export function docReporte(plan, alumno, reporte, { fecha, estado }) {
  const rango = rangoDelPlan(plan);
  const contenido = [
    ...encabezado(fecha),
    tarjeta([
      ['Alumno', nombreDelAlumno(alumno)],
      ['Ciclo', plan.macroName],
      ['Fechas', rango ? `${rango.inicio} – ${rango.fin}` : 'Sin fecha de inicio'],
      ['Estado', ESTADOS[estado] ?? ESTADOS.borrador],
    ]),
    tituloSeccion('Reporte del ciclo'),
  ];

  if (reporte.dias.total === 0) {
    contenido.push(textoVacio('Este ciclo todavía no tiene días con ejercicios: no hay nada para reportar.'));
  } else {
    if (reporte.dias.hechos === 0 && reporte.dias.omitidos === 0 && reporte.series.hechas === 0) {
      contenido.push(textoVacio('El alumno todavía no registró entrenamientos en este ciclo.'));
    }
    contenido.push(
      resumen(reporte),
      ...mejoras(reporte.ejercicios),
      ...semanas(reporte),
      ...ejercicios(reporte),
      ...detallePorSesion(reporte),
    );
  }
  return documento(contenido, `Reporte · ${nombreDelAlumno(alumno)} · ${plan.macroName}`);
}

/** Las notas internas del coach, por semana y día, con su fecha y autor. */
function notasDelCoach(grupos) {
  if (!grupos.length) return [];
  return [
    tituloSeccion('Notas del coach'),
    ...grupos.map((g) => ({
      stack: [
        { text: g.semana, bold: true, fontSize: 10, margin: [0, 4, 0, 2] },
        ...g.dias.flatMap((d) =>
          d.notas.map((n) => ({
            stack: [
              {
                text: [{ text: d.dia, bold: true }, ` · ${fechaYHora(n.creadaEn)}${n.autor ? ` · ${n.autor}` : ''}`],
                fontSize: 8,
                color: COLOR.gris,
              },
              { text: n.nota, fontSize: 9, margin: [0, 1, 0, 0] },
            ],
            margin: [8, 2, 0, 4],
          })),
        ),
      ],
      unbreakable: true,
    })),
  ];
}

/** Lo que dejó escrito el alumno, por semana, día y ejercicio: solo en los informes generados antes de que las
 * observaciones fueran con cada ejercicio. */
function observacionesDelAlumno(grupos = []) {
  if (!grupos.length) return [];
  return [
    tituloSeccion('Observaciones del alumno'),
    ...grupos.map((g) => ({
      stack: [
        { text: g.semana, bold: true, fontSize: 10, margin: [0, 4, 0, 2] },
        ...g.dias.flatMap((d) =>
          d.items.map((i) => ({
            stack: [
              { text: [{ text: d.dia, bold: true }, ` · ${i.titulo}`], fontSize: 8, color: COLOR.gris },
              { text: i.nota, fontSize: 9, margin: [0, 1, 0, 0] },
            ],
            margin: [8, 2, 0, 4],
          })),
        ),
      ],
      unbreakable: true,
    })),
  ];
}

/**
 * PDF de un informe de seguimiento (o de cierre, si abarca todo el ciclo). Sale de la foto que se guardó al
 * generarlo: los números no se recalculan.
 * @param {ReturnType<typeof import('./informes.js').armarFoto>} foto
 * @param {string} conclusion
 */
export function docInforme(foto, conclusion) {
  const { reporte } = foto;
  const semanasTexto = textoDeSemanas(foto.desde, foto.hasta);
  const contenido = [
    ...encabezado(foto.fecha),
    tarjeta([
      ['Alumno', foto.alumno],
      ['Ciclo', foto.ciclo],
      ['Semanas', foto.rango ? `${semanasTexto} · ${foto.rango.inicio} – ${foto.rango.fin}` : semanasTexto],
    ]),
    tituloSeccion(foto.cierre ? 'Informe de cierre del ciclo' : 'Informe de seguimiento'),
  ];
  const texto = String(conclusion ?? '').trim();
  if (texto) contenido.push(cajaTexto('Conclusión del coach', texto));

  if (reporte.dias.total === 0) {
    contenido.push(textoVacio('Estas semanas no tienen días con ejercicios: no hay números para mostrar.'));
  } else {
    contenido.push(resumen(reporte), ...mejoras(reporte.ejercicios), ...semanas(reporte));
  }
  contenido.push(...observacionesDelAlumno(foto.observaciones));
  if (foto.notasEnPdf) contenido.push(...notasDelCoach(foto.notas));
  if (reporte.dias.total > 0) contenido.push(...ejercicios(reporte), ...detallePorSesion(reporte));
  return documento(
    contenido,
    `${foto.cierre ? 'Informe de cierre' : 'Informe'} · ${foto.alumno} · ${foto.ciclo} · ${semanasTexto}`,
  );
}
