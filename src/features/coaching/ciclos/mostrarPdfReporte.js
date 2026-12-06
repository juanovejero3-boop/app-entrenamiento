// Genera el PDF del reporte de un ciclo y lo muestra en la vista previa (con descargar y abrir).
import { hoyISO } from '../../../lib/fecha.js';
import { mostrarProcesando, ocultarProcesando, toast } from '../../../lib/ui.js';
import { generarPdfBlob } from '../pdf/generar.js';
import { nombreArchivo } from '../pdf/nombre.js';
import { abrirVistaPrevia } from '../pdf/vistaPrevia.js';
import { docReporte } from './pdfReporte.js';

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
