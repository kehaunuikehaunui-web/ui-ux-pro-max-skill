-- RLS, account rules and RPC behaviour. Run: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(53);

-- ------------------------------------------------------------ fixtures (as postgres)
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'alice@test.local', '', '{"display_name":"Alice","birth_year":1990}', now(), now()),
  ('b0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'bob@test.local', '', '{"display_name":"Bob","birth_year":1985,"locale":"en"}', now(), now()),
  ('c0000000-0000-4000-8000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'mod@test.local', '', '{"display_name":"Modo","birth_year":1980}', now(), now());
update public.profiles set role = 'moderator' where id = 'c0000000-0000-4000-8000-000000000003';

insert into public.courses (id, subject_id, title, summary, level, age_min, age_max, source, status)
values
  ('d0000000-0000-4000-8000-000000000001', 'maths', 'Cours publié', 'ok', 'college', 11, 15, 'official', 'published'),
  ('d0000000-0000-4000-8000-000000000002', 'maths', 'Brouillon', 'draft', 'college', 11, 15, 'official', 'draft');
insert into public.lessons (id, course_id, position, title, content)
values ('e0000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 0, 'Leçon 1', 'Contenu'),
       ('e0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000002', 0, 'Leçon brouillon', 'Contenu');

-- ------------------------------------------------------------ structure
select is((select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity), 0,
  'RLS is enabled on every public table');
select ok(exists (select 1 from public.profiles where id = 'a0000000-0000-4000-8000-000000000001' and display_name = 'Alice'),
  'sign-up creates a profile');
select is((select count(*)::int from public.learners where owner_id = 'a0000000-0000-4000-8000-000000000001' and kind = 'self'), 1,
  'sign-up creates exactly one self learner');
select is((select locale from public.profiles where id = 'b0000000-0000-4000-8000-000000000002'), 'en', 'locale comes from metadata');
select throws_ok(
  format($f$insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_user_meta_data, created_at, updated_at)
            values ('f0000000-0000-4000-8000-000000000009', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
                    'kid@test.local', '', '{"display_name":"Kid","birth_year":%s}', now(), now())$f$,
         extract(year from now())::int - 12),
  'P0001', 'account_holder_too_young', 'accounts under 15 are refused at sign-up');

-- ------------------------------------------------------------ as Alice
set local role authenticated;
set local request.jwt.claims to '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is((select count(*)::int from public.profiles), 1, 'a member only sees their own profile');
select is((select count(*)::int from public.learners), 1, 'Alice only sees her learners');
select throws_ok($$update public.profiles set role = 'admin' where id = 'a0000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'a member cannot change their role (column privilege)');
select lives_ok($$update public.profiles set display_name = 'Alice B.' where id = 'a0000000-0000-4000-8000-000000000001'$$,
  'a member can rename themselves');
select throws_ok(
  format($f$update public.profiles set birth_year = %s where id = 'a0000000-0000-4000-8000-000000000001'$f$, extract(year from now())::int - 10),
  'P0001', 'account_holder_too_young', 'birth year cannot be changed below the minimum age');

-- child profiles
select lives_ok(
  format($f$insert into public.learners (id, owner_id, kind, display_name, birth_year, level)
            values ('a1000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'child', 'Léo', %s, 'primaire')$f$,
         extract(year from now())::int - 9),
  'Alice can add a child profile');
select is((select count(*)::int from public.parental_controls where learner_id = 'a1000000-0000-4000-8000-000000000001'), 1,
  'parental controls are created for the child');
select is((select ai_enabled and not course_generation_enabled and not image_upload_enabled from public.parental_controls
           where learner_id = 'a1000000-0000-4000-8000-000000000001'), true, 'child defaults are protective');
select throws_ok(
  format($f$insert into public.learners (owner_id, kind, display_name, birth_year, level)
            values ('a0000000-0000-4000-8000-000000000001', 'child', 'Adulte', %s, 'adulte')$f$, extract(year from now())::int - 30),
  'P0001', 'child_profile_must_be_minor', 'a child profile must be a minor');
select throws_ok(
  $$insert into public.learners (owner_id, kind, display_name, birth_year, level)
    values ('a0000000-0000-4000-8000-000000000001', 'self', 'Moi bis', 1990, 'adulte')$$,
  '42501', null, 'a second self learner cannot be inserted');
select throws_ok(
  $$insert into public.learners (owner_id, kind, display_name, birth_year, level)
    values ('b0000000-0000-4000-8000-000000000002', 'child', 'Intrus', 2016, 'primaire')$$,
  '42501', null, 'cannot create a learner for another account');
select lives_ok($$update public.parental_controls set allowed_assistants = array['teacher','math','hacker'], daily_ai_messages = 10
                  where learner_id = 'a1000000-0000-4000-8000-000000000001'$$, 'Alice can update her child''s controls');
select is((select allowed_assistants from public.parental_controls where learner_id = 'a1000000-0000-4000-8000-000000000001'),
  array['math', 'teacher'], 'unknown assistants are stripped from controls');
select throws_ok($$update public.parental_controls set owner_id = 'b0000000-0000-4000-8000-000000000002'
                   where learner_id = 'a1000000-0000-4000-8000-000000000001'$$,
  '42501', null, 'owner of parental controls is not writable');

-- content visibility
-- (fixtures use the d0000000-/e0000000- id ranges; the seeded starter courses are ignored here)
select is((select array_agg(id::text order by id) from public.courses where source = 'official' and id::text like 'd0000000-%'),
  array['d0000000-0000-4000-8000-000000000001'], 'members only see published official courses');
select is((select array_agg(id::text order by id) from public.lessons where id::text like 'e0000000-%'),
  array['e0000000-0000-4000-8000-000000000001'], 'lessons follow course visibility');
select lives_ok($$insert into public.courses (id, subject_id, title, level, age_min, age_max, source, status, owner_id, owner_learner_id)
                  values ('d0000000-0000-4000-8000-0000000000a1', 'sciences', 'Mon cours IA', 'adulte', 18, 99, 'ai', 'published',
                          'a0000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001')$$,
  'Alice can save a private AI course');
select throws_ok($$insert into public.courses (subject_id, title, level, age_min, age_max, source, status)
                   values ('maths', 'Faux officiel', 'adulte', 18, 99, 'official', 'published')$$,
  '42501', null, 'members cannot create official courses');
select is_empty($$update public.courses set title = 'Piraté' where id = 'd0000000-0000-4000-8000-000000000001' returning id$$,
  'members cannot edit official courses (RLS hides the row from UPDATE)');

-- AI tables are server-written only
select throws_ok($$insert into public.conversations (learner_id, assistant_id) values ('a1000000-0000-4000-8000-000000000001', 'math')$$,
  '42501', null, 'clients cannot write conversations');
select throws_ok($$insert into public.ai_usage (owner_id, action) values ('a0000000-0000-4000-8000-000000000001', 'chat')$$,
  '42501', null, 'clients cannot write AI usage');

-- sync push / pull
select is(
  (public.sync_push(jsonb_build_object(
     'xp_events', jsonb_build_array(
        jsonb_build_object('id', 'a2000000-0000-4000-8000-000000000001', 'learner_id', 'a1000000-0000-4000-8000-000000000001',
                           'amount', 20, 'reason', 'lesson', 'day', current_date, 'created_at', now()),
        jsonb_build_object('id', 'a2000000-0000-4000-8000-000000000002', 'learner_id', 'a1000000-0000-4000-8000-000000000001',
                           'amount', 999, 'reason', 'lesson', 'day', current_date, 'created_at', now()))
   )) ->> 'applied')::int, 1, 'sync_push applies valid rows and rejects out-of-range XP');
select is(
  (public.sync_push(jsonb_build_object('course_progress', jsonb_build_array(
     jsonb_build_object('learner_id', 'a1000000-0000-4000-8000-000000000001', 'course_id', 'd0000000-0000-4000-8000-000000000001',
                        'completed_lessons', jsonb_build_array('e0000000-0000-4000-8000-000000000001'),
                        'best_quiz_percent', 60, 'updated_at', now())))) ->> 'applied')::int, 1, 'progress is created');
select is((public.sync_push(jsonb_build_object('course_progress', jsonb_build_array(
  jsonb_build_object('learner_id', 'a1000000-0000-4000-8000-000000000001', 'course_id', 'd0000000-0000-4000-8000-000000000001',
                     'completed_lessons', jsonb_build_array('e0000000-0000-4000-8000-0000000000ff'),
                     'best_quiz_percent', 40, 'updated_at', now() - interval '1 day')))) ->> 'applied')::int, 1,
  'an older progress row from another device is merged');
select is((select cardinality(completed_lessons) from public.course_progress where learner_id = 'a1000000-0000-4000-8000-000000000001'), 2,
  'completed lessons merge as a union');
select is((select best_quiz_percent from public.course_progress where learner_id = 'a1000000-0000-4000-8000-000000000001'), 60,
  'best quiz score is kept');

select is((public.sync_push(jsonb_build_object(
  'flashcard_decks', jsonb_build_array(jsonb_build_object('id', 'a3000000-0000-4000-8000-000000000001',
     'learner_id', 'a1000000-0000-4000-8000-000000000001', 'title', 'Tables', 'source', 'user',
     'created_at', now(), 'updated_at', now())),
  'flashcards', jsonb_build_array(jsonb_build_object('id', 'a4000000-0000-4000-8000-000000000001',
     'deck_id', 'a3000000-0000-4000-8000-000000000001', 'learner_id', 'a1000000-0000-4000-8000-000000000001',
     'front', '7 × 8', 'back', '56', 'ease', 2.5, 'interval_days', 3, 'repetitions', 2, 'lapses', 0,
     'due_at', now(), 'created_at', now(), 'updated_at', '2026-06-01T10:00:00Z')))) ->> 'applied')::int, 2,
  'a deck and its card are pushed');
select is((public.sync_push(jsonb_build_object('flashcards', jsonb_build_array(jsonb_build_object('id', 'a4000000-0000-4000-8000-000000000001',
     'deck_id', 'a3000000-0000-4000-8000-000000000001', 'learner_id', 'a1000000-0000-4000-8000-000000000001',
     'front', 'ANCIEN', 'back', '56', 'ease', 2.5, 'interval_days', 0, 'repetitions', 0, 'lapses', 0,
     'due_at', now(), 'created_at', now(), 'updated_at', '2026-05-01T10:00:00Z')))) -> 'rejected'), '[]'::jsonb,
  'a stale write is accepted without error (and ignored)');
select is((select front from public.flashcards where id = 'a4000000-0000-4000-8000-000000000001'), '7 × 8',
  'an older write does not overwrite a newer one (LWW)');

select is(jsonb_array_length(public.sync_pull(null) -> 'flashcards'), 1, 'sync_pull returns the caller''s rows');
select is(jsonb_array_length(public.sync_pull(now() + interval '1 minute') -> 'flashcards'), 0, 'sync_pull honours the cursor');
select ok((public.export_my_data() -> 'profile' ->> 'display_name') = 'Alice B.', 'export contains the caller''s profile');

select lives_ok($$insert into public.content_reports (reporter_id, target_type, target_id, reason)
                  values ('a0000000-0000-4000-8000-000000000001', 'course', 'd0000000-0000-4000-8000-000000000001', 'incorrect')$$,
  'members can report content');
select throws_ok($$insert into public.content_reports (reporter_id, target_type, target_id, reason)
                   values ('b0000000-0000-4000-8000-000000000002', 'course', 'd0000000-0000-4000-8000-000000000001', 'other')$$,
  '42501', null, 'members cannot report on behalf of someone else');
select throws_ok($$select public.admin_stats()$$, '42501', 'forbidden', 'members cannot read admin stats');
select throws_ok($$select public.admin_set_role('a0000000-0000-4000-8000-000000000001', 'admin')$$, '42501', 'forbidden',
  'members cannot grant themselves a role');

-- ------------------------------------------------------------ as Bob
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*)::int from public.learners where owner_id = 'a0000000-0000-4000-8000-000000000001'), 0,
  'Bob cannot see Alice''s learners');
select is((select count(*)::int from public.parental_controls), 0, 'Bob cannot see Alice''s parental controls');
select is((select count(*)::int from public.courses where id = 'd0000000-0000-4000-8000-0000000000a1'), 0,
  'Bob cannot see Alice''s private course');
select is(jsonb_array_length(
  public.sync_push(jsonb_build_object('quiz_attempts', jsonb_build_array(jsonb_build_object(
    'id', 'b2000000-0000-4000-8000-000000000001', 'learner_id', 'a1000000-0000-4000-8000-000000000001', 'mode', 'course',
    'score', 1, 'max_score', 1, 'percent', 100, 'completed_at', now())))) -> 'rejected'), 1,
  'Bob cannot push data for Alice''s learner');
select is(jsonb_array_length(public.sync_pull(null) -> 'xp_events'), 0, 'Bob pulls none of Alice''s data');

-- ------------------------------------------------------------ anonymous visitor
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';
select is((select array_agg(id::text order by id) from public.courses where id::text like 'd0000000-%'),
  array['d0000000-0000-4000-8000-000000000001'], 'anon sees only the published official course');
select is((select count(*)::int from public.subjects), 8, 'anon sees the subject catalogue');
select throws_ok($$select * from public.learners$$, '42501', null, 'anon has no access to learners');

-- ------------------------------------------------------------ as moderator
set local role authenticated;
set local request.jwt.claims to '{"sub":"c0000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok($$update public.courses set status = 'archived' where id = 'd0000000-0000-4000-8000-000000000001'$$,
  'a moderator can archive an official course');
select throws_ok($$update public.courses set title = 'Réécrit' where id = 'd0000000-0000-4000-8000-000000000002'$$,
  'P0001', 'moderators_can_only_change_status', 'a moderator cannot rewrite course content');

-- ------------------------------------------------------------ as admin
reset role;
update public.profiles set role = 'admin' where id = 'b0000000-0000-4000-8000-000000000002';
set local role authenticated;
set local request.jwt.claims to '{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}';
select ok((public.admin_stats() ->> 'users')::int >= 3, 'admins can read stats');
select is((select count(*)::int from public.admin_list_users('alice', 10, 0)), 1, 'admins can search users');

select * from finish();
rollback;
