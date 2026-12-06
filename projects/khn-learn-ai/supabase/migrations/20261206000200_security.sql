-- KHN LEARN AI — security: role helpers, account triggers, RLS policies, grants.
-- Principle: deny by default. Every table has RLS; privileges are granted
-- explicitly per role and per column where it matters.

-- ---------------------------------------------------------------- role helpers
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'admin');
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('admin', 'moderator'));
$$;

create or replace function public.owns_learner(p_learner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.learners l
    where l.id = p_learner and l.owner_id = (select auth.uid()) and l.deleted_at is null
  );
$$;

-- ---------------------------------------------------------------- account lifecycle
-- Minimum age to hold an account (France: digital majority 15, RGPD art. 8).
create or replace function public.min_account_age() returns int language sql immutable as $$ select 15 $$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text := left(coalesce(nullif(trim(v_meta ->> 'display_name'), ''), split_part(new.email, '@', 1), 'Apprenant'), 40);
  v_birth int := nullif(v_meta ->> 'birth_year', '')::int;
  v_locale text := case when v_meta ->> 'locale' = 'en' then 'en' else 'fr' end;
  v_age int;
  v_level text;
begin
  if v_birth is not null then
    v_age := extract(year from now())::int - v_birth;
    if v_age < public.min_account_age() then
      raise exception 'account_holder_too_young' using errcode = 'P0001';
    end if;
  end if;

  insert into public.profiles (id, display_name, birth_year, locale)
  values (new.id, v_name, v_birth, v_locale);

  if v_birth is not null then
    v_level := case
      when v_age < 18 then 'lycee'
      when v_age < 23 then 'superieur'
      else 'adulte' end;
    insert into public.learners (owner_id, kind, display_name, birth_year, level)
    values (new.id, 'self', v_name, v_birth, v_level);
  end if;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profiles: the account holder's birth year can be completed later (onboarding)
-- but must always satisfy the minimum age; it then creates the "self" learner.
create or replace function public.tg_profiles_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.birth_year is not null
     and extract(year from now())::int - new.birth_year < public.min_account_age() then
    raise exception 'account_holder_too_young' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and old.birth_year is null and new.birth_year is not null then
    insert into public.learners (owner_id, kind, display_name, birth_year, level)
    values (new.id, 'self', new.display_name, new.birth_year, 'adulte')
    on conflict do nothing;
  end if;
  return new;
end $$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.tg_profiles_guard();

-- Learners: children are minors, at most 6 per account; "self" stays unique and
-- cannot be deleted; parental controls are created for every child.
create or replace function public.tg_learners_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_children int;
begin
  if new.kind = 'child' and extract(year from now())::int - new.birth_year >= 18 then
    raise exception 'child_profile_must_be_minor' using errcode = 'P0001';
  end if;
  if new.kind = 'child' and extract(year from now())::int - new.birth_year < 3 then
    raise exception 'child_profile_too_young' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' and new.kind = 'child' then
    select count(*) into v_children from public.learners
      where owner_id = new.owner_id and kind = 'child' and deleted_at is null;
    if v_children >= 6 then
      raise exception 'too_many_child_profiles' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'UPDATE' then
    if new.owner_id <> old.owner_id or new.kind <> old.kind then
      raise exception 'immutable_learner_fields' using errcode = 'P0001';
    end if;
    if old.kind = 'self' and new.deleted_at is not null then
      raise exception 'cannot_delete_self_learner' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

create trigger learners_guard before insert or update on public.learners
  for each row execute function public.tg_learners_guard();

create or replace function public.tg_learners_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'child' then
    insert into public.parental_controls (learner_id, owner_id) values (new.id, new.owner_id)
    on conflict (learner_id) do nothing;
  end if;
  return new;
end $$;

create trigger learners_after_insert after insert on public.learners
  for each row execute function public.tg_learners_after_insert();

-- Parental controls stay attached to the learner's owner.
create or replace function public.tg_parental_controls_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id <> old.owner_id or new.learner_id <> old.learner_id then
    raise exception 'immutable_parental_fields' using errcode = 'P0001';
  end if;
  new.allowed_assistants := array(
    select distinct a from unnest(new.allowed_assistants) a
    where a in ('teacher', 'math', 'language', 'science', 'coding', 'exam', 'creator', 'voice'));
  return new;
end $$;

create trigger parental_controls_guard before update on public.parental_controls
  for each row execute function public.tg_parental_controls_guard();

