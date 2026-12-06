-- KHN LEARN AI — RPCs: offline sync (push/pull), data export, admin console.

-- ---------------------------------------------------------------- sync push
-- Applies a batch of offline changes. SECURITY INVOKER: RLS decides, row by row.
-- Merge rules: ledgers (attempts, xp, badges) are insert-only; progress merges
-- completed lessons (union) and keeps the best score; other rows are
-- last-writer-wins on the client `updated_at`.
create or replace function public.sync_push(p_changes jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  r jsonb;
  v_applied int := 0;
  v_rejected jsonb := '[]'::jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  for r in select * from jsonb_array_elements(coalesce(p_changes -> 'course_progress', '[]')) loop
    begin
      insert into public.course_progress as t
        (learner_id, course_id, completed_lessons, last_lesson_id, best_quiz_percent, completed_at, updated_at)
      values (
        (r ->> 'learner_id')::uuid, (r ->> 'course_id')::uuid,
        coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(r -> 'completed_lessons') x), '{}'),
        (r ->> 'last_lesson_id')::uuid, (r ->> 'best_quiz_percent')::int,
        (r ->> 'completed_at')::timestamptz, (r ->> 'updated_at')::timestamptz)
      on conflict (learner_id, course_id) do update set
        completed_lessons = (select coalesce(array_agg(distinct x), '{}') from unnest(t.completed_lessons || excluded.completed_lessons) x),
        last_lesson_id = case when excluded.updated_at >= t.updated_at then coalesce(excluded.last_lesson_id, t.last_lesson_id) else t.last_lesson_id end,
        best_quiz_percent = greatest(t.best_quiz_percent, excluded.best_quiz_percent),
        completed_at = least(t.completed_at, excluded.completed_at),
        updated_at = greatest(t.updated_at, excluded.updated_at);
      v_applied := v_applied + 1;
    exception when others then
      v_rejected := v_rejected || jsonb_build_object('table', 'course_progress', 'key', r ->> 'course_id', 'error', sqlerrm);
    end;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_changes -> 'quiz_attempts', '[]')) loop
    begin
      insert into public.quiz_attempts
        (id, learner_id, course_id, mode, title, score, max_score, percent, outcomes, duration_seconds, completed_at)
      values (
        (r ->> 'id')::uuid, (r ->> 'learner_id')::uuid, (r ->> 'course_id')::uuid, r ->> 'mode', r ->> 'title',
        (r ->> 'score')::numeric, (r ->> 'max_score')::numeric, (r ->> 'percent')::int,
        coalesce(r -> 'outcomes', '[]'), coalesce((r ->> 'duration_seconds')::int, 0), (r ->> 'completed_at')::timestamptz)
      on conflict (id) do nothing;
      v_applied := v_applied + 1;
    exception when others then
      v_rejected := v_rejected || jsonb_build_object('table', 'quiz_attempts', 'key', r ->> 'id', 'error', sqlerrm);
    end;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_changes -> 'xp_events', '[]')) loop
    begin
      insert into public.xp_events (id, learner_id, amount, reason, ref_id, day, created_at)
      values ((r ->> 'id')::uuid, (r ->> 'learner_id')::uuid, (r ->> 'amount')::int, r ->> 'reason', r ->> 'ref_id',
              (r ->> 'day')::date, (r ->> 'created_at')::timestamptz)
      on conflict (id) do nothing;
      v_applied := v_applied + 1;
    exception when others then
      v_rejected := v_rejected || jsonb_build_object('table', 'xp_events', 'key', r ->> 'id', 'error', sqlerrm);
    end;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_changes -> 'learner_badges', '[]')) loop
    begin
      insert into public.learner_badges (learner_id, badge_id, earned_at)
      values ((r ->> 'learner_id')::uuid, r ->> 'badge_id', (r ->> 'earned_at')::timestamptz)
      on conflict (learner_id, badge_id) do nothing;
      v_applied := v_applied + 1;
    exception when others then
      v_rejected := v_rejected || jsonb_build_object('table', 'learner_badges', 'key', r ->> 'badge_id', 'error', sqlerrm);
    end;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_changes -> 'flashcard_decks', '[]')) loop
    begin
      insert into public.flashcard_decks as t (id, learner_id, title, subject_id, course_id, source, created_at, updated_at, deleted_at)
      values ((r ->> 'id')::uuid, (r ->> 'learner_id')::uuid, r ->> 'title', r ->> 'subject_id', (r ->> 'course_id')::uuid,
              r ->> 'source', (r ->> 'created_at')::timestamptz, (r ->> 'updated_at')::timestamptz, (r ->> 'deleted_at')::timestamptz)
      on conflict (id) do update set
        title = excluded.title, subject_id = excluded.subject_id, course_id = excluded.course_id,
        updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
      where t.updated_at < excluded.updated_at;
      v_applied := v_applied + 1;
    exception when others then
      v_rejected := v_rejected || jsonb_build_object('table', 'flashcard_decks', 'key', r ->> 'id', 'error', sqlerrm);
    end;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_changes -> 'flashcards', '[]')) loop
    begin
      insert into public.flashcards as t
        (id, deck_id, learner_id, front, back, ease, interval_days, repetitions, lapses, review_count, due_at, created_at, updated_at, deleted_at)
      values ((r ->> 'id')::uuid, (r ->> 'deck_id')::uuid, (r ->> 'learner_id')::uuid, r ->> 'front', r ->> 'back',
              (r ->> 'ease')::numeric, (r ->> 'interval_days')::int, (r ->> 'repetitions')::int, (r ->> 'lapses')::int,
              coalesce((r ->> 'review_count')::int, 0), (r ->> 'due_at')::timestamptz, (r ->> 'created_at')::timestamptz, (r ->> 'updated_at')::timestamptz,
              (r ->> 'deleted_at')::timestamptz)
      on conflict (id) do update set
        front = excluded.front, back = excluded.back, ease = excluded.ease, interval_days = excluded.interval_days,
        repetitions = excluded.repetitions, lapses = excluded.lapses, due_at = excluded.due_at,
        review_count = greatest(t.review_count, excluded.review_count),
        updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
      where t.updated_at < excluded.updated_at;
      v_applied := v_applied + 1;
    exception when others then
      v_rejected := v_rejected || jsonb_build_object('table', 'flashcards', 'key', r ->> 'id', 'error', sqlerrm);
    end;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_changes -> 'revision_sheets', '[]')) loop
    begin
      insert into public.revision_sheets as t (id, learner_id, course_id, title, content, source, created_at, updated_at, deleted_at)
      values ((r ->> 'id')::uuid, (r ->> 'learner_id')::uuid, (r ->> 'course_id')::uuid, r ->> 'title', r ->> 'content',
              r ->> 'source', (r ->> 'created_at')::timestamptz, (r ->> 'updated_at')::timestamptz, (r ->> 'deleted_at')::timestamptz)
      on conflict (id) do update set
        title = excluded.title, content = excluded.content, course_id = excluded.course_id,
        updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
      where t.updated_at < excluded.updated_at;
      v_applied := v_applied + 1;
    exception when others then
      v_rejected := v_rejected || jsonb_build_object('table', 'revision_sheets', 'key', r ->> 'id', 'error', sqlerrm);
    end;
  end loop;

  for r in select * from jsonb_array_elements(coalesce(p_changes -> 'learner_memory', '[]')) loop
    begin
      insert into public.learner_memory as t (id, learner_id, kind, content, source, created_at, updated_at, deleted_at)
      values ((r ->> 'id')::uuid, (r ->> 'learner_id')::uuid, r ->> 'kind', r ->> 'content', r ->> 'source',
              (r ->> 'created_at')::timestamptz, (r ->> 'updated_at')::timestamptz, (r ->> 'deleted_at')::timestamptz)
      on conflict (id) do update set
        kind = excluded.kind, content = excluded.content, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at
      where t.updated_at < excluded.updated_at;
      v_applied := v_applied + 1;
    exception when others then
      v_rejected := v_rejected || jsonb_build_object('table', 'learner_memory', 'key', r ->> 'id', 'error', sqlerrm);
    end;
  end loop;

  return jsonb_build_object('applied', v_applied, 'rejected', v_rejected, 'server_time', now());
