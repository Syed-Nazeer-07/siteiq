-- Runs SiteIQ's scheduled checks every 15 minutes from Supabase. Run once in the SQL Editor.
--
-- First set CRON_SECRET on the app (32 or more random characters), then keep the same value and
-- the app's address in Supabase Vault, without a trailing slash:
--   select vault.create_secret('https://your-app.example', 'siteiq_app_url');
--   select vault.create_secret('<the CRON_SECRET value>', 'siteiq_cron_secret');
--
-- To see whether calls are accepted:  select status_code from net._http_response order by id desc limit 5;
-- To stop:                            select cron.unschedule('siteiq-monitor-tick');

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Scheduling the same name again replaces the job.
select cron.schedule(
  'siteiq-monitor-tick',
  '*/15 * * * *',
  $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'siteiq_app_url') || '/api/cron/tick',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'siteiq_cron_secret')
    ),
    timeout_milliseconds := 300000
  );
  $$
);
