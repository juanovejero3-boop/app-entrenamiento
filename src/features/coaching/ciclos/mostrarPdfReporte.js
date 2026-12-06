// Genera el PDF del reporte de un ciclo (o de un informe de seguimiento) y lo muestra en la vista previa
// (con descargar y abrir).
import { hoyISO } from '../../../lib/fecha.js';
import { mostrarProcesando, ocultarProcesando, toast } from '../../../lib/ui.js';
import { generarPdfBlob } from '../pdf/generar.js';
import { nombreArchivo } from '../pdf/nombre.js';
import { abrirVistaPrevia } from '../pdf/vistaPrevia.js';
import { docInforme, docReporte } from './pdfReporte.js';

/**
 * @param {Parameters<typeof docReporte>[0]} plan
 * @param {{ name?: string, email?: string }} alumno
 * @param {Parameters<typeof docReporte>[2]} reporte
 * @param {{ estado: 'activo' | 'finalizado' | 'borrador' }} opciones
 */
export async function mostrarPdfReporte(plan, alumno, reporte, { estado }) {
  const fecha = hoyISO();
  mostrarProcesando('Generando PDF...');
  try {
    const blob = await generarPdfBlob(docReporte(plan, alumno, reporte, { fecha, estado }));
    await abrirVistaPrevia({
      blob,
      nombreArchivo: nombreArchivo('reporte', alumno, fecha),
      titulo: 'PDF del reporte del ciclo',
    });
  } catch (error) {
    console.error('No se pudo generar el PDF', error);
    toast('No se pudo generar el PDF', false);
  } finally {
    ocultarProcesando();
  }
}

/**
 * El PDF de un informe de seguimiento, armado con la foto que se guardó al generarlo.
 * @param {Parameters<typeof docInforme>[0]} foto
 * @param {string} conclusion
 */
export async function mostrarPdfInforme(foto, conclusion) {
  mostrarProcesando('Generando PDF...');
  try {
    const blob = await generarPdfBlob(docInforme(foto, conclusion));
    await abrirVistaPrevia({
      blob,
      nombreArchivo: nombreArchivo(foto.cierre ? 'informe-cierre' : 'informe', { name: foto.alumno }, foto.fecha),
      titulo: foto.cierre ? 'PDF del informe de cierre' : 'PDF del informe',
    });
  } catch (error) {
    console.error('No se pudo generar el PDF', error);
    toast('No se pudo generar el PDF', false);
  } finally {
    ocultarProcesando();
  }
}
