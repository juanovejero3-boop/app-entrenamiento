// Pantalla que ve el posible cliente después de agendar su primera llamada desde la landing: el resumen del turno y
// qué pasa ahora (invitación por mail con el link, contacto por WhatsApp, cómo entrar).
import { escapeAttr as esc } from '../../lib/dom.js';
import { textoFecha } from './reservaLocal.js';

/**
 * @param {{ fecha: string, hora: string, duracionMin?: number, email: string, telefono?: string, enCalendario: boolean }} reserva
 */
export function pantallaReservaConfirmada({ fecha, hora, duracionMin, email, telefono, enCalendario }) {
  const pasos = [
    enCalendario
      ? `Te enviamos una invitación de Google Calendar y un mail a <b class="text-white">${esc(email)}</b> con el link de la llamada. Aceptala y te queda agendada.`
      : `En breve te confirmamos la llamada por mail a <b class="text-white">${esc(email)}</b>, con el link para entrar.`,
    telefono
      ? `Te vamos a escribir por WhatsApp al <b class="text-white">${esc(telefono)}</b> para confirmar y conocerte un poco antes.`
      : 'Te vamos a contactar para confirmar la llamada.',
    'A la hora indicada, entrá desde el link de la invitación. Si necesitás cambiar el horario, respondé el mail.',
  ];
  return `
    <div data-reserva-confirmada class="bg-cyberCard p-6 rounded-2xl border border-neonRed space-y-4 shadow-2xl text-center">
      <i class="fa-solid fa-fire text-5xl text-neonRed mb-2 drop-shadow-[0_0_15px_rgba(255,0,0,0.8)]"></i>
      <h3 class="text-white font-black text-2xl uppercase tracking-wide">¡Llamada agendada!</h3>
      <p class="text-sm text-gray-300 font-bold">Te felicito por tomar acción y dar el primer paso para transformar tu físico.</p>

      <div class="bg-cyberDark/80 p-4 rounded-xl border border-gray-700 text-left shadow-inner space-y-1">
        <p class="text-xs text-gray-400 uppercase tracking-widest mb-2 font-bold border-b border-gray-800 pb-2">Tu llamada</p>
        <p class="text-sm text-white capitalize"><i class="fa-regular fa-calendar-check text-neonRed w-5"></i> <b>${esc(textoFecha(fecha))}</b></p>
        <p class="text-sm text-white"><i class="fa-regular fa-clock text-neonRed w-5"></i> <b>${esc(hora)}</b> (hora Argentina)${duracionMin ? ` · ${esc(String(duracionMin))} minutos` : ''}</p>
      </div>

      <div class="text-left space-y-2">
        <p class="text-xs text-gray-400 uppercase tracking-widest font-bold">Qué sigue</p>
        <ol class="space-y-2">${pasos
          .map(
            (paso, i) =>
              `<li class="flex gap-3 text-[13px] text-gray-300"><span class="shrink-0 w-6 h-6 rounded-full bg-neonRed text-white text-xs font-black flex items-center justify-center">${i + 1}</span><span>${paso}</span></li>`,
          )
          .join('')}</ol>
      </div>

      <button data-click="recargarPagina" class="w-full py-4 mt-2 bg-gray-800 hover:bg-gray-700 text-white font-bold text-xs rounded-xl uppercase tracking-wider shadow-lg transition duration-300">
        Volver al inicio
      </button>
    </div>`;
}
