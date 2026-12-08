-- PayPal payouts are no longer supported. Existing payout records are preserved.
alter table public.payout_requests
  drop constraint if exists payout_requests_method_check;

alter table public.payout_requests
  add constraint payout_requests_method_check
  check (payout_method is null or payout_method = 'mpesa');
