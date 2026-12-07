-- KHN LEARN AI — admin console: private content stays private, audited
-- configuration changes, report resolution stamped by the server and AI
-- usage per assistant.

-- ---------------------------------------------------------------- course visibility
-- Staff (moderators, admins) see every official course, drafts included, but a
-- learner's private (AI or user) course only once it has been reported to them.
-- The report lookup runs in a definer function: anon has no privilege on
-- content_reports, and policies are planned with the caller's privileges.
create or replace function public.is_reported_course(p_course uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff()
     and exists (select 1 from public.content_reports r where r.target_type = 'course' and r.target_id = p_course);
$$;

drop policy courses_read on public.courses;
create policy courses_read on public.courses for select to anon, authenticated
  using (
    (source = 'official' and status = 'published')
    or owner_id = (select auth.uid())
    or ((select public.is_staff()) and (source = 'official' or public.is_reported_course(id)))
  );

-- ---------------------------------------------------------------- assistants configuration
-- Production projects do not run seed.sql: make sure every assistant has a row to configure.
insert into public.assistants_config (id, model, effort, daily_limit) values
  ('teacher', 'claude-opus-5-5', 'low', 100),
  ('math', 'claude-opus-5-5', 'medium', 100),
  ('language', 'claude-opus-5-5', 'low', 100),
  ('science', 'claude-opus-5-5', 'low', 100),
  ('coding', 'claude-opus-5-5', 'medium', 100),
  ('exam', 'claude-opus-5-5', 'medium', 40),
  ('creator', 'claude-opus-5-5', 'medium', 20),
  ('voice', 'claude-opus-5-5', 'low', 100)
on conflict (id) do nothing;

-- The author of a change is taken from the session, never from the client, and every change is logged.
create or replace function public.tg_assistants_config_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_by := (select auth.uid());
  if (new.enabled, new.model, new.effort, new.daily_limit) is distinct from (old.enabled, old.model, old.effort, old.daily_limit) then
    insert into public.admin_audit_log (actor_id, action, target, details)
    values ((select auth.uid()), 'assistant.config', new.id,
            jsonb_build_object('enabled', new.enabled, 'model', new.model, 'effort', new.effort, 'daily_limit', new.daily_limit));
  end if;
  return new;
end $$;

create trigger assistants_config_audit before update on public.assistants_config
  for each row execute function public.tg_assistants_config_audit();

-- ---------------------------------------------------------------- subjects
create or replace function public.tg_subjects_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.name_fr, new.name_en, new.position, new.icon, new.tone) is distinct from (old.name_fr, old.name_en, old.position, old.icon, old.tone) then
    insert into public.admin_audit_log (actor_id, action, target, details)
    values ((select auth.uid()), 'subject.update', new.id,
            jsonb_build_object('name_fr', new.name_fr, 'name_en', new.name_en, 'position', new.position));
  end if;
  return new;
end $$;

create trigger subjects_audit before update on public.subjects
  for each row execute function public.tg_subjects_audit();

-- ---------------------------------------------------------------- reports
-- Who resolved a report and when is stamped by the server; the change is logged.
create or replace function public.tg_content_reports_resolve()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    new.resolved_by := case when new.status = 'open' then null else (select auth.uid()) end;
    new.resolved_at := case when new.status = 'open' then null else now() end;
    insert into public.admin_audit_log (actor_id, action, target, details)
    values ((select auth.uid()), 'report.status', new.id::text,
            jsonb_build_object('from', old.status, 'to', new.status, 'target_type', new.target_type, 'target_id', new.target_id));
  else
    new.resolved_by := old.resolved_by;
    new.resolved_at := old.resolved_at;
  end if;
  return new;
end $$;

create trigger content_reports_resolve before update on public.content_reports
  for each row execute function public.tg_content_reports_resolve();

-- ---------------------------------------------------------------- AI usage per assistant
create or replace function public.admin_ai_usage_by_assistant(p_days int default 7)
returns table (assistant_id text, requests bigint, tokens bigint, blocked bigint, errors bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select coalesce(u.assistant_id, 'system'), count(*),
           coalesce(sum(u.input_tokens + u.output_tokens), 0)::bigint,
           count(*) filter (where u.status in ('blocked', 'refused')),
           count(*) filter (where u.status = 'error')
    from public.ai_usage u
    where u.created_at > now() - make_interval(days => greatest(1, least(p_days, 90)))
    group by 1
    order by 2 desc;
end $$;

-- ---------------------------------------------------------------- privileges
-- Policies evaluated for anon reference it (it answers false to anyone but staff).
revoke execute on function public.is_reported_course(uuid) from public;
grant execute on function public.is_reported_course(uuid) to anon, authenticated;
revoke execute on function public.admin_ai_usage_by_assistant(int) from public, anon;
grant execute on function public.admin_ai_usage_by_assistant(int) to authenticated;
revoke execute on function public.tg_assistants_config_audit(), public.tg_subjects_audit(), public.tg_content_reports_resolve()
  from public, anon, authenticated;
