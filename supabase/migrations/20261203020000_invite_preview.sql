-- What an invite link is for, so the join page can say
-- "Grandma invited you to Family as a contributor" before you accept.
-- Anyone holding the code may see this; the code itself is the secret.

create function recipes.invite_preview(p_code text)
returns table (cookbook_id uuid, cookbook_name text, role text, invited_by text, status text)
language sql stable security definer set search_path = '' as $$
  select
    c.id,
    c.name,
    i.role,
    coalesce(nullif(p.display_name, ''), 'Someone'),
    case
      when i.expires_at is not null and i.expires_at < now() then 'expired'
      when i.max_uses is not null and i.uses >= i.max_uses then 'used_up'
      else 'ok'
    end
  from recipes.invites i
  join recipes.cookbooks c on c.id = i.cookbook_id
  left join recipes.profiles p on p.user_id = i.created_by
  where i.code = p_code;
$$;

revoke execute on function recipes.invite_preview(text) from public;
grant execute on function recipes.invite_preview(text) to anon, authenticated;
