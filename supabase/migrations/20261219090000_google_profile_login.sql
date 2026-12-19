-- The server calls this only for a verified Google sign-in. A legacy Gmail
-- profile can have a Firebase UID from before the current sign-in setup.
-- Reuse that account atomically instead of inserting a duplicate email.
begin;
create or replace function public.google_profile_login(p_uid text, p_email text, p_input jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  email_key text := lower(trim(p_email));
  profile public.users;
  result jsonb;
begin
  if p_input->>'verified' is distinct from 'true'
     or p_input->>'provider' is distinct from 'google.com'
     or email_key is null or email_key !~ '^[^@[:space:]]+@gmail[.]com$'
     or nullif(p_uid,'') is null or p_uid like 'admin:%' then
    raise exception 'Invalid Google identity' using errcode='42501';
  end if;

  -- Use the same lock as user_access for invites, role edits and concurrent logins.
  perform pg_advisory_xact_lock(hashtextextended('genlab.user_access',0));
  select * into profile from public.users where lower(trim(data->>'email'))=email_key;
  if profile.id is not null and profile.id <> p_uid and profile.id <> 'admin:' || email_key then
    if profile.data->>'provider' is distinct from 'google.com'
       or profile.data->>'firebaseUidConfirmed' = 'true'
       or exists (select 1 from public.users where id=p_uid) then
      raise exception 'This Google sign-in is already linked to another profile. Contact your administrator.'
        using errcode='P0001';
    end if;
    update public.users set id=p_uid where id=profile.id;
    -- Personal task subscriptions use the Firebase UID as the owner key.
    update public.tasks set owner_uid=p_uid where owner_uid=profile.id;
  end if;

  -- Recheck the current role, portal, active status and work email. Exceptions
  -- roll back the entire change. The browser supplies no role or permissions.
  result := public.user_access(p_uid, email_key, 'login', p_input);
  update public.users set data=data || '{"firebaseUidConfirmed":true}'::jsonb
    where id=p_uid and data->>'firebaseUidConfirmed' is distinct from 'true';
  return result;
end $$;
revoke all on function public.google_profile_login from public, anon, authenticated;
grant execute on function public.google_profile_login to service_role;
notify pgrst, 'reload schema';
commit;
