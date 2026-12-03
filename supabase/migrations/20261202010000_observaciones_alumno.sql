-- ============================================================
-- Observación del alumno sobre un ejercicio o una superserie.
-- La clave es el id del ejercicio, o ss:id1|id2 para la superserie.
-- El coach la lee (es admin); el alumno escribe la suya en el ciclo activo.
-- Entra en Realtime para que el coach la vea en el seguimiento en vivo.
-- ============================================================

create table if not exists public.training_observations (
  cycle_id uuid not null,
  student_id uuid not null,
  clave text not null check (char_length(clave) between 1 and 800),
  nota text not null default '' check (char_length(nota) <= 1000),
  updated_at timestamptz not null default now(),
  primary key (cycle_id, clave),
  foreign key (cycle_id, student_id) references public.training_cycles(id, student_id) on delete cascade
);

alter table public.training_observations enable row level security;

grant select, insert, update, delete on public.training_observations to authenticated;

drop policy if exists "observaciones admin" on public.training_observations;
create policy "observaciones admin" on public.training_observations
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists "observaciones propias leer" on public.training_observations;
create policy "observaciones propias leer" on public.training_observations
  for select using (auth.uid() = student_id);

drop policy if exists "observaciones propias escribir" on public.training_observations;
create policy "observaciones propias escribir" on public.training_observations
  for all
  using (
    auth.uid() = student_id
    and exists (select 1 from public.training_cycles c where c.id = cycle_id and c.status = 'activo')
  )
  with check (
    auth.uid() = student_id
    and exists (select 1 from public.training_cycles c where c.id = cycle_id and c.status = 'activo')
  );

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'training_observations'
  ) then
    alter publication supabase_realtime add table public.training_observations;
  end if;
end
$$;
