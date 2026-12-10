-- Retos configurables desde el panel.
--
-- Hasta acá un reto era título + descripción + una fecha, y los recordatorios
-- eran fijos ("una semana antes" y "el mismo día"). Ahora Abigail define todo
-- desde el formulario: los días y horarios del encuentro, la plataforma, cuánto
-- dura, el cupo, el link del grupo y las fechas de los tres avisos.
--
-- Los avisos se guardan como fechas y horas exactas (`aviso1_at`, `aviso2_at`,
-- `aviso3_at`). El cron ya no calcula "faltan siete días": manda cada aviso
-- cuando su hora pasó. Así se puede mover el reto sin tocar código.
--
-- Ejecutar UNA vez. Es idempotente.

-- ---------------------------------------------------------------------------
-- 1. Campos nuevos del reto
-- ---------------------------------------------------------------------------
alter table public.retos
  add column if not exists subtitle     text not null default '',
  add column if not exists image_url    text not null default '',
  add column if not exists platform     text not null default '',
  add column if not exists duration_min integer,
  add column if not exists capacity     integer,
  add column if not exists replay       text not null default '',
  add column if not exists whatsapp_url text not null default '',
  add column if not exists thanks_title text not null default '',
  add column if not exists thanks_text  text not null default '',
  add column if not exists sessions     jsonb not null default '[]'::jsonb,
  add column if not exists aviso1_at    timestamptz,
  add column if not exists aviso2_at    timestamptz,
  add column if not exists aviso3_at    timestamptz;

alter table public.retos drop constraint if exists retos_duracion_check;
alter table public.retos
  add constraint retos_duracion_check
  check (duration_min is null or (duration_min >= 5 and duration_min <= 600));

alter table public.retos drop constraint if exists retos_capacity_check;
alter table public.retos
  add constraint retos_capacity_check
  check (capacity is null or capacity > 0);

alter table public.retos drop constraint if exists retos_sessions_check;
alter table public.retos
  add constraint retos_sessions_check
  check (jsonb_typeof(sessions) = 'array');

-- ---------------------------------------------------------------------------
-- 2. Bitácora: los tipos de mail pasan a ser genéricos
--    (bienvenida + aviso1..3, en vez de "una semana" y "el día")
-- ---------------------------------------------------------------------------
alter table public.reto_emails drop constraint if exists reto_emails_tipo_check;

update public.reto_emails set tipo = 'aviso1' where tipo = 'recordatorio7';
update public.reto_emails set tipo = 'aviso3' where tipo = 'recordatorio_dia';

alter table public.reto_emails
  add constraint reto_emails_tipo_check
  check (tipo in ('bienvenida', 'aviso1', 'aviso2', 'aviso3'));

-- ---------------------------------------------------------------------------
-- 3. Anotaciones: tres candados de envío, uno por aviso
-- ---------------------------------------------------------------------------
alter table public.reto_registros
  add column if not exists aviso1_at timestamptz,
  add column if not exists aviso2_at timestamptz,
  add column if not exists aviso3_at timestamptz;

-- Se conserva lo ya enviado antes de borrar las columnas viejas.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reto_registros'
      and column_name = 'recordatorio7_at'
  ) then
    update public.reto_registros
       set aviso1_at = recordatorio7_at
     where aviso1_at is null;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'reto_registros'
      and column_name = 'recordatorio_dia_at'
  ) then
    update public.reto_registros
       set aviso3_at = recordatorio_dia_at
     where aviso3_at is null;
  end if;
end
$$;

alter table public.reto_registros
  drop column if exists recordatorio7_at,
  drop column if exists recordatorio_dia_at;

-- PostgREST cachea el esquema: avisale que hay columnas nuevas.
notify pgrst, 'reload schema';
