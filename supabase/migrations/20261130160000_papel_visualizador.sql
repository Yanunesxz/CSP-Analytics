-- Migração 17 · Papel Visualizador (decisão 0045)
--
-- O que faz: põe "viewer" na lista fechada de papéis (mkt.role) e dá a ele só ver: os números (view_numbers), o
--   Tráfego com IA sem operar (view_traffic), a saúde dos conectores (view_connectors) e as próprias preferências
--   (edit_settings). Não vê a lista de leads, não propõe, não aprova, não para, não mexe em conector nem em usuário.
--   Cria setup.create_invitation, para convidar qualquer papel pelo SQL do dono (ou pelo job do CI), em nome do dono
--   ativo mais antigo, como setup.create_owner_invitation (migração 13).
-- Risco: baixo. A RLS e as funções conferem a ação em mkt.role_permissions (authz.can), não o nome do papel: o papel
--   novo só alcança o que as linhas abaixo dão.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function setup.create_invitation(text, text, mkt.role);
--   delete from mkt.role_permissions where role = 'viewer';
--   alter domain mkt.role drop constraint role_check;
--   alter domain mkt.role add constraint role_check check (value in ('owner', 'traffic_manager'));
-- Conferir (o que cada papel pode):
--   select role, string_agg(action, ', ' order by action) from mkt.role_permissions group by role order by role;

alter domain mkt.role drop constraint role_check;
-- not valid: rodada de novo depois de um papel mais novo (finance, migração 20261208120000), a lista daqui não o
-- conhece; a migração mais nova troca o check em seguida.
alter domain mkt.role add constraint role_check check (value in ('owner', 'traffic_manager', 'viewer')) not valid;

insert into mkt.role_permissions (role, action)
select 'viewer', unnest(array['view_numbers', 'view_traffic', 'view_connectors', 'edit_settings'])
on conflict (role, action) do nothing;

create or replace function setup.create_invitation(p_email text, p_display_name text, p_role mkt.role)
returns uuid
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_email text := lower(btrim(p_email));
  v_name text := btrim(p_display_name);
  v_owner uuid;
  v_open mkt.invitations;
  v mkt.invitations;
begin
  perform pg_advisory_xact_lock(hashtext('mkt.manage_users'));
  select p.id into v_owner
    from mkt.profiles p
    join mkt.role_permissions rp on rp.role = p.role and rp.action = 'manage_users'
   where p.role = 'owner' and p.is_active
   order by p.created_at, p.id
   limit 1;
  if v_owner is null then
    raise sqlstate 'PT422' using message = 'USR-422', detail = 'no_owner';
  end if;
  if p_role is null then
    raise sqlstate 'PT422' using message = 'USR-422', detail = 'role';
  end if;
  if v_email is null or length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise sqlstate 'PT422' using message = 'USR-422', detail = 'email';
  end if;
  if v_name is null or length(v_name) not between 2 and 80 then
    raise sqlstate 'PT422' using message = 'USR-422', detail = 'display_name';
  end if;
  if exists (select 1 from auth.users u join mkt.profiles p on p.id = u.id where lower(btrim(u.email)) = v_email) then
    raise sqlstate 'PT422' using message = 'USR-422', detail = 'has_profile';
  end if;

  select i.* into v_open
    from mkt.invitations i
   where i.email_normalized = v_email and i.accepted_at is null and i.revoked_at is null
     for update;
  if found then
    if v_open.expires_at > now() then
      if v_open.role = p_role and v_open.invited_by is not null then
        return v_open.id;
      end if;
      raise sqlstate 'PT422' using message = 'USR-422', detail = 'open_invitation';
    end if;
    update mkt.invitations i set revoked_at = now() where i.id = v_open.id;
    insert into mkt.audit_log (actor_kind, event, target_table, target_id, changes)
    values ('system', 'invite_revoked', 'invitations', v_open.id, jsonb_build_object('invitation_id', v_open.id));
  end if;

  insert into mkt.invitations (email_normalized, display_name, role, invited_by, expires_at)
  values (v_email, v_name, p_role, v_owner, now() + interval '7 days')
  returning * into v;
  insert into mkt.audit_log (actor_kind, event, target_table, target_id, changes)
  values ('system', 'invite_sent', 'invitations', v.id, jsonb_build_object('invitation_id', v.id, 'role', v.role));
  return v.id;
end $$;

revoke all on function setup.create_invitation(text, text, mkt.role) from public, anon, authenticated;
grant execute on function setup.create_invitation(text, text, mkt.role) to mkt_setup;
