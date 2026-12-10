-- Programación del envío de avisos de retos.
--
-- Corre cada hora: cada reto tiene sus tres avisos con fecha y hora exactas, y
-- el cron manda los que ya vencieron. Así Abigail puede poner un aviso a las
-- 12:00 y sale a las 12:05, sin tocar código.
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
  '5 * * * *',   -- cada hora, en el minuto 5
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
