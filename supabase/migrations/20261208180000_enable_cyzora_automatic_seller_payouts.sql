alter table public.payout_requests
  add column if not exists cyzora_payout_id text,
  add column if not exists cyzora_idempotency_key text,
  add column if not exists payout_fee numeric,
  add column if not exists payout_wallet text;

create unique index if not exists payout_requests_cyzora_payout_id_uidx
  on public.payout_requests(cyzora_payout_id) where cyzora_payout_id is not null;
create unique index if not exists payout_requests_cyzora_idempotency_key_uidx
  on public.payout_requests(cyzora_idempotency_key) where cyzora_idempotency_key is not null;

create or replace function public.finalize_cyzora_payout(
  p_payout_id text, p_event_status text, p_amount_cents bigint,
  p_fee_cents bigint default null, p_transaction_id text default null
) returns void
language plpgsql security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_request public.payout_requests%rowtype;
  v_balance numeric;
begin
  if auth.role() <> 'service_role' then raise exception 'Service role required.'; end if;
  if p_event_status not in ('paid','failed') then raise exception 'Unsupported payout event status.'; end if;
  select * into v_request from public.payout_requests where cyzora_payout_id = p_payout_id for update;
  if not found then raise exception 'Cyzora payout request not linked yet; retry webhook.'; end if;
  if p_amount_cents is null or p_amount_cents <> v_request.amount * 100 then
    raise exception 'Cyzora payout amount does not match IMSIYA request.';
  end if;
  if v_request.status in ('paid','rejected','cancelled') then return; end if;

  if p_event_status = 'paid' then
    select balance into v_balance from public.seller_wallets where seller_id = v_request.seller_id for update;
    if coalesce(v_balance, 0) < v_request.amount then
      raise exception 'Seller wallet balance is unexpectedly insufficient.';
    end if;
    update public.seller_wallets set balance = balance - v_request.amount, updated_at = now()
      where seller_id = v_request.seller_id;
    insert into public.wallet_transactions (seller_id, amount, transaction_type, description)
      values (v_request.seller_id, -v_request.amount, 'payout',
        'Cyzora M-Pesa payout ' || left(p_payout_id, 12));
    update public.payout_requests set status = 'paid',
      payout_fee = case when p_fee_cents is null then payout_fee else p_fee_cents::numeric / 100 end,
      processed_at = now(),
      admin_note = case when p_transaction_id is null then 'Cyzora confirmed payout.'
        else 'Cyzora receipt: ' || p_transaction_id end
      where id = v_request.id;
  else
    update public.payout_requests set status = 'rejected',
      payout_fee = case when p_fee_cents is null then payout_fee else p_fee_cents::numeric / 100 end,
      processed_at = now(),
      admin_note = 'Cyzora reported that the M-Pesa payout failed; reserved amount released.'
      where id = v_request.id;
  end if;
end;
$$;
revoke all on function public.finalize_cyzora_payout(text,text,bigint,bigint,text) from public, anon, authenticated;
grant execute on function public.finalize_cyzora_payout(text,text,bigint,bigint,text) to service_role;

create or replace function private.admin_process_payout_secure(p_request_id uuid, p_action text)
returns void language plpgsql security definer set search_path = pg_catalog, pg_temp
as $$
declare v_request public.payout_requests%rowtype;
begin
  if auth.uid() is null or not public.is_imsiya_admin() then
    raise exception 'Kaliya maamulka IMSIYA ayaa maamuli kara codsiyada lacag-bixinta.';
  end if;
  if p_action not in ('rejected') then
    raise exception 'M-Pesa lacag-bixinta waxaa xaqiijiya Cyzora; maamulka ma calaamadin karo Paid gacanta.';
  end if;
  select * into v_request from public.payout_requests where id = p_request_id for update;
  if not found then raise exception 'Codsiga lama helin.'; end if;
  if v_request.status not in ('pending','processing') then raise exception 'Codsigan hore ayaa loo dhammeeyey.'; end if;
  update public.payout_requests set status = 'rejected', processed_at = now(),
    admin_note = 'Rejected by IMSIYA admin; reserved amount released.' where id = p_request_id;
end;
$$;
revoke all on function private.admin_process_payout_secure(uuid,text) from public, anon;
grant execute on function private.admin_process_payout_secure(uuid,text) to authenticated, service_role;
