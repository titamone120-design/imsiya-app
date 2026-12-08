create or replace function private.request_seller_payout_secure(
  p_amount numeric,
  p_method text,
  p_account text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $function$
declare
  v_seller_id uuid := auth.uid();
  v_balance numeric;
  v_reserved numeric;
  v_request_id uuid;
  v_phone text := regexp_replace(coalesce(p_account, ''), '[^0-9]', '', 'g');
begin
  if v_seller_id is null then
    raise exception 'Waa inaad gashaa akoonkaaga.';
  end if;
  if p_amount is null or p_amount < 30 or p_amount <> trunc(p_amount) then
    raise exception 'Lacagta ugu yar waa KES 30, waana inay noqotaa tiro dhan.';
  end if;
  if p_method is distinct from 'mpesa' then
    raise exception 'Habka lacag-bixinta hadda waa M-Pesa oo keliya.';
  end if;
  if left(v_phone, 1) = '0' then
    v_phone := '254' || substr(v_phone, 2);
  end if;
  if v_phone !~ '^254(7|1)[0-9]{8}$' then
    raise exception 'Geli lambar M-Pesa Kenya oo sax ah.';
  end if;
  perform 1 from public.seller_profiles sp
  where sp.id = v_seller_id and sp.approved = true
  for update;
  if not found then
    raise exception 'Kaliya iibiyaha la ansixiyey ayaa codsan kara lacag-bixin.';
  end if;
  select coalesce(sw.balance, 0) into v_balance
  from public.seller_wallets sw
  where sw.seller_id = v_seller_id
  for update;
  v_balance := coalesce(v_balance, 0);
  select coalesce(sum(pr.amount), 0) into v_reserved
  from public.payout_requests pr
  where pr.seller_id = v_seller_id and pr.status in ('pending', 'processing');
  if p_amount > v_balance - v_reserved then
    raise exception 'Lacagta la codsaday way ka badan tahay hadhaaga la heli karo.';
  end if;
  insert into public.payout_requests (seller_id, amount, status, payout_method, payout_account)
  values (v_seller_id, p_amount, 'pending', 'mpesa', v_phone)
  returning id into v_request_id;
  return v_request_id;
end;
$function$;