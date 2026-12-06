-- ============================================================
-- Notas internas del coach sobre un día de entrenamiento del alumno (semana y día del plan del ciclo).
-- Solo las ven y las escriben los coaches (admin): el alumno nunca, ni desde la app ni desde la base.
-- No se editan: se crean y se borran. Quién la escribió y cuándo lo pone la base, para la trazabilidad.
-- Entra en Realtime para que aparezcan solas en el seguimiento en vivo. Idempotente.
-- ============================================================

create table if not exists public.training_notes (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null,
  student_id uuid not null,
  day_id text not null check (char_length(day_id) between 1 and 200),
  nota text not null check (char_length(btrim(nota)) between 1 and 4000),
  author_id uuid,
  author_name text not null default '',
  created_at timestamptz not null default now(),
  foreign key (cycle_id, student_id) references public.training_cycles(id, student_id) on delete cascade
);

create index if not exists idx_training_notes_cycle on public.training_notes(cycle_id, created_at);

-- Autor y fecha los decide la base: el coach que está conectado y su nombre (o su mail si no cargó nombre)
create or replace function public.training_note_autor()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.author_id := auth.uid();
  new.author_name := coalesce(
    (select coalesce(nullif(btrim(p.name), ''), p.email, '') from public.profiles p where p.id = auth.uid()),
    ''
  );
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists trg_training_note_autor on public.training_notes;
create trigger trg_training_note_autor
  before insert on public.training_notes
  for each row execute function public.training_note_autor();

alter table public.training_notes enable row level security;

-- Sin update: las notas no se editan
revoke all on public.training_notes from anon, authenticated;
grant select, insert, delete on public.training_notes to authenticated;

drop policy if exists "notas coach" on public.training_notes;
create policy "notas coach" on public.training_notes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'training_notes'
  ) then
    alter publication supabase_realtime add table public.training_notes;
  end if;
end
$$;