-- Course audit: status changes made by staff are logged; moderators may only
-- change the status of content they don't own (publication/archiving).
create or replace function public.tg_courses_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.owner_id is distinct from (select auth.uid())
     and not (select public.is_admin())
     and (select public.is_staff())
     and (new.title, new.summary, new.subject_id, new.level, new.age_min, new.age_max, new.tags, new.source, new.owner_id, new.locale)
         is distinct from
         (old.title, old.summary, old.subject_id, old.level, old.age_min, old.age_max, old.tags, old.source, old.owner_id, old.locale) then
    raise exception 'moderators_can_only_change_status' using errcode = 'P0001';
  end if;
  if new.status is distinct from old.status then
    if new.status = 'published' and new.published_at is null then
      new.published_at := now();
    end if;
    if new.source = 'official' then
      insert into public.admin_audit_log (actor_id, action, target, details)
      values ((select auth.uid()), 'course.status', new.id::text,
              jsonb_build_object('from', old.status, 'to', new.status, 'title', new.title));
    end if;
  end if;
  if new.source = 'official' and (new.title, new.summary) is distinct from (old.title, old.summary) then
    new.version := old.version + 1;
  end if;
  return new;
end $$;

create trigger courses_audit before update on public.courses
  for each row execute function public.tg_courses_audit();

-- ---------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.learners enable row level security;
alter table public.parental_controls enable row level security;
alter table public.subjects enable row level security;
alter table public.courses enable row level security;
alter table public.lessons enable row level security;
alter table public.questions enable row level security;
alter table public.course_progress enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.xp_events enable row level security;
alter table public.learner_badges enable row level security;
alter table public.flashcard_decks enable row level security;
alter table public.flashcards enable row level security;
alter table public.revision_sheets enable row level security;
alter table public.learner_memory enable row level security;
alter table public.assistants_config enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.ai_usage enable row level security;
alter table public.moderation_events enable row level security;
alter table public.content_reports enable row level security;
alter table public.admin_audit_log enable row level security;

-- profiles
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_staff()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- learners
create policy learners_select_own on public.learners for select to authenticated
  using (owner_id = (select auth.uid()));
create policy learners_insert_child on public.learners for insert to authenticated
  with check (owner_id = (select auth.uid()) and kind = 'child');
create policy learners_update_own on public.learners for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy learners_delete_child on public.learners for delete to authenticated
  using (owner_id = (select auth.uid()) and kind = 'child');

-- parental controls: only the account holder
create policy parental_select_own on public.parental_controls for select to authenticated
  using (owner_id = (select auth.uid()));
create policy parental_update_own on public.parental_controls for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

-- subjects: public catalogue
create policy subjects_read_all on public.subjects for select to anon, authenticated using (true);
create policy subjects_admin_write on public.subjects for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- courses: published official content is public; private AI courses belong to their owner
create policy courses_read on public.courses for select to anon, authenticated
  using (
    (source = 'official' and status = 'published')
    or owner_id = (select auth.uid())
    or (select public.is_staff())
  );
create policy courses_insert_private on public.courses for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and source in ('ai', 'user')
    and (owner_learner_id is null or (select public.owns_learner(owner_learner_id)))
  );
create policy courses_insert_official on public.courses for insert to authenticated
  with check ((select public.is_admin()) and source = 'official');
create policy courses_update_owner on public.courses for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()) and source in ('ai', 'user'));
create policy courses_update_staff on public.courses for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create policy courses_delete_owner on public.courses for delete to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

-- lessons/questions follow their course's visibility (RLS on courses applies in the sub-query)
create policy lessons_read on public.lessons for select to anon, authenticated
  using (exists (select 1 from public.courses c where c.id = course_id));
create policy lessons_write on public.lessons for all to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id
                 and (c.owner_id = (select auth.uid()) or (c.source = 'official' and (select public.is_admin())))))
  with check (exists (select 1 from public.courses c where c.id = course_id
                 and (c.owner_id = (select auth.uid()) or (c.source = 'official' and (select public.is_admin())))));
create policy questions_read on public.questions for select to anon, authenticated
  using (exists (select 1 from public.courses c where c.id = course_id));
create policy questions_write on public.questions for all to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id
                 and (c.owner_id = (select auth.uid()) or (c.source = 'official' and (select public.is_admin())))))
  with check (exists (select 1 from public.courses c where c.id = course_id
                 and (c.owner_id = (select auth.uid()) or (c.source = 'official' and (select public.is_admin())))));

-- learner-owned synced data: owner of the learner only
create policy course_progress_owner on public.course_progress for all to authenticated
  using ((select public.owns_learner(learner_id))) with check ((select public.owns_learner(learner_id)));
create policy quiz_attempts_select on public.quiz_attempts for select to authenticated
  using ((select public.owns_learner(learner_id)));
