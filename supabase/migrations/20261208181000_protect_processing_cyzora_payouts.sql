create or replace function private.admin_process_payout_secure(p_request_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_request public.payout_requests%rowtype;
begin
  if auth.uid() is null or not public.is_imsiya_admin() then
    raise exception 'Kaliya maamulka IMSIYA ayaa maamuli kara codsiyada lacag-bixinta.';
  end if;
  if p_action <> 'rejected' then
    raise exception 'M-Pesa lacag-bixinta waxaa xaqiijiya Cyzora; maamulka ma calaamadin karo Paid gacanta.';
  end if;
  select * into v_request from public.payout_requests where id = p_request_id for update;
  if not found then raise exception 'Codsiga lama helin.'; end if;
  if v_request.status <> 'pending' then
    raise exception 'Codsiga la diray ama la farsamaynayo lama diidi karo.';
  end if;
  update public.payout_requests
    set status = 'rejected', processed_at = now(),
        admin_note = 'Rejected by IMSIYA admin before Cyzora payout submission.'
    where id = p_request_id;
end;
$$;
revoke all on function private.admin_process_payout_secure(uuid,text) from public, anon;
grant execute on function private.admin_process_payout_secure(uuid,text) to authenticated, service_role;