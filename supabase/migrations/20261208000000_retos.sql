-- Retos: lista de encuentros que el admin publica y a los que el alumno se anota.
--
-- Un reto tiene título, descripción y una fecha. Cuando alguien se anota (con
-- sesión), recibe tres correos: bienvenida al anotarse, recordatorio una semana
-- antes y recordatorio el mismo día. Las columnas *_at de `reto_registros`
-- marcan qué correo ya salió, para no mandarlo dos veces.
--
-- Ejecutar UNA vez en el SQL Editor del proyecto. Es idempotente.

-- ---------------------------------------------------------------------------
-- 0. Helper: ¿el usuario logueado es admin?
--    Se lee de `profiles` (nunca de la metadata del token, que el usuario edita).
--    SECURITY DEFINER para que la política pueda consultar `profiles` sin
--    recursión sobre la propia RLS de `profiles`.
-- ---------------------------------------------------------------------------
create or replace function public.es_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

revoke all on function public.es_admin() from public;
grant execute on function public.es_admin() to authenticated, anon;

-- ---------------------------------------------------------------------------
-- 1. Retos
-- ---------------------------------------------------------------------------
create table if not exists public.retos (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  title       text not null,
  description text not null default '',
  fecha       date not null,
  status      text not null default 'draft',
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint retos_status_check check (status in ('draft', 'published', 'archived'))
);

create index if not exists retos_fecha_idx on public.retos (fecha);
create index if not exists retos_status_idx on public.retos (status);

alter table public.retos enable row level security;

-- Todos leen los publicados; el admin ve también los borradores.
drop policy if exists retos_lectura_publica on public.retos;
create policy retos_lectura_publica on public.retos
  for select to anon, authenticated
  using (status = 'published');

drop policy if exists retos_admin_todo on public.retos;
create policy retos_admin_todo on public.retos
  for all to authenticated
  using (public.es_admin())
  with check (public.es_admin());

-- updated_at automático (para saber cuándo se editó por última vez)
create or replace function public.retos_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists retos_touch on public.retos;
create trigger retos_touch
  before update on public.retos
  for each row execute function public.retos_touch_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Inscripciones a los retos
-- ---------------------------------------------------------------------------
create table if not exists public.reto_registros (
  id                uuid primary key default gen_random_uuid(),
  reto_id           uuid not null references public.retos (id) on delete cascade,
  user_id           uuid not null references auth.users (id) on delete cascade,
  created_at        timestamptz not null default now(),
  bienvenida_at     timestamptz,
  recordatorio7_at  timestamptz,
  recordatorio_dia_at timestamptz,
  unique (reto_id, user_id)
);

create index if not exists reto_registros_reto_idx on public.reto_registros (reto_id);
create index if not exists reto_registros_user_idx on public.reto_registros (user_id);

alter table public.reto_registros enable row level security;

-- Cada uno ve solo sus anotaciones; el admin ve todas.
drop policy if exists registros_select_propio on public.reto_registros;
create policy registros_select_propio on public.reto_registros
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists registros_select_admin on public.reto_registros;
create policy registros_select_admin on public.reto_registros
  for select to authenticated
  using (public.es_admin());

-- Solo se puede anotar uno mismo, a un reto publicado y que no haya pasado.
drop policy if exists registros_insert_propio on public.reto_registros;
create policy registros_insert_propio on public.reto_registros
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.retos r
      where r.id = reto_id
        and r.status = 'published'
        and r.fecha >= (now() at time zone 'America/Argentina/Buenos_Aires')::date
    )
  );

-- Darse de baja: solo la propia anotación (o el admin, para limpiar).
drop policy if exists registros_delete_propio on public.reto_registros;
create policy registros_delete_propio on public.reto_registros
  for delete to authenticated
  using (user_id = auth.uid());

drop policy if exists registros_delete_admin on public.reto_registros;
create policy registros_delete_admin on public.reto_registros
  for delete to authenticated
  using (public.es_admin());

-- Nadie actualiza `reto_registros` desde el navegador: los *_at los escribe
-- solo la Edge Function con service_role.

-- ---------------------------------------------------------------------------
-- 3. Bitácora de correos enviados (diagnóstico y auditoría)
--    Solo el admin la puede leer. No tiene datos sensibles: a quién, qué mail
--    y cuándo.
-- ---------------------------------------------------------------------------
create table if not exists public.reto_emails (
  id          uuid primary key default gen_random_uuid(),
  reto_id     uuid not null references public.retos (id) on delete cascade,
  user_id     uuid references auth.users (id) on delete set null,
  tipo        text not null,
  email       text,
  provider_id text,
  error       text,
  created_at  timestamptz not null default now(),
  constraint reto_emails_tipo_check check (tipo in ('bienvenida', 'recordatorio7', 'recordatorio_dia'))
);

create index if not exists reto_emails_reto_idx on public.reto_emails (reto_id, tipo);

alter table public.reto_emails enable row level security;

drop policy if exists emails_select_admin on public.reto_emails;
create policy emails_select_admin on public.reto_emails
  for select to authenticated
  using (public.es_admin());

-- ---------------------------------------------------------------------------
-- 4. Permisos de tabla (sin GRANT, la RLS ni se evalúa)
-- ---------------------------------------------------------------------------
grant select on public.retos to anon, authenticated;
grant insert, update, delete on public.retos to authenticated;

grant select, insert, delete on public.reto_registros to authenticated;
revoke all on public.reto_registros from anon;

grant select on public.reto_emails to authenticated;
revoke all on public.reto_emails from anon;

-- PostgREST cachea el esquema: avisale que hay tablas nuevas.
notify pgrst, 'reload schema';
