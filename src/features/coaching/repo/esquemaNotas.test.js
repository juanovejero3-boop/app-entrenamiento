// @vitest-environment node
// Notas internas del coach por día de entrenamiento: solo los coaches las ven y las escriben; el alumno nunca.
// Quién la escribió y cuándo lo pone la base (no se confía en el navegador).
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const migracion = (nombre) =>
  readFileSync(new URL(`../../../../supabase/migrations/${nombre}`, import.meta.url), 'utf8');
const ENTRENAMIENTO = migracion('20261016000000_training_tables.sql');
const NOTAS = migracion('20261206000000_notas_coach.sql');

const COACH = '00000000-0000-0000-0000-00000000000c';
const COACH2 = '00000000-0000-0000-0000-00000000000d';
const ANA = '00000000-0000-0000-0000-0000000000a1';
const OTRO = '00000000-0000-0000-0000-0000000000ff';
const PLAN = JSON.stringify({ macroName: 'Fuerza', weeks: [] });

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
  await db.exec('create publication supabase_realtime');
  await db.exec(ENTRENAMIENTO);
  await db.exec(NOTAS);
  await db.exec(NOTAS); // se puede aplicar de nuevo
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

const anotar = (usuario, nota = 'Venía cansada', extra = '') =>
  como(
    usuario,
    `insert into public.training_notes (cycle_id, student_id, day_id, nota${extra ? ', author_id, author_name' : ''})
     values ($1, $2, 'd1', $3${extra}) returning author_id, author_name, created_at`,
    [cicloId, ANA, nota],
  );

describe('notas internas del coach', () => {
  it('el coach anota en un día y la base guarda quién y cuándo', async () => {
    const { rows } = await anotar(COACH);
    expect(rows[0]).toMatchObject({ author_id: COACH, author_name: 'Juan Coach' });
    expect(rows[0].created_at).toBeInstanceOf(Date);
  });

  it('sin nombre en el perfil, queda el mail del coach', async () => {
    const { rows } = await anotar(COACH2);
    expect(rows[0].author_name).toBe('sofi@test.com');
  });

  it('no se puede firmar a nombre de otro coach', async () => {
    const { rows } = await anotar(COACH, 'x', `, '${OTRO}', 'Impostor'`);
    expect(rows[0]).toMatchObject({ author_id: COACH, author_name: 'Juan Coach' });
  });

  it('todos los coaches las ven y las pueden borrar', async () => {
    await anotar(COACH);
    expect((await como(COACH2, 'select nota from public.training_notes')).rows).toEqual([{ nota: 'Venía cansada' }]);
    await como(COACH2, 'delete from public.training_notes');
    expect((await db.query('select 1 from public.training_notes')).rows).toHaveLength(0);
  });

  it('el alumno no las ve ni las puede escribir, y sin cuenta tampoco', async () => {
    await anotar(COACH);
    expect((await como(ANA, 'select nota from public.training_notes')).rows).toEqual([]);
    await expect(anotar(ANA, 'mía')).rejects.toThrow(/row-level security/i);
    await como(ANA, 'delete from public.training_notes');
    expect((await db.query('select 1 from public.training_notes')).rows).toHaveLength(1);
    await expect(como(null, 'select nota from public.training_notes')).rejects.toThrow(/permission denied/i);
  });

  it('una nota vacía o enorme no se guarda', async () => {
    await expect(anotar(COACH, '   ')).rejects.toThrow(/check/i);
    await expect(anotar(COACH, 'x'.repeat(4001))).rejects.toThrow(/check/i);
  });

  it('no se editan: solo se crean y se borran', async () => {
    await anotar(COACH);
    await expect(como(COACH, `update public.training_notes set nota = 'otra'`)).rejects.toThrow(/permission denied/i);
    expect((await db.query('select nota from public.training_notes')).rows).toEqual([{ nota: 'Venía cansada' }]);
  });

  it('al borrar el ciclo se borran sus notas', async () => {
    await anotar(COACH);
    await db.query('delete from public.training_cycles where id = $1', [cicloId]);
    expect((await db.query('select 1 from public.training_notes')).rows).toHaveLength(0);
  });

  it('entra en Realtime, para verlas en el seguimiento en vivo', async () => {
    const { rows } = await db.query(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'training_notes'`,
    );
    expect(rows).toHaveLength(1);
  });
});
