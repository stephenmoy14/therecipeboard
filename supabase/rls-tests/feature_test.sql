-- Tests for recipe history, meal plan and account deletion. Rolls back. See README.
begin;
\set ON_ERROR_STOP 1
create or replace function public.assert_ok(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', label; end if; raise notice 'ok: %', label; end $$;
create or replace function public.must_fail(stmt text, label text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then raise notice 'ok (blocked): % -> %', label, sqlerrm; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
grant execute on function public.assert_ok(boolean,text), public.must_fail(text,text) to anon, authenticated;
insert into auth.users values
 ('a1aaaaaa-0000-0000-0000-000000000000'),('b1bbbbbb-0000-0000-0000-000000000000'),('c1cccccc-0000-0000-0000-000000000000');

set role authenticated;
-- ===== A: recipes, a solo cookbook, and a family cookbook shared with B =====
set request.jwt.claim.sub = 'a1aaaaaa-0000-0000-0000-000000000000';
insert into recipes.profiles (user_id, display_name, is_public) values (auth.uid(), 'Alice', true);
insert into recipes.recipes (id, owner_id, title, ingredients) values
  ('a0000001-0000-0000-0000-000000000000', auth.uid(), 'Shared stew', '[{"text":"1 onion"}]'),
  ('a0000002-0000-0000-0000-000000000000', auth.uid(), 'Solo salad', '[]');
insert into recipes.cookbooks (id, owner_id, name) values
  ('ab000001-0000-0000-0000-000000000000', auth.uid(), 'Family'),
  ('ab000002-0000-0000-0000-000000000000', auth.uid(), 'Just me');
insert into recipes.cookbook_recipes (cookbook_id, recipe_id) values
  ('ab000001-0000-0000-0000-000000000000', 'a0000001-0000-0000-0000-000000000000'),
  ('ab000002-0000-0000-0000-000000000000', 'a0000002-0000-0000-0000-000000000000');
insert into recipes.invites (cookbook_id, code, role) values ('ab000001-0000-0000-0000-000000000000', 'FAM2', 'viewer');

-- history
update recipes.recipes set title = 'Shared stew v2' where id = 'a0000001-0000-0000-0000-000000000000';
update recipes.recipes set visibility = 'private' where id = 'a0000001-0000-0000-0000-000000000000';
select assert_ok((select count(*) = 1 and min(title) = 'Shared stew' from recipes.recipe_versions where recipe_id = 'a0000001-0000-0000-0000-000000000000'),
  'edit saves the previous version; visibility-only change does not');

-- meal plan
insert into recipes.meal_plan (day, recipe_id) values ('2026-12-10', 'a0000001-0000-0000-0000-000000000000');
select assert_ok((select count(*) = 1 from recipes.meal_plan), 'plan a meal');

-- ===== B joins, can't see A's history or plan =====
set request.jwt.claim.sub = 'b1bbbbbb-0000-0000-0000-000000000000';
insert into recipes.profiles (user_id, display_name) values (auth.uid(), 'Bob');
select recipes.redeem_invite('FAM2');
select assert_ok(exists (select 1 from recipes.recipes where id = 'a0000001-0000-0000-0000-000000000000'), 'B sees shared stew');
select assert_ok(not exists (select 1 from recipes.recipe_versions), 'only the owner sees history');
select assert_ok(not exists (select 1 from recipes.meal_plan), 'meal plans are private');
select must_fail($$insert into recipes.meal_plan (day, recipe_id) values ('2026-12-10', 'a0000002-0000-0000-0000-000000000000')$$,
  'cannot plan a recipe you cannot see');
insert into recipes.meal_plan (day, recipe_id) values ('2026-12-11', 'a0000001-0000-0000-0000-000000000000');

-- ===== A deletes their account =====
set request.jwt.claim.sub = 'a1aaaaaa-0000-0000-0000-000000000000';
select assert_ok((select array_agg(title || ':' || keep order by title) from recipes.account_deletion_plan())
  = array['Shared stew v2:true', 'Solo salad:false'], 'deletion plan keeps shared, drops solo');
select recipes.delete_my_account();
reset role;
select assert_ok((select owner_id from recipes.cookbooks where id = 'ab000001-0000-0000-0000-000000000000') = 'b1bbbbbb-0000-0000-0000-000000000000', 'shared cookbook handed to B');
select assert_ok((select role from recipes.cookbook_members where cookbook_id = 'ab000001-0000-0000-0000-000000000000' and user_id = 'b1bbbbbb-0000-0000-0000-000000000000') = 'owner', 'B is owner member');
select assert_ok(not exists (select 1 from recipes.cookbooks where id = 'ab000002-0000-0000-0000-000000000000'), 'solo cookbook deleted');
select assert_ok(not exists (select 1 from recipes.recipes where id = 'a0000002-0000-0000-0000-000000000000'), 'solo recipe deleted');
select assert_ok(exists (select 1 from recipes.recipes where id = 'a0000001-0000-0000-0000-000000000000'), 'shared recipe kept');
select assert_ok((select deleted_at is not null and display_name = '' and not is_public from recipes.profiles where user_id = 'a1aaaaaa-0000-0000-0000-000000000000'), 'profile blanked');
select assert_ok(not exists (select 1 from recipes.meal_plan where user_id = 'a1aaaaaa-0000-0000-0000-000000000000'), 'A meal plan gone');

set role authenticated; set request.jwt.claim.sub = 'b1bbbbbb-0000-0000-0000-000000000000';
select assert_ok(exists (select 1 from recipes.recipes where id = 'a0000001-0000-0000-0000-000000000000'), 'B still sees kept family recipe');
select assert_ok((select display_name from recipes.profile_cards where user_id = 'a1aaaaaa-0000-0000-0000-000000000000') = 'Former member', 'shown as Former member');
select assert_ok(exists (select 1 from recipes.meal_plan), 'B plan untouched');

-- C cannot call deletion for anyone else (it only ever acts on auth.uid())
set request.jwt.claim.sub = 'c1cccccc-0000-0000-0000-000000000000';
select recipes.delete_my_account();
reset role;
select assert_ok(exists (select 1 from recipes.cookbook_members where user_id = 'b1bbbbbb-0000-0000-0000-000000000000'), 'others untouched');

\echo ALL_TESTS_PASSED
rollback;
