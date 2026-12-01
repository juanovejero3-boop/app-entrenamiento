import { describe, expect, it } from 'vitest';
import { pantallaReservaConfirmada } from './confirmacionPrimera.js';

const RESERVA = {
  fecha: '2026-12-20',
  hora: '09:00',
  duracionMin: 20,
  email: 'ana@test.com',
  telefono: '+54 9 11 5555',
  enCalendario: true,
};

const texto = (html) => {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div.textContent.replace(/\s+/g, ' ');
};

describe('pantalla de primera llamada agendada', () => {
  it('dice qué sigue: la invitación al mail, el contacto por WhatsApp y cómo entrar', () => {
    const t = texto(pantallaReservaConfirmada(RESERVA));
    expect(t).toMatch(/llamada agendada/i);
    expect(t).toContain('domingo 20/12');
    expect(t).toContain('09:00');
    expect(t).toContain('20 minutos');
    expect(t).toMatch(/invitación.*ana@test\.com/i);
    expect(t).toMatch(/whatsapp.*\+54 9 11 5555/i);
    expect(t).toMatch(/link/i);
    expect(t).not.toMatch(/y un mail/i); // el mail con los datos le llega solo al coach
  });

  it('si no se pudo agendar en el calendario, no promete la invitación: le confirman por mail', () => {
    const t = texto(pantallaReservaConfirmada({ ...RESERVA, enCalendario: false }));
    expect(t).not.toMatch(/te enviamos una invitación/i);
    expect(t).toMatch(/te confirmamos/i);
    expect(t).toContain('ana@test.com');
  });

  it('escapa lo que escribió quien reservó', () => {
    const html = pantallaReservaConfirmada({ ...RESERVA, email: '<b>x</b>@test.com' });
    expect(html).not.toContain('<b>x</b>');
  });
});
