// Llamadas en Supabase (call_openings, call_bookings, group_calls, call_coaches).
// RLS decide quién ve el teléfono: el coach ve todos, el alumno solo el suyo,
// y quien reserva ve los horarios ocupados sin nombre ni teléfono.
// Agendar en Google Calendar lo hace la función `agendar-llamada` del servidor: la dirección del
// script del coach no llega al navegador, y el resultado queda guardado en cada turno.

const horaCorta = (hora) => String(hora || '').slice(0, 5);

function datos({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

function aJornada(fila) {
  return {
    agendaId: fila.agenda,
    fecha: fila.fecha,
    desde: horaCorta(fila.desde),
    hasta: horaCorta(fila.hasta),
    duracionMin: fila.duracion_min,
    descansoMin: fila.descanso_min,
    pausaDesde: fila.pausa_desde ? horaCorta(fila.pausa_desde) : '',
    pausaMin: fila.pausa_min ?? 0,
  };
}

/** La pausa como va a la base: sin hora de inicio (o de 0 minutos) no hay pausa. */
function pausaParaGuardar(jornada) {
  const minutos = Number(jornada.pausaMin) || 0;
  return jornada.pausaDesde && minutos > 0
    ? { pausa_desde: jornada.pausaDesde, pausa_min: minutos }
    : { pausa_desde: null, pausa_min: 0 };
}

function aTurno(fila) {
  return {
    ...(fila.id ? { id: fila.id } : {}),
    ...(fila.calendario_estado
      ? { calendarioEstado: fila.calendario_estado, calendarioError: fila.calendario_error || '' }
      : {}),
    ...(fila.meet_link ? { meet: fila.meet_link } : {}),
    agendaId: fila.agenda,
    fecha: fila.fecha,
    hora: horaCorta(fila.hora),
    nombre: fila.nombre || '',
    email: fila.email || '',
    telefono: fila.telefono || '',
    notas: fila.notas || '',
    duracionMin: fila.duracion_min,
    descansoMin: fila.descanso_min,
  };
}

function aGrupal(fila) {
  return { id: fila.id, fecha: fila.fecha, hora: horaCorta(fila.hora), enlace: fila.enlace };
}

const clave = (turno) => `${turno.agendaId}|${turno.fecha}|${turno.hora}`;

const COLUMNAS_TURNO =
  'id, agenda, fecha, hora, duracion_min, descanso_min, nombre, email, telefono, notas, calendario_estado, calendario_error, meet_link';

/** El mensaje que mandó la función del servidor (si lo hay) o el del propio error. */
async function mensajeDeError(error) {
  try {
    const detalle = await error.context?.json?.();
    if (detalle?.error) return detalle.error;
  } catch {
    // la respuesta no era JSON: se usa el mensaje del error
  }
  return error.message;
}

/** Los datos propios pisan el hueco ocupado, que no trae nombre ni teléfono. */
export function combinarTurnos(ocupados, propios) {
  const mapa = new Map(ocupados.map((turno) => [clave(turno), turno]));
  for (const propio of propios) mapa.set(clave(propio), propio);
  return [...mapa.values()];
}

/** @param {{ from: (tabla: string) => any, rpc: (fn: string) => Promise<any>, functions: { invoke: Function } }} cliente */
export function crearRepoLlamadas(cliente) {
  return {
    async leer(rol) {
      const aperturas = datos(
        await cliente
          .from('call_openings')
          .select('agenda, fecha, desde, hasta, duracion_min, descanso_min, pausa_desde, pausa_min'),
      );
      const grupales = rol === 'anon' ? [] : datos(await cliente.from('group_calls').select('id, fecha, hora, enlace'));
      if (rol === 'admin') {
        const turnos = datos(await cliente.from('call_bookings').select(COLUMNAS_TURNO));
        return { jornadas: aperturas.map(aJornada), turnos: turnos.map(aTurno), grupales: grupales.map(aGrupal) };
      }
      const ocupados = datos(await cliente.rpc('call_occupancy')).map(aTurno);
      const propios =
        rol === 'alumno' ? datos(await cliente.from('call_bookings').select(COLUMNAS_TURNO)).map(aTurno) : [];
      return {
        jornadas: aperturas.map(aJornada),
        turnos: combinarTurnos(ocupados, propios),
        grupales: grupales.map(aGrupal),
      };
    },

    /** Deja publicadas exactamente estas jornadas; las nuevas quedan a nombre de `coachId`. */
    async guardarJornadas(jornadas, coachId = null) {
      const filas = jornadas.map((jornada) => ({
        ...(coachId ? { coach_id: coachId } : {}),
        agenda: jornada.agendaId,
        fecha: jornada.fecha,
        desde: jornada.desde,
        hasta: jornada.hasta,
        duracion_min: jornada.duracionMin,
        descanso_min: jornada.descansoMin,
        ...pausaParaGuardar(jornada),
      }));
      if (filas.length) datos(await cliente.from('call_openings').upsert(filas, { onConflict: 'agenda,fecha' }));
      const actuales = datos(await cliente.from('call_openings').select('id, agenda, fecha'));
      const claves = new Set(jornadas.map((jornada) => `${jornada.agendaId}|${jornada.fecha}`));
      const sobran = actuales.filter((fila) => !claves.has(`${fila.agenda}|${fila.fecha}`)).map((fila) => fila.id);
      if (sobran.length) datos(await cliente.from('call_openings').delete().in('id', sobran));
    },

    async anotar(turno) {
      datos(
        await cliente.from('call_bookings').insert({
          ...(turno.id ? { id: turno.id } : {}),
          agenda: turno.agendaId,
          fecha: turno.fecha,
          hora: turno.hora,
          duracion_min: turno.duracionMin,
          descanso_min: turno.descansoMin,
          nombre: turno.nombre,
          email: turno.email,
          telefono: turno.telefono || '',
          notas: turno.notas || '',
        }),
      );
    },

    async soltar({ agendaId, fecha, hora }) {
      datos(await cliente.from('call_bookings').delete().eq('agenda', agendaId).eq('fecha', fecha).eq('hora', hora));
    },

    async publicarGrupal(grupal) {
      datos(
        await cliente.from('group_calls').insert({
          id: grupal.id,
          fecha: grupal.fecha,
          hora: grupal.hora,
          enlace: grupal.enlace,
        }),
      );
    },

    async cancelarGrupal(id) {
      datos(await cliente.from('group_calls').delete().eq('id', id));
    },

    /**
     * El script de Google Calendar que usa el coach `coachId`: el suyo si lo cargó y, si no, el que comparten todos
     * (el último que cargó algún coach). Solo lo pueden leer los coaches.
     * @returns {Promise<{ url: string, coachEmail: string, propio: boolean }>}
     */
    async leerScript(coachId) {
      const filas = datos(
        await cliente
          .from('call_coaches')
          .select('coach_id, script_url, coach_email')
          .order('updated_at', { ascending: false }),
      ).filter((fila) => (fila.script_url || '').trim());
      const propio = filas.find((fila) => fila.coach_id === coachId);
      const elegido = propio ?? filas[0];
      return { url: elegido?.script_url || '', coachEmail: elegido?.coach_email || '', propio: Boolean(propio) };
    },

    /** Guarda el script a nombre de `coachId`; al ser el último cargado, pasa a ser el que comparten todos. */
    async guardarScript(url, coachEmail, coachId) {
      datos(
        await cliente.from('call_coaches').upsert({
          coach_id: coachId,
          script_url: url,
          coach_email: coachEmail,
          updated_at: new Date().toISOString(),
        }),
      );
    },

    /** Pide al servidor que agende el turno en el Google Calendar de su coach. @returns {Promise<{ estado: string, error: string }>} */
    async agendar(id) {
      const { data, error } = await cliente.functions.invoke('agendar-llamada', { body: { id } });
      if (error) throw new Error(await mensajeDeError(error));
      return {
        estado: data?.estado ?? 'error',
        error: data?.error ?? '',
        ...(data?.meet ? { meet: data.meet } : {}),
      };
    },

    /**
     * Cancela el turno en el servidor: borra su evento de Google Calendar (le llega la cancelación al alumno) y libera
     * el horario. `calendario`: borrado, sin_evento (no guardó su evento: se agendó con el script viejo) o error.
     * @returns {Promise<{ calendario: string, error: string }>}
     */
    async cancelar(id) {
      const { data, error } = await cliente.functions.invoke('agendar-llamada', { body: { id, accion: 'cancelar' } });
      if (error) throw new Error(await mensajeDeError(error));
      return { calendario: data?.calendario ?? 'error', error: data?.error ?? '' };
    },

    /**
     * Avisa cuando alguien reserva, cancela, abre horarios o publica una grupal.
     * La señal no trae nombres ni teléfonos: cada pantalla vuelve a pedir lo que puede ver.
     * @param {() => void} alCambiar
     * @returns {() => void}
     */
    escuchar(alCambiar) {
      if (typeof cliente.channel !== 'function') return () => {};
      const canal = cliente.channel(`llamadas-${crypto.randomUUID().slice(0, 8)}`);
      canal.on('postgres_changes', { event: '*', schema: 'public', table: 'call_signals' }, () => alCambiar());
      canal.subscribe();
      return () => cliente.removeChannel(canal);
    },
  };
}
