-- ============================================================
-- Aviso de llamadas, sin datos personales.
-- Realtime respeta los permisos: un alumno no puede leer los turnos de
-- otro, así que escuchar call_bookings no le avisaría cuando alguien
-- reserva. Esta fila solo dice "cambiaron las llamadas". Al recibirla,
-- cada pantalla vuelve a traer lo que sí puede ver.
-- Se actualiza al reservar, cancelar, abrir horarios o publicar una grupal.
-- ============================================================

create table if not exists public.call_signals (
  id text primary key,
  updated_at timestamptz not null default now()
);

insert into public.call_signals (id) values ('llamadas')
on conflict (id) do nothing;

alter table public.call_signals enable row level security;
grant select on public.call_signals to anon, authenticated;
revoke insert, update, delete on public.call_signals from anon, authenticated;

drop policy if exists "aviso de llamadas" on public.call_signals;
create policy "aviso de llamadas" on public.call_signals
  for select using (true);

create or replace function public.call_avisar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.call_signals set updated_at = clock_timestamp() where id = 'llamadas';
  return null;
end;
$$;

drop trigger if exists trg_call_bookings_avisar on public.call_bookings;
create trigger trg_call_bookings_avisar
  after insert or update or delete on public.call_bookings
  for each row execute function public.call_avisar();

drop trigger if exists trg_call_openings_avisar on public.call_openings;
create trigger trg_call_openings_avisar
  after insert or update or delete on public.call_openings
  for each row execute function public.call_avisar();

drop trigger if exists trg_group_calls_avisar on public.group_calls;
create trigger trg_group_calls_avisar
  after insert or update or delete on public.group_calls
  for each row execute function public.call_avisar();

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'call_signals'
  ) then
    alter publication supabase_realtime add table public.call_signals;
  end if;
end
$$;