end $$;

-- ---------------------------------------------------------------- sync pull
-- Everything the caller may see that changed after p_since (server clock).
create or replace function public.sync_pull(p_since timestamptz default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_since timestamptz := coalesce(p_since, '-infinity'::timestamptz);
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'server_time', now(),
    'learners', coalesce((select jsonb_agg(to_jsonb(x)) from public.learners x where x.server_updated_at > v_since), '[]'),
    'parental_controls', coalesce((select jsonb_agg(to_jsonb(x)) from public.parental_controls x where x.server_updated_at > v_since), '[]'),
    'course_progress', coalesce((select jsonb_agg(to_jsonb(x)) from public.course_progress x where x.server_updated_at > v_since), '[]'),
    'quiz_attempts', coalesce((select jsonb_agg(to_jsonb(x)) from public.quiz_attempts x where x.server_updated_at > v_since), '[]'),
    'xp_events', coalesce((select jsonb_agg(to_jsonb(x)) from public.xp_events x where x.server_updated_at > v_since), '[]'),
    'learner_badges', coalesce((select jsonb_agg(to_jsonb(x)) from public.learner_badges x where x.server_updated_at > v_since), '[]'),
    'flashcard_decks', coalesce((select jsonb_agg(to_jsonb(x)) from public.flashcard_decks x where x.server_updated_at > v_since), '[]'),
    'flashcards', coalesce((select jsonb_agg(to_jsonb(x)) from public.flashcards x where x.server_updated_at > v_since), '[]'),
    'revision_sheets', coalesce((select jsonb_agg(to_jsonb(x)) from public.revision_sheets x where x.server_updated_at > v_since), '[]'),
    'learner_memory', coalesce((select jsonb_agg(to_jsonb(x)) from public.learner_memory x where x.server_updated_at > v_since), '[]')
  );
