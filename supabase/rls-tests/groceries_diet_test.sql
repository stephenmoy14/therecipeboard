-- Tests for diet labels and the grocery list. Rolls back. See README.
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
insert into auth.users (id) values ('6a000000-0000-0000-0000-000000000000'), ('6b000000-0000-0000-0000-000000000000');

set role authenticated;
set request.jwt.claim.sub = '6a000000-0000-0000-0000-000000000000';
insert into recipes.recipes (id, owner_id, title, visibility, diet) values
  ('6f000001-0000-0000-0000-000000000000', auth.uid(), 'Veggie chili', 'public', array['vegetarian', 'gluten_free']),
  ('6f000002-0000-0000-0000-000000000000', auth.uid(), 'Beef chili', 'public', '{}');
select must_fail($$update recipes.recipes set diet = array['keto'] where id = '6f000002-0000-0000-0000-000000000000'$$, 'unknown diet label rejected');
select assert_ok((select array_agg(title) from recipes.search_public_recipes('chili', '{}', 'new', 48, 0, array['vegetarian'])) = array['Veggie chili'], 'search filters by diet');
select assert_ok((select count(*) = 2 from recipes.search_public_recipes('chili')), 'search without diet filter still works');
select recipes.fork_recipe('6f000001-0000-0000-0000-000000000000') as copy_id \gset
select assert_ok((select diet = array['vegetarian', 'gluten_free'] from recipes.recipes where id = :'copy_id'), 'copies keep diet labels');

insert into recipes.grocery_items (text, aisle, recipe_id) values ('2 onions', 'produce', '6f000001-0000-0000-0000-000000000000'), ('milk', 'dairy', null);
select assert_ok((select count(*) = 2 from recipes.grocery_items), 'own grocery list');

set request.jwt.claim.sub = '6b000000-0000-0000-0000-000000000000';
select assert_ok(not exists (select 1 from recipes.grocery_items), 'grocery lists are private');
select must_fail($$insert into recipes.grocery_items (user_id, text) values ('6a000000-0000-0000-0000-000000000000', 'sneaky')$$, 'cannot add to someone else''s list');
update recipes.grocery_items set checked = true;
reset role;
select assert_ok((select bool_and(not checked) from recipes.grocery_items where user_id = '6a000000-0000-0000-0000-000000000000'), 'cannot tick someone else''s items');

\echo ALL_TESTS_PASSED
rollback;
