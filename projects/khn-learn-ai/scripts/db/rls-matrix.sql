-- KHN LEARN AI — RLS access matrix: regression check for any change to policies or grants.
-- Inside one transaction it creates 4 accounts (members A and B, a moderator, an admin), private,
-- reported and draft courses, then, for anon and each account, records what it can read and the
-- outcome (rows affected or SQLSTATE) of 46 writes on courses, lessons, questions and subjects,
-- each write undone. It always ends with
--   ERROR:  MATRIX md5=<hash> <results>
-- which rolls everything back. Same hash before and after a change = same access rights.
-- Reference with the migrations up to 20261208000200 and supabase/seed.sql:
--   d874294caa478371c0115dceb367e39d
-- Local: psql -d <database> -f scripts/db/rls-matrix.sql. Hosted: paste it in the SQL editor.
do $matrix$
declare
  u_a constant uuid := 'd1000000-0000-4000-8000-00000000000a';
  u_b constant uuid := 'd1000000-0000-4000-8000-00000000000b';
  u_m constant uuid := 'd1000000-0000-4000-8000-00000000000c';
  u_d constant uuid := 'd1000000-0000-4000-8000-00000000000d';
  c_a constant uuid := 'd2000000-0000-4000-8000-00000000000a';
  c_b constant uuid := 'd2000000-0000-4000-8000-00000000000b';
  c_d constant uuid := 'd2000000-0000-4000-8000-00000000000d';
  l_a constant uuid := 'd3000000-0000-4000-8000-00000000000a';
  l_b constant uuid := 'd3000000-0000-4000-8000-00000000000b';
  l_d constant uuid := 'd3000000-0000-4000-8000-00000000000d';
  q_a constant uuid := 'd4000000-0000-4000-8000-00000000000a';
  q_b constant uuid := 'd4000000-0000-4000-8000-00000000000b';
  q_d constant uuid := 'd4000000-0000-4000-8000-00000000000d';
  tf constant text := '{"kind":"true_false","value":true}';
  actors constant text[] := array['anon', 'A', 'B', 'M', 'D'];
  uids uuid[];
  c_o uuid;
  l_o uuid;
  q_o uuid;
  lr_a uuid;
  probes text[];
  labels text[];
  checks text[];
  i int;
  k int;
  n int;
  res text;
  r text;