end $$;

-- ---------------------------------------------------------------- RGPD export
create or replace function public.export_my_data()
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = (select auth.uid())),
    'learners', coalesce((select jsonb_agg(to_jsonb(x)) from public.learners x), '[]'),
    'parental_controls', coalesce((select jsonb_agg(to_jsonb(x)) from public.parental_controls x), '[]'),
    'course_progress', coalesce((select jsonb_agg(to_jsonb(x)) from public.course_progress x), '[]'),
    'quiz_attempts', coalesce((select jsonb_agg(to_jsonb(x)) from public.quiz_attempts x), '[]'),
    'xp_events', coalesce((select jsonb_agg(to_jsonb(x)) from public.xp_events x), '[]'),
    'learner_badges', coalesce((select jsonb_agg(to_jsonb(x)) from public.learner_badges x), '[]'),
    'flashcard_decks', coalesce((select jsonb_agg(to_jsonb(x)) from public.flashcard_decks x), '[]'),
    'flashcards', coalesce((select jsonb_agg(to_jsonb(x)) from public.flashcards x), '[]'),
    'revision_sheets', coalesce((select jsonb_agg(to_jsonb(x)) from public.revision_sheets x), '[]'),
    'learner_memory', coalesce((select jsonb_agg(to_jsonb(x)) from public.learner_memory x), '[]'),
    'conversations', coalesce((select jsonb_agg(to_jsonb(x)) from public.conversations x), '[]'),
    'messages', coalesce((select jsonb_agg(to_jsonb(x)) from public.messages x), '[]'),
    'private_courses', coalesce((select jsonb_agg(to_jsonb(x)) from public.courses x where x.owner_id = (select auth.uid())), '[]'),
    'ai_usage', coalesce((select jsonb_agg(to_jsonb(x)) from public.ai_usage x where x.owner_id = (select auth.uid())), '[]'),
    'reports', coalesce((select jsonb_agg(to_jsonb(x)) from public.content_reports x where x.reporter_id = (select auth.uid())), '[]')
  );
