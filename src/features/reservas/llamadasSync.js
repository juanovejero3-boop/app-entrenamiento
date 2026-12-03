// Puente entre la agenda de este navegador y Supabase.
// Si nadie conectó el repo (los tests), todo sigue en localStorage.
// Agendar en Google Calendar lo hace el servidor (función agendar-llamada), no el navegador.
import { state } from '../../state.js';
import { AVISO_RESERVA, guardarAgenda, guardarGrupales } from './reservaLocal.js';

let repo = null;
let script = { url: '', coachEmail: '', propio: true };
/** Por qué falló la última lectura ('' si anduvo, o si no hay repo). */
let errorDeLectura = '';

/** @param {ReturnType<import('./llamadasRepo.js').crearRepoLlamadas> | null} siguiente */
export function conectarLlamadas(siguiente) {
  repo = siguiente;
}

function rol() {
  if (!state.currentUser) return 'anon';
  return state.userProfile?.role === 'admin' ? 'admin' : 'alumno';
}

/** Baja jornadas, turnos y grupales. Devuelve false si no hay repo o falló la lectura. */
export async function traerLlamadas() {
  if (!repo) return false;
  const quien = rol();
  try {
    const datos = await repo.leer(quien);
    guardarAgenda(datos.jornadas, datos.turnos);
    guardarGrupales(datos.grupales);
    errorDeLectura = '';
    if (quien === 'admin') {
      try {
        script = await repo.leerScript(state.currentUser?.id);
      } catch (error) {
        console.warn('No se pudo leer el script del calendario.', error);
      }
    }
    return true;
  } catch (error) {
    console.warn('No se pudieron leer las llamadas.', error);
    errorDeLectura = error?.message || 'Error desconocido';
    return false;
  }
}

/** Por qué no se pudieron leer las llamadas la última vez ('' si se leyeron bien). */
export function errorAlTraer() {
  return errorDeLectura;
}

/**
 * Escucha el aviso de que cambiaron las llamadas y junta varios seguidos en una sola recarga.
 * Sin repo (tests) no escucha. Devuelve la función para dejar de escuchar.
 * @param {() => void} alCambiar
 */
export function escucharLlamadas(alCambiar) {
  if (!repo?.escuchar) return () => {};
  let espera = null;
  const dejar = repo.escuchar(() => {
    clearTimeout(espera);
    espera = setTimeout(alCambiar, 300);
  });
  return () => {
    clearTimeout(espera);
    dejar();
  };
}

export function guardarJornadasRemotas(jornadas) {
  if (!repo) return Promise.resolve();
  return repo.guardarJornadas(jornadas, state.currentUser?.id ?? null);
}

/** El texto que ve quien reserva si la base rechaza el turno o si falla otra cosa. */
export function avisoDeGuardarTurno(error) {
  const texto = String(error?.message || '');
  if (texto.includes('uq_call_bookings_email_dia')) return AVISO_RESERVA['ya-tiene-turno'];
  return 'No se pudo guardar el turno. Probá de nuevo.';
}

export function anotarTurnoRemoto(turno, jornada) {
  if (!repo || !jornada) return Promise.resolve();
  return repo.anotar({
    ...turno,
    duracionMin: jornada.duracionMin,
    descansoMin: jornada.descansoMin,
  });
}

export function soltarTurnoRemoto(clave) {
  if (!repo) return Promise.resolve();
  return repo.soltar(clave);
}

/**
 * Cancela un turno: si tiene id (está en la cuenta) lo cancela el servidor, que también borra su evento del
 * calendario; si no, solo se libera el horario.
 * @returns {Promise<{ calendario: string, error: string } | null>} null si no hubo evento que mirar
 */
export async function cancelarTurnoRemoto(turno) {
  if (!repo) return null;
  if (turno?.id && repo.cancelar) return repo.cancelar(turno.id);
  await repo.soltar({ agendaId: turno.agendaId, fecha: turno.fecha, hora: turno.hora });
  return null;
}

/** El aviso para el coach si el turno se liberó pero su evento sigue en el calendario ('' si no hace falta). */
export function avisoDeCancelacion(resultado, turno) {
  if (!resultado) return '';
  if (resultado.calendario === 'error') {
    return `El turno se liberó, pero no se pudo borrar el evento del calendario (${resultado.error}). Borralo a mano.`;
  }
  if (resultado.calendario === 'sin_evento' && turno?.calendarioEstado === 'agendado') {
    return 'El turno se liberó. Se había agendado con el script anterior: borralo a mano del calendario.';
  }
  return '';
}

export function publicarGrupalRemoto(grupal) {
  if (!repo) return Promise.resolve();
  return repo.publicarGrupal(grupal);
}

export function cancelarGrupalRemoto(id) {
  if (!repo) return Promise.resolve();
  return repo.cancelarGrupal(id);
}

export function urlScript() {
  return script.url;
}

/** Si el script que se usa lo cargó otro coach, su mail (el script es compartido); si es el propio, ''. */
export function scriptCompartidoDe() {
  return script.url && script.propio === false ? script.coachEmail : '';
}

/** Sin repo (tests) la agenda se ve. Con repo, solo si el coach ya guardó el script. */
export function scriptListo() {
  return !repo || Boolean(script.url.trim());
}

export function guardarScriptRemoto(url, coachEmail) {
  script = { url: (url || '').trim(), coachEmail: (coachEmail || '').trim(), propio: true };
  if (!repo) return Promise.resolve();
  return repo.guardarScript(script.url, script.coachEmail, state.currentUser?.id);
}

/**
 * Pide al servidor que agende el turno en el Google Calendar del coach. El turno ya está guardado: si esto falla,
 * queda marcado y el coach lo ve con su motivo para reintentar.
 * @returns {Promise<{ estado: string, error: string } | null>} null si no hay repo (tests)
 */
export async function agendarCalendario(turno) {
  if (!repo || !turno?.id) return null;
  try {
    return await repo.agendar(turno.id);
  } catch (error) {
    console.warn('No se pudo agendar en el calendario.', error);
    return { estado: 'error', error: error?.message || 'No se pudo agendar' };
  }
}
