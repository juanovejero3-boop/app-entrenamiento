// @vitest-environment node
// La migración que devuelve a los alumnos el permiso de ver las llamadas grupales (en producción faltaba la regla).
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const migracion = (nombre) => readFileSync(new URL(`../../../supabase/migrations/${nombre}`, import.meta.url), 'utf8');
const LLAMADAS = migracion('20261125000000_llamadas.sql');
const GRUPALES = migracion('20261201000000_grupales_alumnos.sql');

const ANA = '00000000-0000-0000-0000-0000000000a1';

const SUPABASE_MINIMO = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table public.profiles (id uuid primary key, role text not null default 'alumno', email text);
  create function public.is_admin() returns boolean language sql security definer stable
    as $$ select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin') $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on all functions in schema public to anon, authenticated;
`;

let db;

async function como(usuario, sql) {
  await db.exec(usuario ? 'set role authenticated' : 'set role anon');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [usuario ?? '']);
  try {
    return await db.query(sql);
  } finally {
    await db.exec('reset role');
  }
}

describe('migración: los alumnos ven las grupales', () => {
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(SUPABASE_MINIMO);
    await db.exec(`insert into public.profiles (id, role, email) values ('${ANA}', 'alumno', 'ana@test.com')`);
    await db.exec(LLAMADAS);
    // Como estaba producción: solo la regla del coach
    await db.exec('drop policy "grupales alumno" on public.group_calls');
    await db.exec(`insert into public.group_calls (id, fecha, hora, enlace)
      values ('00000000-0000-0000-0000-000000000091', '2026-12-03', '20:00', 'https://meet.google.com/abc')`);
  }, 60_000); // arrancar Postgres en memoria (WASM) puede tardar con la máquina cargada
  afterAll(() => db.close());

  it('sin la regla el alumno no ve nada; con la migración ve la grupal, y aplicarla dos veces no rompe', async () => {
    expect((await como(ANA, 'select id from public.group_calls')).rows).toEqual([]);
    await db.exec(GRUPALES);
    await db.exec(GRUPALES);
    expect((await como(ANA, 'select enlace from public.group_calls')).rows).toEqual([
      { enlace: 'https://meet.google.com/abc' },
    ]);
  });

  it('el alumno la ve pero no la puede cambiar, y sin cuenta no se ve', async () => {
    await como(ANA, `delete from public.group_calls`);
    expect((await db.query('select id from public.group_calls')).rows).toHaveLength(1);
    await expect(como(null, 'select id from public.group_calls')).rejects.toThrow(/permission denied/i);
  });
});
