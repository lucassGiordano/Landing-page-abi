-- Programación del envío diario de recordatorios de retos.
--
-- NO es una migración: contiene el secreto del cron, y los secretos no se
-- versionan. Se corre UNA vez a mano en el SQL Editor, después de:
--   1. Haber creado `RETOS_CRON_SECRET` con `supabase secrets set`.
--   2. Haber habilitado pg_cron y pg_net (Database → Extensions).
--
-- Reemplazá PEGAR_RETOS_CRON_SECRET por el mismo valor que cargaste en el
-- secreto de la función. Después, para comprobar que quedó:

--   select jobname, schedule, active from cron.job;
--   select status, return_message, start_time
--     from cron.job_run_details order by start_time desc limit 5;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Si ya existía un trabajo con este nombre, se reemplaza.
select cron.unschedule('retos-mails')
where exists (select 1 from cron.job where jobname = 'retos-mails');

select cron.schedule(
  'retos-mails',
  '0 13 * * *',   -- 13:00 UTC = 10:00 de Argentina (sin horario de verano)
  $$
  select net.http_post(
    url := 'https://bvauhsmzzryqzglvdecq.supabase.co/functions/v1/retos-cron',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', 'PEGAR_RETOS_CRON_SECRET'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