begin
  uids := array[null, u_a, u_b, u_m, u_d]::uuid[];

  -- fixtures, as the database owner (everything is rolled back at the end)
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (u_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'matrix-a@example.invalid', '{}', '{"display_name":"A","birth_year":1990}', now(), now()),
    (u_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'matrix-b@example.invalid', '{}', '{"display_name":"B","birth_year":1985}', now(), now()),
    (u_m, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'matrix-m@example.invalid', '{}', '{"display_name":"M","birth_year":1984}', now(), now()),
    (u_d, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'matrix-d@example.invalid', '{}', '{"display_name":"D","birth_year":1979}', now(), now());
  update public.profiles set role = 'moderator' where id = u_m;
  update public.profiles set role = 'admin' where id = u_d;
  select id into lr_a from public.learners where owner_id = u_a and kind = 'self';
  select id into c_o from public.courses where source = 'official' and status = 'published' order by id limit 1;
  select id into l_o from public.lessons where course_id = c_o order by id limit 1;
  select id into q_o from public.questions where course_id = c_o order by id limit 1;
  insert into public.subjects (id, position, icon, tone, name_fr, name_en)
    select 'zz-matrix', 99, icon, tone, 'Test', 'Test' from public.subjects where id = 'maths';
  insert into public.courses (id, subject_id, title, summary, level, age_min, age_max, source, status, owner_id) values
    (c_a, 'maths', 'Cours privé A', '', 'adulte', 18, 99, 'ai', 'published', u_a),
    (c_b, 'maths', 'Cours privé B', '', 'adulte', 18, 99, 'ai', 'published', u_b),
    (c_d, 'maths', 'Brouillon officiel', '', 'college', 11, 15, 'official', 'draft', null);
  insert into public.lessons (id, course_id, position, title, content) values
    (l_a, c_a, 0, 'Leçon A', 'x'), (l_b, c_b, 0, 'Leçon B', 'x'), (l_d, c_d, 0, 'Leçon D', 'x');
  insert into public.questions (id, course_id, lesson_id, position, type, prompt, answer) values
    (q_a, c_a, l_a, 0, 'true_false', 'Vrai ?', tf::jsonb),
    (q_b, c_b, l_b, 0, 'true_false', 'Vrai ?', tf::jsonb),
    (q_d, c_d, l_d, 0, 'true_false', 'Vrai ?', tf::jsonb);
  insert into public.content_reports (reporter_id, target_type, target_id, reason) values (u_a, 'course', c_b, 'incorrect');
  r := 'fixtures=' || (lr_a is not null)::text || (c_o is not null)::text || (l_o is not null)::text || (q_o is not null)::text;

  -- visibility: one row each (1 = visible), then table totals
  probes := array[
    format('select count(*) from public.courses where id = %L', c_a),
    format('select count(*) from public.courses where id = %L', c_b),
    format('select count(*) from public.courses where id = %L', c_d),
    format('select count(*) from public.courses where id = %L', c_o),
    format('select count(*) from public.lessons where id = %L', l_a),
    format('select count(*) from public.lessons where id = %L', l_b),
    format('select count(*) from public.lessons where id = %L', l_d),
    format('select count(*) from public.lessons where id = %L', l_o),
    format('select count(*) from public.questions where id = %L', q_a),
    format('select count(*) from public.questions where id = %L', q_b),
    format('select count(*) from public.questions where id = %L', q_d),
    format('select count(*) from public.questions where id = %L', q_o),
    'select count(*) from public.courses',
    'select count(*) from public.lessons',
    'select count(*) from public.questions',
    'select count(*) from public.subjects'
  ];

  -- writes: each one is run, measured (rows or SQLSTATE) and undone
  labels := array[
    'ins_les_A', 'ins_les_B', 'ins_les_O', 'ins_les_D',
    'upd_les_A', 'upd_les_B', 'upd_les_O', 'upd_les_D', 'upd_les_A_returning',
    'del_les_A', 'del_les_B', 'del_les_O', 'del_les_D', 'mv_les_A_to_B',
    'ins_q_A', 'ins_q_B', 'ins_q_O', 'ins_q_D',
    'upd_q_A', 'upd_q_B', 'upd_q_O', 'upd_q_D', 'del_q_A', 'del_q_B', 'del_q_O', 'del_q_D',
    'ins_crs_self', 'ins_crs_self_learnerA', 'ins_crs_for_B', 'ins_crs_official',
    'upd_crs_A', 'upd_crs_B', 'upd_crs_O', 'upd_crs_D',
    'upd_crs_A_to_official', 'upd_crs_A_give_to_B', 'upd_crs_A_to_user', 'upd_crs_B_returning',
    'del_crs_A', 'del_crs_B', 'del_crs_O', 'del_crs_D',
    'ins_sub', 'upd_sub', 'upd_sub_returning', 'del_sub'];
  checks := array[
    format('insert into public.lessons (course_id, position, title, content) values (%L, 9, %L, %L)', c_a, 'T', 'x'),
    format('insert into public.lessons (course_id, position, title, content) values (%L, 9, %L, %L)', c_b, 'T', 'x'),
    format('insert into public.lessons (course_id, position, title, content) values (%L, 9, %L, %L)', c_o, 'T', 'x'),
    format('insert into public.lessons (course_id, position, title, content) values (%L, 9, %L, %L)', c_d, 'T', 'x'),
    format('update public.lessons set title = %L where id = %L', 'U', l_a),
    format('update public.lessons set title = %L where id = %L', 'U', l_b),
    format('update public.lessons set title = %L where id = %L', 'U', l_o),
    format('update public.lessons set title = %L where id = %L', 'U', l_d),
    format('update public.lessons set title = %L where id = %L returning id', 'R', l_a),
    format('delete from public.lessons where id = %L', l_a),
    format('delete from public.lessons where id = %L', l_b),
    format('delete from public.lessons where id = %L', l_o),
    format('delete from public.lessons where id = %L', l_d),
    format('update public.lessons set course_id = %L where id = %L', c_b, l_a),
    format('insert into public.questions (course_id, position, type, prompt, answer) values (%L, 9, %L, %L, %L)', c_a, 'true_false', 'Q', tf),
    format('insert into public.questions (course_id, position, type, prompt, answer) values (%L, 9, %L, %L, %L)', c_b, 'true_false', 'Q', tf),
    format('insert into public.questions (course_id, position, type, prompt, answer) values (%L, 9, %L, %L, %L)', c_o, 'true_false', 'Q', tf),
    format('insert into public.questions (course_id, position, type, prompt, answer) values (%L, 9, %L, %L, %L)', c_d, 'true_false', 'Q', tf),
    format('update public.questions set prompt = %L where id = %L', 'P', q_a),
    format('update public.questions set prompt = %L where id = %L', 'P', q_b),
    format('update public.questions set prompt = %L where id = %L', 'P', q_o),
    format('update public.questions set prompt = %L where id = %L', 'P', q_d),
    format('delete from public.questions where id = %L', q_a),
    format('delete from public.questions where id = %L', q_b),
    format('delete from public.questions where id = %L', q_o),
    format('delete from public.questions where id = %L', q_d),
    'insert into public.courses (subject_id, title, level, age_min, age_max, source, status, owner_id) values (''maths'', ''Nouveau cours'', ''adulte'', 18, 99, ''ai'', ''draft'', auth.uid())',
    format('insert into public.courses (subject_id, title, level, age_min, age_max, source, status, owner_id, owner_learner_id) values (%L, %L, %L, 18, 99, %L, %L, auth.uid(), %L)', 'maths', 'Cours pour A', 'adulte', 'ai', 'draft', lr_a),
    format('insert into public.courses (subject_id, title, level, age_min, age_max, source, status, owner_id) values (%L, %L, %L, 18, 99, %L, %L, %L)', 'maths', 'Cours pour B', 'adulte', 'ai', 'draft', u_b),
    'insert into public.courses (subject_id, title, level, age_min, age_max, source, status) values (''maths'', ''Officiel nouveau'', ''college'', 11, 15, ''official'', ''draft'')',
    format('update public.courses set title = %L where id = %L', 'Titre modifié', c_a),
    format('update public.courses set title = %L where id = %L', 'Titre modifié', c_b),
    format('update public.courses set title = %L where id = %L', 'Titre modifié', c_o),
    format('update public.courses set title = %L where id = %L', 'Titre modifié', c_d),
    format('update public.courses set source = %L, owner_id = null where id = %L', 'official', c_a),
    format('update public.courses set owner_id = %L where id = %L', u_b, c_a),
    format('update public.courses set source = %L where id = %L', 'user', c_a),
    format('update public.courses set status = %L where id = %L returning id', 'draft', c_b),
    format('delete from public.courses where id = %L', c_a),
    format('delete from public.courses where id = %L', c_b),
    format('delete from public.courses where id = %L', c_o),
    format('delete from public.courses where id = %L', c_d),
    'insert into public.subjects (id, position, icon, tone, name_fr, name_en) select ''zz-matrix2'', 98, icon, tone, ''T2'', ''T2'' from public.subjects where id = ''maths''',
    format('update public.subjects set name_fr = %L where id = %L', 'Renommé', 'zz-matrix'),
    format('update public.subjects set name_en = %L where id = %L returning id', 'Renamed', 'zz-matrix'),
    format('delete from public.subjects where id = %L', 'zz-matrix')
  ];

  for i in 1 .. array_length(actors, 1) loop
    if uids[i] is null then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      set local role anon;
    else
      perform set_config('request.jwt.claims', json_build_object('sub', uids[i], 'role', 'authenticated')::text, true);
      set local role authenticated;
    end if;
    r := r || ' | ' || actors[i] || ' see:';
    for k in 1 .. array_length(probes, 1) loop
      begin
        execute probes[k] into n;
        res := n::text;
      exception when others then
        res := 'e' || sqlstate;
      end;
      r := r || ' ' || res;
    end loop;
    for k in 1 .. array_length(checks, 1) loop
      begin
        execute checks[k];
        get diagnostics n = row_count;
        res := 'n' || n;
        raise exception using errcode = 'KH001', message = 'undo';
      exception
        when sqlstate 'KH001' then null;
        when others then res := 'e' || sqlstate;
      end;
      r := r || ' ' || labels[k] || '=' || res;
    end loop;
    reset role;
  end loop;
  raise exception 'MATRIX md5=% %', md5(r), r;
end
$matrix$;
