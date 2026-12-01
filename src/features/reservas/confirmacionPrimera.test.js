import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../lib/acciones.js';
import { pantallaReservaConfirmada, telefonoLocal } from './confirmacionPrimera.js';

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
    expect(t).toMatch(/whatsapp.*11 5555/i);
    expect(t).not.toContain('+54');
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

describe('pantalla de primera llamada: link de la Meet', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });
  const MEET = 'https://meet.google.com/abc-defg-hij';

  it('muestra el link de la Meet con botones para entrar y para copiarlo', async () => {
    const escribir = vi.fn(async () => {});
    vi.stubGlobal('navigator', { clipboard: { writeText: escribir } });
    document.body.innerHTML = pantallaReservaConfirmada({ ...RESERVA, meet: MEET });
    expect(document.querySelector('a[data-meet]').href).toBe(MEET);
    expect(document.body.textContent).toContain('meet.google.com/abc-defg-hij');

    document.querySelector('[data-click="primeraCopiarMeet"]').click();

    await vi.waitFor(() => expect(escribir).toHaveBeenCalledWith(MEET));
    await vi.waitFor(() =>
      expect(document.querySelector('[data-click="primeraCopiarMeet"]').textContent).toMatch(/copiado/i),
    );
  });

  it('sin Meet (o con un link que no es de Meet) no muestra el bloque', () => {
    expect(pantallaReservaConfirmada(RESERVA)).not.toContain('data-meet');
    expect(pantallaReservaConfirmada({ ...RESERVA, meet: 'javascript:alert(1)' })).not.toContain('data-meet');
  });
});

describe('teléfono sin el código de país', () => {
  it('saca el +54 y el 9 de los celulares argentinos', () => {
    expect(telefonoLocal('+54 9 11 5555 1234')).toBe('11 5555 1234');
    expect(telefonoLocal('+5491155551234')).toBe('1155551234');
    expect(telefonoLocal('54 9 351 444 5555')).toBe('351 444 5555');
  });

  it('deja como está un número local o de otro país', () => {
    expect(telefonoLocal('11 5555 1234')).toBe('11 5555 1234');
    expect(telefonoLocal('+34 600 111 222')).toBe('+34 600 111 222');
  });
});
