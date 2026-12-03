-- Let a cookbook's owner read it directly.
-- Without this, `insert ... returning` (supabase-js `.insert().select()`) fails:
-- the owner's membership row is added by an AFTER trigger, so the read check
-- (cookbook_role) can't see it yet when the new row is returned.

drop policy "cookbooks: members or public" on recipes.cookbooks;

create policy "cookbooks: owner, members or public" on recipes.cookbooks
  for select to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or is_public
    or recipes.cookbook_role(id) is not null
  );
