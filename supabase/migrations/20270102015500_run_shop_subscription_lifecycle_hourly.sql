select cron.alter_job(
  job_id := (select jobid from cron.job where jobname = 'imsiya-shop-subscription-lifecycle'),
  schedule := '0 * * * *'
);
