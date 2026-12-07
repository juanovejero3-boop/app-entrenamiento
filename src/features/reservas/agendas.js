// Jornadas de llamadas del coach. Cada una es un día concreto ya generado:
// fecha, rango, duración y descanso de después. No hay días de la semana fijos.
// Se ofrece un inicio cada llamada más su descanso (30 + 15: 08:30, 09:15, 10:00…). Al reservar, la llamada más
// el descanso ocupan ese tramo y se sacan los inicios que se le pisan, también los de la otra agenda del día.
// Una pausa opcional (desde una hora, tantos minutos) corta la jornada: no se ofrecen llamadas que se le pisen y la
// siguiente arranca justo cuando termina.

/** @typedef {{ agendaId: string, fecha: string, desde: string, hasta: string, duracionMin: number, descansoMin: number, pausaDesde?: string, pausaMin?: number }} Jornada */
/** @typedef {{ agendaId: string, fecha: string, hora: string }} Turno */

/** Lo que el formulario propone antes de generar. */
export function valoresIniciales() {
  return {
    primera: {
      id: 'primera',
      nombre: 'Primera llamada',
      duracionMin: 20,
      descansoMin: 0,
      desde: '14:00',
      hasta: '20:00',
      pausaDesde: '',
      pausaMin: 60,
    },
    seguimiento: {
      id: 'seguimiento',
      nombre: 'Seguimiento',
      duracionMin: 30,
      descansoMin: 30,
      desde: '08:30',
      hasta: '19:30',
      pausaDesde: '',
      pausaMin: 60,
    },
  };
}

const aMinutos = (hora) => {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
};

const aHora = (minutos) =>
  `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;

/** [inicio, fin) de la llamada más el descanso de después. */
function bloque(jornada, hora) {
  const inicio = aMinutos(hora);
  return [inicio, inicio + jornada.duracionMin + jornada.descansoMin];
}

const sePisan = ([a0, a1], [b0, b1]) => a0 < b1 && b0 < a1;

/** [inicio, fin) de la pausa de la jornada, o null si no tiene. */
function pausaDe(jornada) {
  const minutos = Number(jornada.pausaMin) || 0;
  if (!jornada.pausaDesde || minutos <= 0) return null;
  const inicio = aMinutos(jornada.pausaDesde);
  return [inicio, inicio + minutos];
}

/**
 * Horarios de inicio de una jornada ya generada.
 * `turnos` ocupan al coach ese día; `jornadas` dice cuánto dura cada uno.
 * @param {Jornada} jornada
 * @param {Turno[]} turnos
 * @param {Jornada[]} jornadas
 * @returns {string[]}
 */
export function huecosDeJornada(jornada, turnos, jornadas) {
  // Cada inicio deja lugar a la llamada y a su descanso: lo que ve el coach es lo que se ofrece
  const paso = jornada.duracionMin + Math.max(0, jornada.descansoMin || 0);
  if (jornada.duracionMin <= 0) return [];

  const delDia = jornadas.filter((otra) => otra.fecha === jornada.fecha);
  const ocupados = [];
  for (const turno of turnos) {
    if (turno.fecha !== jornada.fecha) continue;
    const de = delDia.find((otra) => otra.agendaId === turno.agendaId);
    if (de) ocupados.push(bloque(de, turno.hora));
  }

  const abre = aMinutos(jornada.desde);
  const cierra = aMinutos(jornada.hasta);
  const pausa = pausaDe(jornada);
  const huecos = [];
  for (let minuto = abre; minuto + jornada.duracionMin <= cierra; minuto += paso) {
    // Una llamada que se pisa con la pausa no se ofrece: la siguiente arranca cuando la pausa termina
    if (pausa && sePisan([minuto, minuto + jornada.duracionMin], pausa)) {
      minuto = pausa[1] - paso;
      continue;
    }
    const hora = aHora(minuto);
    if (ocupados.some((ocupado) => sePisan(bloque(jornada, hora), ocupado))) continue;
    huecos.push(hora);
  }
  return huecos;
}
