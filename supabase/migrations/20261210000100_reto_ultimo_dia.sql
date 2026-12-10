-- El reto ahora tiene varios días: la anotación se cierra el último, no el primero.
--
-- Antes la política comparaba contra `retos.fecha` (el primer día). Con un reto
-- de tres días, el segundo y el tercer día ya no dejaba anotarse. Ahora compara
-- contra el último día cargado en `sessions`, con `fecha` como respaldo para los
-- retos viejos sin sesiones.
--
-- Ejecutar UNA vez. Es idempotente.

drop policy if exists registros_insert_propio on public.reto_registros;

create policy registros_insert_propio on public.reto_registros
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.retos r
      where r.id = reto_id
        and r.status = 'published'
        and greatest(
          r.fecha,
          coalesce(
            (
              select max((s ->> 'fecha')::date)
              from jsonb_array_elements(r.sessions) s
              where (s ->> 'fecha') ~ '^\d{4}-\d{2}-\d{2}$'
            ),
            r.fecha
          )
        ) >= (now() at time zone 'America/Argentina/Buenos_Aires')::date
    )
  );

notify pgrst, 'reload schema';
