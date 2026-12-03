-- Tests for reports, admin tools, the 24-hour rule and imported photos. Rolls back. See README.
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

insert into auth.users (id, created_at) values
 ('ad000000-0000-0000-0000-000000000000', now() - interval '1 year'),  -- admin
 ('0a000000-0000-0000-0000-000000000000', now() - interval '1 year'),  -- poster
 ('0b000000-0000-0000-0000-000000000000', now() - interval '1 year'),  -- reporter
 ('0c000000-0000-0000-0000-000000000000', now() - interval '1 hour');  -- brand new
insert into recipes.admins values ('ad000000-0000-0000-0000-000000000000');

set role authenticated;
-- ===== poster: public recipe, public cookbook, imported recipe =====
set request.jwt.claim.sub = '0a000000-0000-0000-0000-000000000000';
insert into recipes.profiles (user_id, display_name) values (auth.uid(), 'Poster');
insert into recipes.recipes (id, owner_id, title, visibility) values ('a1000000-0000-0000-0000-000000000000', auth.uid(), 'Spammy soup', 'public');
insert into recipes.cookbooks (id, owner_id, name, is_public) values ('cb100000-0000-0000-0000-000000000000', auth.uid(), 'Open', true);
insert into recipes.recipes (id, owner_id, title, imported_from) values ('a2000000-0000-0000-0000-000000000000', auth.uid(), 'Imported pie', 'https://example.com/pie');
insert into recipes.recipe_photos (id, recipe_id, storage_path, imported) values ('f2000000-0000-0000-0000-000000000000', 'a2000000-0000-0000-0000-000000000000', 'a2000000-0000-0000-0000-000000000000/x.webp', true);
select must_fail($$update recipes.recipes set visibility = 'public' where id = 'a2000000-0000-0000-0000-000000000000'$$, 'recipe with imported photo cannot go public');
select must_fail($$insert into recipes.recipe_photos (recipe_id, storage_path, imported) values ('a1000000-0000-0000-0000-000000000000', 'a1000000-0000-0000-0000-000000000000/y.webp', true)$$, 'imported photo cannot be added to public recipe');
delete from recipes.recipe_photos where id = 'f2000000-0000-0000-0000-000000000000';
update recipes.recipes set visibility = 'public' where id = 'a2000000-0000-0000-0000-000000000000';
select assert_ok((select visibility = 'public' from recipes.recipes where id = 'a2000000-0000-0000-0000-000000000000'), 'public once imported photo removed');
select assert_ok(not recipes.is_admin(), 'poster is not admin');
select must_fail($$select recipes.admin_unpublish('recipe', 'a1000000-0000-0000-0000-000000000000')$$, 'non-admin cannot unpublish');
select must_fail($$select * from recipes.admin_report_list()$$, 'non-admin cannot list reports');

-- ===== brand-new account =====
set request.jwt.claim.sub = '0c000000-0000-0000-0000-000000000000';
insert into recipes.recipes (id, owner_id, title) values ('a3000000-0000-0000-0000-000000000000', auth.uid(), 'Private is fine');
select must_fail($$update recipes.recipes set visibility = 'public' where id = 'a3000000-0000-0000-0000-000000000000'$$, 'new account cannot publish recipe');
select must_fail($$insert into recipes.cookbooks (owner_id, name, is_public) values (auth.uid(), 'x', true)$$, 'new account cannot create public cookbook');
select must_fail($$insert into recipes.comments (recipe_id, body) values ('a1000000-0000-0000-0000-000000000000', 'buy my stuff')$$, 'new account cannot comment publicly');

-- ===== reporter =====
set request.jwt.claim.sub = '0b000000-0000-0000-0000-000000000000';
insert into recipes.profiles (user_id, display_name) values (auth.uid(), 'Reporter');
insert into recipes.comments (id, recipe_id, body) values ('c0000000-0000-0000-0000-000000000000', 'a1000000-0000-0000-0000-000000000000', 'Rude comment');
insert into recipes.reports (target_type, target_id, reason, details) values ('recipe', 'a1000000-0000-0000-0000-000000000000', 'spam', 'ads');
insert into recipes.reports (target_type, target_id, reason) values ('comment', 'c0000000-0000-0000-0000-000000000000', 'offensive');
select must_fail($$insert into recipes.reports (target_type, target_id, reason) values ('recipe', 'a1000000-0000-0000-0000-000000000000', 'spam')$$, 'one report per person per thing');
select assert_ok(not exists (select 1 from recipes.reports), 'reporters cannot read reports');

-- ===== admin =====
set request.jwt.claim.sub = 'ad000000-0000-0000-0000-000000000000';
select assert_ok((select count(*) = 2 from recipes.admin_report_list()), 'admin sees open reports');
select assert_ok((select target_label = 'Spammy soup' and target_owner = 'Poster' and still_public from recipes.admin_report_list() where target_type = 'recipe'), 'report shows what it points at');
select recipes.admin_unpublish('recipe', 'a1000000-0000-0000-0000-000000000000');
select assert_ok((select visibility = 'private' from recipes.recipes where id = 'a1000000-0000-0000-0000-000000000000') is not false, 'admin unpublished recipe');
select recipes.admin_remove('comment', 'c0000000-0000-0000-0000-000000000000');
select assert_ok(not exists (select 1 from recipes.admin_report_list()), 'handled reports leave the open queue');
select assert_ok((select count(*) = 2 from recipes.admin_report_list('resolved')), 'and show as resolved');
reset role;
select assert_ok((select visibility from recipes.recipes where id = 'a1000000-0000-0000-0000-000000000000') = 'private', 'recipe really private');
select assert_ok(not exists (select 1 from recipes.comments where id = 'c0000000-0000-0000-0000-000000000000'), 'comment really gone');

\echo ALL_TESTS_PASSED
rollback;