create policy quiz_attempts_insert on public.quiz_attempts for insert to authenticated
  with check ((select public.owns_learner(learner_id)));
create policy xp_events_select on public.xp_events for select to authenticated
  using ((select public.owns_learner(learner_id)));
create policy xp_events_insert on public.xp_events for insert to authenticated
  with check ((select public.owns_learner(learner_id)));
create policy learner_badges_select on public.learner_badges for select to authenticated
  using ((select public.owns_learner(learner_id)));
create policy learner_badges_insert on public.learner_badges for insert to authenticated
  with check ((select public.owns_learner(learner_id)));
create policy flashcard_decks_owner on public.flashcard_decks for all to authenticated
  using ((select public.owns_learner(learner_id))) with check ((select public.owns_learner(learner_id)));
create policy flashcards_owner on public.flashcards for all to authenticated
  using ((select public.owns_learner(learner_id)))
  with check ((select public.owns_learner(learner_id))
              and exists (select 1 from public.flashcard_decks d where d.id = deck_id and d.learner_id = flashcards.learner_id));
create policy revision_sheets_owner on public.revision_sheets for all to authenticated
  using ((select public.owns_learner(learner_id))) with check ((select public.owns_learner(learner_id)));
create policy learner_memory_owner on public.learner_memory for all to authenticated
  using ((select public.owns_learner(learner_id))) with check ((select public.owns_learner(learner_id)));

-- AI data: read-only for owners; writes come from the Edge Function (service role)
create policy assistants_config_read on public.assistants_config for select to authenticated using (true);
create policy assistants_config_admin on public.assistants_config for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy conversations_read_own on public.conversations for select to authenticated
  using ((select public.owns_learner(learner_id)));
create policy conversations_delete_own on public.conversations for delete to authenticated
  using ((select public.owns_learner(learner_id)));
create policy messages_read_own on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conversation_id
                 and (select public.owns_learner(c.learner_id))));
create policy ai_usage_read on public.ai_usage for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));
create policy moderation_events_staff on public.moderation_events for select to authenticated
  using ((select public.is_staff()));

-- reports
create policy reports_insert_own on public.content_reports for insert to authenticated
  with check (reporter_id = (select auth.uid()) and status = 'open'
              and (learner_id is null or (select public.owns_learner(learner_id))));
create policy reports_read on public.content_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select public.is_staff()));
create policy reports_update_staff on public.content_reports for update to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));

create policy audit_admin_read on public.admin_audit_log for select to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------- privileges
-- Start from nothing, then grant precisely (RLS still applies on top).
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on public.subjects, public.courses, public.lessons, public.questions to anon, authenticated;

grant select on public.profiles to authenticated;
grant update (display_name, birth_year, locale) on public.profiles to authenticated;

grant select, delete on public.learners to authenticated;
grant insert (id, owner_id, kind, display_name, birth_year, level, goals, subjects, daily_goal_xp, avatar_tone, memory_enabled, onboarded)
  on public.learners to authenticated;
grant update (display_name, birth_year, level, goals, subjects, daily_goal_xp, avatar_tone, memory_enabled, onboarded, deleted_at)
  on public.learners to authenticated;

grant select on public.parental_controls to authenticated;
grant update (ai_enabled, allowed_assistants, daily_ai_messages, course_generation_enabled, image_upload_enabled, daily_minutes_limit)
  on public.parental_controls to authenticated;

grant insert, update, delete on public.subjects to authenticated;
grant insert, update, delete on public.courses, public.lessons, public.questions to authenticated;

grant select, insert, update on public.course_progress to authenticated;
grant select, insert on public.quiz_attempts, public.xp_events, public.learner_badges to authenticated;
grant select, insert, update on public.flashcard_decks, public.flashcards, public.revision_sheets, public.learner_memory to authenticated;

grant select on public.assistants_config to authenticated;
grant update (enabled, model, effort, daily_limit, updated_by) on public.assistants_config to authenticated;
grant select, delete on public.conversations to authenticated;
grant select on public.messages, public.ai_usage, public.moderation_events to authenticated;

grant select on public.content_reports to authenticated;
grant insert (target_type, target_id, reason, details, learner_id, reporter_id) on public.content_reports to authenticated;
grant update (status, resolved_by, resolved_at) on public.content_reports to authenticated;
grant select on public.admin_audit_log to authenticated;

grant execute on function public.is_admin(), public.is_staff(), public.owns_learner(uuid), public.min_account_age() to authenticated;
-- RLS policies readable by anon call is_staff()/is_admin() (they return false without a session).
grant execute on function public.is_admin(), public.is_staff() to anon;
