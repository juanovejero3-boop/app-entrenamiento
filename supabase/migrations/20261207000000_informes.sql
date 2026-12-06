-- ============================================================
-- Informes de seguimiento de un ciclo: el coach elige un rango de semanas, escribe su conclusión y lo genera.
-- Mientras es borrador se edita; al generarlo se guarda la foto de los números (snapshot) y queda congelado:
-- ya no se modifica (se puede borrar). El de cierre del ciclo es el mismo informe con todas las semanas.
-- Solo los ven y los escriben los coaches (admin): el alumno nunca. Quién lo creó y las fechas las pone la base.
-- Idempotente.
-- ============================================================

create table if not exists public.training_reports (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null,
  student_id uuid not null,
  semana_desde int not null check (semana_desde >= 1),
  semana_hasta int not null,
  conclusion text not null default '' check (char_length(conclusion) <= 8000),
  estado text not null default 'borrador' check (estado in ('borrador', 'generado')),
  snapshot jsonb,
  author_id uuid,
  author_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  generated_at timestamptz,
  check (semana_hasta >= semana_desde),
  check (estado = 'borrador' or (snapshot is not null and jsonb_typeof(snapshot) = 'object')),
  foreign key (cycle_id, student_id) references public.training_cycles(id, student_id) on delete cascade
);

create index if not exists idx_training_reports_cycle on public.training_reports(cycle_id, created_at);

-- Al crear: autor y fecha los decide la base (el coach conectado; su nombre o, si no cargó, su mail)
create or replace function public.training_report_alta()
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
  new.updated_at := now();
  new.generated_at := case when new.estado = 'generado' then now() else null end;
  return new;
end;
$$;

-- Al modificar: un informe generado queda congelado; el autor, el ciclo y la fecha de alta no cambian
create or replace function public.training_report_cambio()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.estado = 'generado' then
    raise exception 'El informe ya está generado: no se modifica (se puede borrar y armar otro)';
  end if;
  new.id := old.id;
  new.cycle_id := old.cycle_id;
  new.student_id := old.student_id;
  new.author_id := old.author_id;
  new.author_name := old.author_name;
  new.created_at := old.created_at;
  new.updated_at := now();
  new.generated_at := case when new.estado = 'generado' then now() else null end;
  return new;
end;
$$;

drop trigger if exists trg_training_report_alta on public.training_reports;
create trigger trg_training_report_alta
  before insert on public.training_reports
  for each row execute function public.training_report_alta();

drop trigger if exists trg_training_report_cambio on public.training_reports;
create trigger trg_training_report_cambio
  before update on public.training_reports
  for each row execute function public.training_report_cambio();

alter table public.training_reports enable row level security;

revoke all on public.training_reports from anon, authenticated;
grant select, insert, update, delete on public.training_reports to authenticated;

drop policy if exists "informes coach" on public.training_reports;
create policy "informes coach" on public.training_reports
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
