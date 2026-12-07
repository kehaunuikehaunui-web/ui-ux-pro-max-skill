-- Admin console: private content stays private, audited changes, staff scopes.
-- Run: npx supabase test db (or scripts/test-db-local.sh on a plain PostgreSQL).
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

-- ------------------------------------------------------------ fixtures (as postgres)
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_user_meta_data, created_at, updated_at)
values
  ('a1110000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'ana@test.local', '', '{"display_name":"Ana","birth_year":1990}', now(), now()),
  ('a2220000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'moe@test.local', '', '{"display_name":"Moe","birth_year":1984}', now(), now()),
  ('a3330000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'ada@test.local', '', '{"display_name":"Ada","birth_year":1979}', now(), now());
update public.profiles set role = 'moderator' where id = 'a2220000-0000-4000-8000-000000000002';
update public.profiles set role = 'admin' where id = 'a3330000-0000-4000-8000-000000000003';

insert into public.courses (id, subject_id, title, summary, level, age_min, age_max, source, status, owner_id)
values
  ('c1110000-0000-4000-8000-000000000001', 'maths', 'Brouillon officiel', '', 'college', 11, 15, 'official', 'draft', null),
  ('c2220000-0000-4000-8000-000000000002', 'sciences', 'Cours IA signalé', '', 'adulte', 18, 99, 'ai', 'published', 'a1110000-0000-4000-8000-000000000001'),
  ('c3330000-0000-4000-8000-000000000003', 'sciences', 'Cours IA privé', '', 'adulte', 18, 99, 'ai', 'published', 'a1110000-0000-4000-8000-000000000001');
insert into public.lessons (id, course_id, position, title, content)
values ('e2220000-0000-4000-8000-000000000002', 'c2220000-0000-4000-8000-000000000002', 0, 'Leçon signalée', 'Contenu'),
       ('e3330000-0000-4000-8000-000000000003', 'c3330000-0000-4000-8000-000000000003', 0, 'Leçon privée', 'Contenu');
insert into public.content_reports (id, reporter_id, target_type, target_id, reason, details)
values ('f1110000-0000-4000-8000-000000000001', 'a1110000-0000-4000-8000-000000000001', 'course',
        'c2220000-0000-4000-8000-000000000002', 'incorrect', 'Une date est fausse.');
insert into public.ai_usage (owner_id, action, assistant_id, input_tokens, output_tokens, status)
values ('a1110000-0000-4000-8000-000000000001', 'chat', 'math', 100, 50, 'ok'),
       ('a1110000-0000-4000-8000-000000000001', 'chat', 'math', 10, 0, 'blocked'),
       ('a1110000-0000-4000-8000-000000000001', 'translate', 'language', 30, 20, 'error');

select is((select count(*)::int from public.assistants_config), 8, 'every assistant has a configuration row');

-- ------------------------------------------------------------ as a member
set local role authenticated;
set local request.jwt.claims to '{"sub":"a1110000-0000-4000-8000-000000000001","role":"authenticated"}';
select is_empty($$update public.content_reports set status = 'dismissed' where id = 'f1110000-0000-4000-8000-000000000001' returning id$$,
  'a member cannot close their own report');
select is_empty($$update public.subjects set name_fr = 'Piraté' where id = 'maths' returning id$$,
  'a member cannot rename a subject');
select is_empty($$update public.assistants_config set enabled = false where id = 'math' returning id$$,
  'a member cannot change an assistant');
select throws_ok($$select * from public.admin_ai_usage_by_assistant(7)$$, '42501', 'forbidden', 'members cannot read AI usage');
select is(public.is_reported_course('c2220000-0000-4000-8000-000000000002'), false, 'the report lookup tells non-staff nothing');

-- ------------------------------------------------------------ anonymous visitor
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select lives_ok($$select count(*) from public.courses$$, 'anon can still list courses (no privilege error from the policy)');

-- ------------------------------------------------------------ as a moderator
set local role authenticated;
set local request.jwt.claims to '{"sub":"a2220000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*)::int from public.courses where id = 'c1110000-0000-4000-8000-000000000001'), 1,
  'a moderator sees official drafts');
select is((select count(*)::int from public.courses where id = 'c2220000-0000-4000-8000-000000000002'), 1,
  'a moderator sees a reported private course');
select is((select count(*)::int from public.courses where id = 'c3330000-0000-4000-8000-000000000003'), 0,
  'a moderator does not see an unreported private course');
select is((select count(*)::int from public.lessons l where l.course_id = 'c3330000-0000-4000-8000-000000000003'), 0,
  'nor its lessons');
select is((select count(*)::int from public.lessons l where l.course_id = 'c2220000-0000-4000-8000-000000000002'), 1,
  'the lessons of a reported course can be reviewed');
select lives_ok($$update public.content_reports set status = 'reviewed', resolved_by = 'a1110000-0000-4000-8000-000000000001'
                  where id = 'f1110000-0000-4000-8000-000000000001'$$, 'a moderator can resolve a report');
select is((select resolved_by from public.content_reports where id = 'f1110000-0000-4000-8000-000000000001'),
  'a2220000-0000-4000-8000-000000000002'::uuid, 'the resolver is stamped by the server, not the client');
select isnt((select resolved_at from public.content_reports where id = 'f1110000-0000-4000-8000-000000000001'), null,
  'the resolution time is stamped');
select lives_ok($$update public.content_reports set status = 'open' where id = 'f1110000-0000-4000-8000-000000000001'$$,
  'a moderator can reopen a report');
select is((select resolved_by from public.content_reports where id = 'f1110000-0000-4000-8000-000000000001'), null,
  'reopening clears the resolver');
select lives_ok($$update public.courses set status = 'archived' where id = 'c2220000-0000-4000-8000-000000000002'$$,
  'a moderator can archive a reported private course');
select is_empty($$update public.assistants_config set enabled = false where id = 'math' returning id$$,
  'a moderator cannot change an assistant');
select throws_ok($$select * from public.admin_ai_usage_by_assistant(7)$$, '42501', 'forbidden', 'moderators cannot read AI usage');

-- ------------------------------------------------------------ as an admin
set local request.jwt.claims to '{"sub":"a3330000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok($$update public.assistants_config set enabled = false, effort = 'high', updated_by = null where id = 'math'$$,
  'an admin can configure an assistant');
select is((select updated_by from public.assistants_config where id = 'math'), 'a3330000-0000-4000-8000-000000000003'::uuid,
  'the author of a configuration change comes from the session');
select is((select count(*)::int from public.admin_audit_log where action = 'assistant.config' and target = 'math'), 1,
  'configuration changes are audited');
select is((select count(*)::int from public.admin_audit_log where action = 'report.status' and target = 'f1110000-0000-4000-8000-000000000001'), 2,
  'report decisions are audited');
select results_eq(
  $$select assistant_id, requests::int, tokens::int, blocked::int, errors::int from public.admin_ai_usage_by_assistant(7) order by assistant_id$$,
  $$values ('language'::text, 1, 50, 0, 1), ('math'::text, 2, 160, 1, 0)$$,
  'admins get AI usage per assistant');

select * from finish();
rollback;