end $$;

-- ---------------------------------------------------------------- admin console
create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'new_users_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'child_profiles', (select count(*) from public.learners where kind = 'child' and deleted_at is null),
    'active_learners_7d', (select count(distinct learner_id) from public.xp_events where day > current_date - 7),
    'courses_published', (select count(*) from public.courses where source = 'official' and status = 'published'),
    'courses_draft', (select count(*) from public.courses where source = 'official' and status = 'draft'),
    'courses_ai', (select count(*) from public.courses where source = 'ai'),
    'quiz_attempts_7d', (select count(*) from public.quiz_attempts where completed_at > now() - interval '7 days'),
    'ai_requests_7d', (select count(*) from public.ai_usage where created_at > now() - interval '7 days'),
    'ai_tokens_7d', (select coalesce(sum(input_tokens + output_tokens), 0) from public.ai_usage where created_at > now() - interval '7 days'),
    'moderation_7d', (select count(*) from public.moderation_events where created_at > now() - interval '7 days'),
    'open_reports', (select count(*) from public.content_reports where status = 'open')
  );
end $$;

create or replace function public.admin_ai_usage(p_days int default 14)
returns table (day date, requests bigint, input_tokens bigint, output_tokens bigint, blocked bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select (u.created_at at time zone 'utc')::date as day, count(*),
           coalesce(sum(u.input_tokens), 0)::bigint, coalesce(sum(u.output_tokens), 0)::bigint,
           count(*) filter (where u.status in ('blocked', 'refused'))
    from public.ai_usage u
    where u.created_at > now() - make_interval(days => greatest(1, least(p_days, 90)))
    group by 1 order by 1;
end $$;

create or replace function public.admin_list_users(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, email text, display_name text, role text, created_at timestamptz, last_sign_in_at timestamptz, learners bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select p.id, u.email::text, p.display_name, p.role, p.created_at, u.last_sign_in_at,
           (select count(*) from public.learners l where l.owner_id = p.id and l.deleted_at is null)
    from public.profiles p
    join auth.users u on u.id = p.id
    where p_search is null or p_search = ''
       or p.display_name ilike '%' || p_search || '%' or u.email ilike '%' || p_search || '%'
    order by p.created_at desc
    limit greatest(1, least(p_limit, 200)) offset greatest(0, p_offset);
end $$;

create or replace function public.admin_set_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role not in ('member', 'moderator', 'admin') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  if p_user = (select auth.uid()) and p_role <> 'admin' then
    raise exception 'cannot_demote_self' using errcode = 'P0001';
  end if;
  update public.profiles set role = p_role where id = p_user;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.admin_audit_log (actor_id, action, target, details)
  values ((select auth.uid()), 'user.role', p_user::text, jsonb_build_object('role', p_role));
end $$;

-- ---------------------------------------------------------------- privileges
revoke execute on function
  public.sync_push(jsonb), public.sync_pull(timestamptz), public.export_my_data(),
  public.admin_stats(), public.admin_ai_usage(int), public.admin_list_users(text, int, int), public.admin_set_role(uuid, text)
  from public, anon;
grant execute on function
  public.sync_push(jsonb), public.sync_pull(timestamptz), public.export_my_data(),
  public.admin_stats(), public.admin_ai_usage(int), public.admin_list_users(text, int, int), public.admin_set_role(uuid, text)
  to authenticated;
-- Trigger/helper functions are never callable through the API.
revoke execute on function public.handle_new_user(), public.tg_profiles_guard(), public.tg_learners_guard(),
  public.tg_learners_after_insert(), public.tg_parental_controls_guard(), public.tg_courses_audit(),
  public.tg_set_updated_at(), public.tg_set_server_updated_at()
  from public, anon, authenticated;
