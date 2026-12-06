-- Tests for cookbook sections. Rolls back. See README.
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
insert into auth.users (id) values
 ('5a000000-0000-0000-0000-000000000000'), ('5b000000-0000-0000-0000-000000000000'), ('5c000000-0000-0000-0000-000000000000');

set role authenticated;
-- ===== owner: cookbook with sections =====
set request.jwt.claim.sub = '5a000000-0000-0000-0000-000000000000';
insert into recipes.cookbooks (id, owner_id, name) values
  ('5cb00000-0000-0000-0000-000000000000', auth.uid(), 'Family'),
  ('5cb00002-0000-0000-0000-000000000000', auth.uid(), 'Other book');
insert into recipes.cookbook_sections (id, cookbook_id, name, position) values
  ('5e000001-0000-0000-0000-000000000000', '5cb00000-0000-0000-0000-000000000000', 'Thanksgiving', 0),
  ('5e000002-0000-0000-0000-000000000000', '5cb00000-0000-0000-0000-000000000000', 'Appetizers', 1),
  ('5e000009-0000-0000-0000-000000000000', '5cb00002-0000-0000-0000-000000000000', 'Elsewhere', 0);
insert into recipes.recipes (id, owner_id, title) values
  ('5f000001-0000-0000-0000-000000000000', auth.uid(), 'Stuffing'),
  ('5f000002-0000-0000-0000-000000000000', auth.uid(), 'Owner secret');
insert into recipes.cookbook_recipes (id, cookbook_id, recipe_id, section_id) values
  ('51000001-0000-0000-0000-000000000000', '5cb00000-0000-0000-0000-000000000000', '5f000001-0000-0000-0000-000000000000', '5e000001-0000-0000-0000-000000000000');
select must_fail($$insert into recipes.cookbook_recipes (cookbook_id, recipe_id, section_id) values ('5cb00000-0000-0000-0000-000000000000', '5f000002-0000-0000-0000-000000000000', '5e000009-0000-0000-0000-000000000000')$$,
  'section must belong to the same cookbook');
insert into recipes.invites (cookbook_id, code, role) values ('5cb00000-0000-0000-0000-000000000000', 'SEC-C', 'contributor');

-- ===== contributor =====
set request.jwt.claim.sub = '5b000000-0000-0000-0000-000000000000';
select recipes.redeem_invite('SEC-C');
select assert_ok((select count(*) = 2 from recipes.cookbook_sections), 'member sees the sections');
select must_fail($$insert into recipes.cookbook_sections (cookbook_id, name) values ('5cb00000-0000-0000-0000-000000000000', 'Mine')$$, 'contributor cannot add sections');
insert into recipes.recipes (id, owner_id, title) values ('5f000003-0000-0000-0000-000000000000', auth.uid(), 'Dip');
insert into recipes.cookbook_recipes (id, cookbook_id, recipe_id, section_id) values
  ('51000003-0000-0000-0000-000000000000', '5cb00000-0000-0000-0000-000000000000', '5f000003-0000-0000-0000-000000000000', '5e000002-0000-0000-0000-000000000000');
update recipes.cookbook_recipes set section_id = null where id = '51000003-0000-0000-0000-000000000000';
select assert_ok((select section_id is null from recipes.cookbook_recipes where id = '51000003-0000-0000-0000-000000000000'), 'contributor moves own recipe');
update recipes.cookbook_recipes set section_id = '5e000002-0000-0000-0000-000000000000' where id = '51000001-0000-0000-0000-000000000000';
select assert_ok((select section_id = '5e000001-0000-0000-0000-000000000000' from recipes.cookbook_recipes where id = '51000001-0000-0000-0000-000000000000'), 'contributor cannot move others'' recipes');

-- ===== owner =====
set request.jwt.claim.sub = '5a000000-0000-0000-0000-000000000000';
select must_fail($$update recipes.cookbook_recipes set recipe_id = '5f000002-0000-0000-0000-000000000000' where id = '51000003-0000-0000-0000-000000000000'$$,
  'a link cannot be repointed at another recipe');
update recipes.cookbook_recipes set section_id = '5e000002-0000-0000-0000-000000000000' where id = '51000001-0000-0000-0000-000000000000';
select assert_ok((select section_id = '5e000002-0000-0000-0000-000000000000' from recipes.cookbook_recipes where id = '51000001-0000-0000-0000-000000000000'), 'owner moves any recipe');
delete from recipes.cookbook_sections where id = '5e000002-0000-0000-0000-000000000000';
select assert_ok((select count(*) = 2 and bool_and(section_id is null) from recipes.cookbook_recipes where cookbook_id = '5cb00000-0000-0000-0000-000000000000'),
  'deleting a section keeps its recipes, now unsectioned');

-- ===== stranger =====
set request.jwt.claim.sub = '5c000000-0000-0000-0000-000000000000';
select assert_ok(not exists (select 1 from recipes.cookbook_sections where cookbook_id = '5cb00000-0000-0000-0000-000000000000'), 'stranger cannot see private cookbook sections');
reset role;

\echo ALL_TESTS_PASSED
rollback;
