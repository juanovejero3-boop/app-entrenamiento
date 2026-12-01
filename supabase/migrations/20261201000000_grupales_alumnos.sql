-- Llamadas grupales: los alumnos (con cuenta) las pueden ver. En producción faltaba esta regla y solo las veía el
-- coach. Solo lectura: publicarlas y cancelarlas sigue siendo del coach ("grupales admin"). Idempotente.

grant select on public.group_calls to authenticated;

drop policy if exists "grupales alumno" on public.group_calls;
create policy "grupales alumno" on public.group_calls
  for select to authenticated using (true);
