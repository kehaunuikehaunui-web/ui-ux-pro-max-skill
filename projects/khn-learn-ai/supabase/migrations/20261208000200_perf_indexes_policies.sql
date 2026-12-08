-- KHN LEARN AI — Supabase database linter, performance findings.
-- 0001 unindexed_foreign_keys: index the 15 foreign keys that had no covering index
--      (cascades on account deletion and joins no longer scan the whole child table).
-- 0006 multiple_permissive_policies: one permissive policy per table, role and action.
--      PostgreSQL ORs permissive policies together; each merged policy is that OR written
--      out, so who can read or write what does not change.

-- ---------------------------------------------------------------- foreign-key indexes
create index admin_audit_log_actor_idx on public.admin_audit_log (actor_id);
create index assistants_config_updated_by_idx on public.assistants_config (updated_by);
create index content_reports_learner_idx on public.content_reports (learner_id);
create index content_reports_reporter_idx on public.content_reports (reporter_id);
create index content_reports_resolved_by_idx on public.content_reports (resolved_by);
create index conversations_assistant_idx on public.conversations (assistant_id);
create index course_progress_course_idx on public.course_progress (course_id);
create index courses_owner_learner_idx on public.courses (owner_learner_id);
create index courses_subject_idx on public.courses (subject_id);
create index flashcard_decks_course_idx on public.flashcard_decks (course_id);
create index flashcard_decks_subject_idx on public.flashcard_decks (subject_id);
create index moderation_events_learner_idx on public.moderation_events (learner_id);
create index moderation_events_owner_idx on public.moderation_events (owner_id);
create index quiz_attempts_course_idx on public.quiz_attempts (course_id);
create index revision_sheets_course_idx on public.revision_sheets (course_id);

-- ---------------------------------------------------------------- subjects
-- subjects_read_all already lets everyone read every row: the admin policy keeps the writes only.
drop policy subjects_admin_write on public.subjects;
create policy subjects_admin_insert on public.subjects for insert to authenticated
  with check ((select public.is_admin()));
create policy subjects_admin_update on public.subjects for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy subjects_admin_delete on public.subjects for delete to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------- courses
-- insert: private course of the caller (courses_insert_private) or official course by an admin
-- (courses_insert_official)
drop policy courses_insert_private on public.courses;
drop policy courses_insert_official on public.courses;
create policy courses_insert on public.courses for insert to authenticated
  with check (
    (owner_id = (select auth.uid()) and source in ('ai', 'user')
      and (owner_learner_id is null or (select public.owns_learner(owner_learner_id))))
    or ((select public.is_admin()) and source = 'official')
  );

-- update: the owner (courses_update_owner) or staff (courses_update_staff); the courses_audit
-- trigger still limits what moderators may change
drop policy courses_update_owner on public.courses;
drop policy courses_update_staff on public.courses;
create policy courses_update on public.courses for update to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_staff()))
  with check (
    (owner_id = (select auth.uid()) and source in ('ai', 'user'))
    or (select public.is_staff())
  );

-- ---------------------------------------------------------------- lessons, questions
-- Reading stays with lessons_read / questions_read. The former "for all" write policies added
-- nothing to reading: their condition looks the course up under the caller's RLS, so a course
-- they let someone write to is a course that person can already read.
drop policy lessons_write on public.lessons;
create policy lessons_insert on public.lessons for insert to authenticated
  with check (exists (select 1 from public.courses c where c.id = course_id
              and (c.owner_id = (select auth.uid()) or (c.source = 'official' and (select public.is_admin())))));
create policy lessons_update on public.lessons for update to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id
         and (c.owner_id = (select auth.uid()) or (c.source = 'official' and (select public.is_admin())))))
  with check (exists (select 1 from public.courses c where c.id = course_id
              and (c.owner_id = (select auth.uid()) or (c.source = 'official' and (select public.is_admin())))));
create policy lessons_delete on public.lessons for delete to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id
         and (c.owner_id = (select auth.uid()) or (c.source = 'official' and (select public.is_admin())))));

drop policy questions_write on public.questions;
create policy questions_insert on public.questions for insert to authenticated
  with check (exists (select 1 from public.courses c where c.id = course_id
              and (c.owner_id = (select auth.uid()) or (c.source = 'official' and (select public.is_admin())))));
create policy questions_update on public.questions for update to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id
         and (c.owner_id = (select auth.uid()) or (c.source = 'official' and (select public.is_admin())))))
  with check (exists (select 1 from public.courses c where c.id = course_id
              and (c.owner_id = (select auth.uid()) or (c.source = 'official' and (select public.is_admin())))));
create policy questions_delete on public.questions for delete to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id
         and (c.owner_id = (select auth.uid()) or (c.source = 'official' and (select public.is_admin())))));
