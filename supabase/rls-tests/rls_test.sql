-- Access-rule tests for the recipes schema. Runs in a transaction and rolls back.
-- How to run: see README.md.
begin;
\set ON_ERROR_STOP 1
-- test helpers (run as postgres)
create function public.assert_ok(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', label; end if; raise notice 'ok: %', label; end $$;
create function public.must_fail(stmt text, label text) returns void language plpgsql as $$
begin
  begin execute stmt; exception when others then raise notice 'ok (blocked): % -> %', label, sqlerrm; return; end;
  raise exception 'FAIL (was allowed): %', label;
end $$;
grant execute on function public.assert_ok(boolean,text), public.must_fail(text,text) to anon, authenticated;
insert into auth.users values
 ('aaaaaaaa-0000-0000-0000-000000000000'),('bbbbbbbb-0000-0000-0000-000000000000'),('cccccccc-0000-0000-0000-000000000000');

-- ===== A (Grandma) =====
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
insert into recipes.profiles (user_id, display_name) values (auth.uid(), 'Grandma');
insert into recipes.recipes (id, owner_id, title) values ('11111111-0000-0000-0000-000000000000', auth.uid(), 'Secret pie');
insert into recipes.recipes (id, owner_id, title, visibility) values ('22222222-0000-0000-0000-000000000000', auth.uid(), 'Public soup', 'public');
insert into recipes.cookbooks (id, owner_id, name) values ('f0000000-0000-0000-0000-000000000000', auth.uid(), 'Family');
-- create a cookbook and read it back in one call (supabase-js .insert().select())
insert into recipes.cookbooks (owner_id, name) values (auth.uid(), 'Scratch') returning id;
insert into recipes.cookbook_recipes (cookbook_id, recipe_id) values ('f0000000-0000-0000-0000-000000000000', '11111111-0000-0000-0000-000000000000');
insert into recipes.invites (cookbook_id, code, role) values ('f0000000-0000-0000-0000-000000000000', 'FAMCODE', 'contributor');
select assert_ok((select role from recipes.cookbook_members where user_id = auth.uid() and cookbook_id = 'f0000000-0000-0000-0000-000000000000') = 'owner', 'creator becomes owner member');
select must_fail($$insert into recipes.invites (cookbook_id, code, role) values ('f0000000-0000-0000-0000-000000000000','X','owner')$$, 'invite cannot grant owner');

-- ===== C (stranger) before joining anything =====
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000000';
select assert_ok(not exists (select 1 from recipes.recipes where id = '11111111-0000-0000-0000-000000000000'), 'stranger cannot see private recipe');
select assert_ok(exists (select 1 from recipes.recipes where id = '22222222-0000-0000-0000-000000000000'), 'stranger sees public recipe');
select assert_ok((select display_name from recipes.profile_cards where user_id = 'aaaaaaaa-0000-0000-0000-000000000000') = 'A home cook', 'private profile hidden from stranger');
select must_fail($$select recipes.fork_recipe('11111111-0000-0000-0000-000000000000')$$, 'stranger cannot fork private recipe');
select assert_ok((select cookbook_name = 'Family' and role = 'contributor' and invited_by = 'Grandma' and status = 'ok' from recipes.invite_preview('FAMCODE')), 'invite preview shows cookbook, role and inviter');
select assert_ok(not exists (select 1 from recipes.invite_preview('NOPE')), 'unknown invite code previews nothing');
select assert_ok(not exists (select 1 from recipes.invites), 'non-member cannot list invites');

-- ===== B (family member) =====
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000000';
select assert_ok(recipes.redeem_invite('FAMCODE') = 'f0000000-0000-0000-0000-000000000000', 'invite redeemed');
select assert_ok(recipes.redeem_invite('FAMCODE') = 'f0000000-0000-0000-0000-000000000000', 'redeeming twice is harmless');
select assert_ok((select role from recipes.cookbook_members where cookbook_id = 'f0000000-0000-0000-0000-000000000000' and user_id = auth.uid()) = 'contributor', 'joined with the invite role');
update recipes.cookbook_members set role = 'co_owner' where user_id = auth.uid();
select assert_ok((select role from recipes.cookbook_members where cookbook_id = 'f0000000-0000-0000-0000-000000000000' and user_id = auth.uid()) = 'contributor', 'contributor cannot promote themselves');
select assert_ok(exists (select 1 from recipes.recipes where id = '11111111-0000-0000-0000-000000000000'), 'member sees family recipe');
select assert_ok((select display_name from recipes.profile_cards where user_id = 'aaaaaaaa-0000-0000-0000-000000000000') = 'Grandma', 'member sees private profile name');
insert into recipes.cookbooks (id, owner_id, name) values ('f1000000-0000-0000-0000-000000000000', auth.uid(), 'Strangers');
insert into recipes.cookbook_members (cookbook_id, user_id, role) values ('f1000000-0000-0000-0000-000000000000', 'cccccccc-0000-0000-0000-000000000000', 'viewer');
select must_fail($$insert into recipes.cookbook_recipes (cookbook_id, recipe_id) values ('f1000000-0000-0000-0000-000000000000','11111111-0000-0000-0000-000000000000')$$, 'leak rule: cannot add someone else''s private recipe');
insert into recipes.cookbook_recipes (cookbook_id, recipe_id) values ('f1000000-0000-0000-0000-000000000000', '22222222-0000-0000-0000-000000000000');
select recipes.fork_recipe('11111111-0000-0000-0000-000000000000');
select assert_ok((select from_private from recipes.recipes where owner_id = auth.uid() and forked_from_id is not null), 'fork of private recipe flagged');
select must_fail($$update recipes.recipes set visibility = 'public' where owner_id = auth.uid() and from_private$$, 'private fork cannot go public');
select must_fail($$update recipes.recipes set from_private = false where owner_id = auth.uid()$$, 'from_private cannot be cleared');
insert into recipes.comments (recipe_id, cookbook_id, body) values ('11111111-0000-0000-0000-000000000000', 'f0000000-0000-0000-0000-000000000000', 'Love this');
delete from recipes.cookbooks where id = 'f0000000-0000-0000-0000-000000000000';

-- ===== C in B's cookbook =====
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000000';
select assert_ok(not exists (select 1 from recipes.comments), 'stranger cannot read family comments');
select assert_ok(exists (select 1 from recipes.recipes where id = '22222222-0000-0000-0000-000000000000'), 'stranger sees linked public recipe');

-- ===== A makes soup private, tries to publish cookbook with private recipe =====
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000000';
select assert_ok(exists (select 1 from recipes.cookbooks where id = 'f0000000-0000-0000-0000-000000000000'), 'contributor delete did nothing');
update recipes.recipes set visibility = 'private' where id = '22222222-0000-0000-0000-000000000000';
select must_fail($$update recipes.cookbooks set is_public = true where id = 'f0000000-0000-0000-0000-000000000000'$$, 'cannot publish cookbook with private recipes');
select must_fail($$update recipes.cookbooks set owner_id = 'bbbbbbbb-0000-0000-0000-000000000000' where id = 'f0000000-0000-0000-0000-000000000000'$$, 'owner_id only via transfer_ownership');
select recipes.transfer_ownership('f0000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000000');
select assert_ok((select role from recipes.cookbook_members where cookbook_id = 'f0000000-0000-0000-0000-000000000000' and user_id = auth.uid()) = 'co_owner', 'old owner is co-owner after transfer');

set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000000';
select assert_ok(not exists (select 1 from recipes.recipes where id = '22222222-0000-0000-0000-000000000000'), 'soup gone private: hidden from stranger');
select assert_ok(exists (select 1 from recipes.cookbook_recipes where cookbook_id = 'f1000000-0000-0000-0000-000000000000' and recipe_id = '22222222-0000-0000-0000-000000000000'), 'link row stays -> "no longer available" card');

-- ===== B: public cookbook, anon visitor =====
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000000';
insert into recipes.recipes (id, owner_id, title, visibility) values ('33333333-0000-0000-0000-000000000000', auth.uid(), 'Public bread', 'public');
insert into recipes.cookbooks (id, owner_id, name, is_public) values ('f2000000-0000-0000-0000-000000000000', auth.uid(), 'Open book', true);
insert into recipes.cookbook_recipes (cookbook_id, recipe_id) values ('f2000000-0000-0000-0000-000000000000', '33333333-0000-0000-0000-000000000000');
select must_fail($$insert into recipes.cookbook_recipes (cookbook_id, recipe_id) select 'f2000000-0000-0000-0000-000000000000', id from recipes.recipes where owner_id = auth.uid() and visibility = 'private' limit 1$$, 'public cookbook rejects private recipe');
insert into recipes.comments (recipe_id, cookbook_id, body) values ('33333333-0000-0000-0000-000000000000', 'f2000000-0000-0000-0000-000000000000', 'Public comment');
update recipes.recipes set visibility = 'private' where id = '33333333-0000-0000-0000-000000000000';
select assert_ok(not exists (select 1 from recipes.cookbook_recipes where cookbook_id = 'f2000000-0000-0000-0000-000000000000'), 'going private removes recipe from public cookbook');
update recipes.recipes set visibility = 'public' where id = '33333333-0000-0000-0000-000000000000';
insert into recipes.cookbook_recipes (cookbook_id, recipe_id) values ('f2000000-0000-0000-0000-000000000000', '33333333-0000-0000-0000-000000000000');

reset request.jwt.claim.sub; set role anon;
select assert_ok((select count(*) from recipes.cookbooks) = 1, 'anon sees only the public cookbook');
select assert_ok((select count(*) from recipes.cookbook_recipes) = 1, 'anon sees its public recipe');
select assert_ok((select count(*) from recipes.comments) = 1, 'anon sees public-cookbook comment only');
select assert_ok((select array_agg(title) from recipes.search_public_recipes('bread')) = array['Public bread'], 'search finds public recipe by title');
select assert_ok((select array_agg(title) from recipes.search_public_recipes('BRÊAD')) = array['Public bread'], 'search ignores accents and case');
select assert_ok(not exists (select 1 from recipes.search_public_recipes('pie')), 'search never returns private recipes');
select assert_ok(not exists (select 1 from recipes.search_public_recipes('', array['nope'])), 'tag filter applies');
select assert_ok(recipes.cookbook_member_count('f2000000-0000-0000-0000-000000000000') = 1, 'visitor sees member count of public cookbook');
select assert_ok(recipes.cookbook_member_count('f0000000-0000-0000-0000-000000000000') = 0, 'visitor gets no count for private cookbook');
select must_fail($$insert into recipes.likes (recipe_id) values ('33333333-0000-0000-0000-000000000000')$$, 'anon cannot like');
reset role;
\echo ALL_TESTS_PASSED
rollback;
