// @vitest-environment node
// Informes de seguimiento de un ciclo (rango de semanas + conclusión del coach): solo los coaches los ven y los
// escriben. Mientras es borrador se edita; al generarlo queda congelado (la foto de los números no cambia más).
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const migracion = (nombre) =>
  readFileSync(new URL(`../../../../supabase/migrations/${nombre}`, import.meta.url), 'utf8');
const ENTRENAMIENTO = migracion('20261016000000_training_tables.sql');
const INFORMES = migracion('20261207000000_informes.sql');

const COACH = '00000000-0000-0000-0000-00000000000c';
const COACH2 = '00000000-0000-0000-0000-00000000000d';
const ANA = '00000000-0000-0000-0000-0000000000a1';
const OTRO = '00000000-0000-0000-0000-0000000000ff';
const PLAN = JSON.stringify({ macroName: 'Fuerza', weeks: [] });
const FOTO = JSON.stringify({ version: 1, reporte: {} });

const SUPABASE_MINIMO = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table public.profiles (id uuid primary key, role text not null default 'alumno', name text, email text);
  create function public.is_admin() returns boolean language sql security definer stable
    as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin') $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on all functions in schema public to anon, authenticated;
`;

let db;
let cicloId;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_MINIMO);
  await db.exec(ENTRENAMIENTO);
  await db.exec(INFORMES);
  await db.exec(INFORMES); // se puede aplicar de nuevo
}, 60_000); // arrancar Postgres en memoria (WASM) puede tardar con la máquina cargada

afterAll(() => db.close());

beforeEach(async () => {
  await db.exec('reset role');
  await db.exec('truncate public.training_cycles, public.profiles cascade');
  await db.exec(`insert into public.profiles (id, role, name, email) values
    ('${COACH}', 'admin', 'Juan Coach', 'juan@test.com'),
    ('${COACH2}', 'admin', null, 'sofi@test.com'),
    ('${ANA}', 'alumno', 'Ana', 'ana@test.com')`);
  const { rows } = await db.query(
    `insert into public.training_cycles (student_id, status, plan) values ($1, 'activo', $2) returning id`,
    [ANA, PLAN],
  );
  cicloId = rows[0].id;
});

async function como(usuario, sql, params = []) {
  await db.exec(usuario ? 'set role authenticated' : 'set role anon');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [usuario ?? '']);
  try {
    return await db.query(sql, params);
  } finally {
    await db.exec('reset role');
  }
}

const crear = (usuario, desde = 1, hasta = 2, extra = '') =>
  como(
    usuario,
    `insert into public.training_reports (cycle_id, student_id, semana_desde, semana_hasta${extra ? ', author_id, author_name' : ''})
     values ($1, $2, $3, $4${extra}) returning *`,
    [cicloId, ANA, desde, hasta],
  );

const generar = (usuario, id, foto = FOTO) =>
  como(
    usuario,
    `update public.training_reports set estado = 'generado', snapshot = $2, conclusion = 'Buen bloque' where id = $1 returning *`,
    [id, foto],
  );

describe('informes del ciclo', () => {
  it('el coach crea un borrador y la base guarda quién y cuándo', async () => {
    const { rows } = await crear(COACH);
    expect(rows[0]).toMatchObject({
      author_id: COACH,
      author_name: 'Juan Coach',
      estado: 'borrador',
      conclusion: '',
      semana_desde: 1,
      semana_hasta: 2,
      snapshot: null,
      generated_at: null,
    });
    expect(rows[0].created_at).toBeInstanceOf(Date);
  });

  it('no se puede firmar a nombre de otro coach; sin nombre queda el mail', async () => {
    const { rows } = await crear(COACH2, 1, 2, `, '${OTRO}', 'Impostor'`);
    expect(rows[0]).toMatchObject({ author_id: COACH2, author_name: 'sofi@test.com' });
  });

  it('el rango de semanas tiene que tener sentido', async () => {
    await expect(crear(COACH, 0, 2)).rejects.toThrow(/check/i);
    await expect(crear(COACH, 3, 2)).rejects.toThrow(/check/i);
  });

  it('el borrador se edita (semanas y conclusión) y cualquier coach lo ve', async () => {
    const { rows } = await crear(COACH);
    await como(COACH2, `update public.training_reports set semana_hasta = 3, conclusion = 'Viene bien' where id = $1`, [
      rows[0].id,
    ]);
    const leido = await como(COACH, 'select semana_hasta, conclusion from public.training_reports');
    expect(leido.rows).toEqual([{ semana_hasta: 3, conclusion: 'Viene bien' }]);
  });

  it('al generarlo guarda la foto y la fecha; después ya no se modifica, pero se puede borrar', async () => {
    const { rows } = await crear(COACH);
    const generado = (await generar(COACH, rows[0].id)).rows[0];
    expect(generado.estado).toBe('generado');
    expect(generado.generated_at).toBeInstanceOf(Date);
    expect(generado.snapshot).toEqual({ version: 1, reporte: {} });

    await expect(
      como(COACH, `update public.training_reports set conclusion = 'otra' where id = $1`, [rows[0].id]),
    ).rejects.toThrow(/generado/i);
    await expect(
      como(COACH, `update public.training_reports set estado = 'borrador' where id = $1`, [rows[0].id]),
    ).rejects.toThrow(/generado/i);

    await como(COACH, 'delete from public.training_reports where id = $1', [rows[0].id]);
    expect((await db.query('select 1 from public.training_reports')).rows).toHaveLength(0);
  });

  it('no se genera sin la foto de los números', async () => {
    const { rows } = await crear(COACH);
    await expect(
      como(COACH, `update public.training_reports set estado = 'generado' where id = $1`, [rows[0].id]),
    ).rejects.toThrow(/check/i);
  });

  it('el alumno no los ve ni los escribe, y sin cuenta tampoco', async () => {
    await crear(COACH);
    expect((await como(ANA, 'select 1 from public.training_reports')).rows).toEqual([]);
    await expect(crear(ANA)).rejects.toThrow(/row-level security/i);
    await expect(como(null, 'select 1 from public.training_reports')).rejects.toThrow(/permission denied/i);
  });

  it('una conclusión enorme no se guarda', async () => {
    const { rows } = await crear(COACH);
    await expect(
      como(COACH, `update public.training_reports set conclusion = $2 where id = $1`, [rows[0].id, 'x'.repeat(8001)]),
    ).rejects.toThrow(/check/i);
  });

  it('al borrar el ciclo se borran sus informes', async () => {
    await crear(COACH);
    await db.query('delete from public.training_cycles where id = $1', [cicloId]);
    expect((await db.query('select 1 from public.training_reports')).rows).toHaveLength(0);
  });
});
