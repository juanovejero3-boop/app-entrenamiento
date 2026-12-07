-- ============================================================
-- Llamadas: pausa del día (por ejemplo, el almuerzo del coach)
--
-- Al generar los horarios de un día, el coach puede elegir desde qué hora y
-- cuántos minutos para. La app no ofrece llamadas que se pisen con la pausa y
-- la siguiente arranca cuando termina. Sin pausa: pausa_desde vacía y 0 minutos.
--
-- Solo agrega columnas a call_openings. Idempotente.
-- ============================================================

alter table public.call_openings
  add column if not exists pausa_desde time,
  add column if not exists pausa_min integer not null default 0;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'call_openings_pausa_min') then
    alter table public.call_openings
      add constraint call_openings_pausa_min check (pausa_min between 0 and 240);
  end if;
end $$;
