create or replace function private.enforce_order_tracking_transition()
returns trigger
language plpgsql
security invoker
set search_path to ''
as $function$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.payment_status <> 'paid' then
    raise exception 'Only paid orders can move through delivery tracking';
  end if;

  -- Only the restricted payment-finalization RPC sets this transaction-local marker.
  if current_setting('imsiya.trusted_payment_update', true) = 'true'
     and old.status = 'pending'
     and new.status = 'processing'
     and new.payment_method = 'cyzora' then
    return new;
  end if;

  if public.is_imsiya_admin() then
    return new;
  end if;

  if private.seller_owns_order(old.id)
     and (
       (old.status = 'pending' and new.status = 'processing')
       or (old.status = 'processing' and new.status = 'shipped')
     ) then
    return new;
  end if;

  if old.customer_id = (select auth.uid())
     and old.status = 'shipped'
     and new.status = 'delivered' then
    return new;
  end if;

  raise exception 'Invalid order tracking transition for this account';
end;
$function$;

create or replace function public.finalize_cyzora_paid_order(
  p_order_id uuid,
  p_charge_id text,
  p_reference text,
  p_receipt text,
  p_amount_kes numeric
)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  o public.orders%rowtype;
  i record;
  s record;
  inserted_id uuid;
begin
  if coalesce(trim(p_charge_id),'') = '' or coalesce(trim(p_reference),'') = '' then
    raise exception 'Cyzora payment references are required';
  end if;

  select * into o from public.orders where id=p_order_id for update;
  if not found then raise exception 'Order not found'; end if;

  if o.cyzora_reference is distinct from p_reference then
    raise exception 'Cyzora reference mismatch';
  end if;
  if round(o.total_amount::numeric,2) <> round(p_amount_kes,2) then
    raise exception 'Cyzora amount does not match order';
  end if;

  if o.payment_status='paid' then
    if o.payment_method='cyzora' and o.cyzora_charge_id=p_charge_id then return true; end if;
    raise exception 'Order already paid with a different payment reference';
  end if;

  for i in select product_id,quantity from public.order_items where order_id=p_order_id
  loop
    update public.products set stock=stock-i.quantity
    where id=i.product_id and stock>=i.quantity;
    if not found then raise exception 'Insufficient stock for product %',i.product_id; end if;
  end loop;

  for s in
    select seller_id,sum(unit_price*quantity) as amount
    from public.order_items where order_id=p_order_id group by seller_id
  loop
    insert into public.wallet_transactions(seller_id,amount,transaction_type,description,order_id)
    values(s.seller_id,s.amount,'sale','Lacagta iibka ee dalabka '||p_order_id::text,p_order_id)
    on conflict (order_id,seller_id,transaction_type)
      where order_id is not null and transaction_type='sale'
    do nothing returning id into inserted_id;

    if inserted_id is not null then
      insert into public.seller_wallets(seller_id,balance,updated_at)
      values(s.seller_id,s.amount,now())
      on conflict(seller_id) do update
      set balance=public.seller_wallets.balance+excluded.balance,updated_at=now();
    end if;
    inserted_id := null;
  end loop;

  perform set_config('imsiya.trusted_payment_update','true',true);
  update public.orders
  set payment_status='paid',payment_method='cyzora',status='processing',
      cyzora_charge_id=p_charge_id,cyzora_mpesa_receipt=nullif(p_receipt,'')
  where id=p_order_id;
  perform set_config('imsiya.trusted_payment_update','false',true);

  return true;
end;
$function$;
