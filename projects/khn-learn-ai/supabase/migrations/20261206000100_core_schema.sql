-- KHN LEARN AI — core schema
-- Conventions:
--   * every table has RLS enabled (see 20261206000200_security.sql);
--   * syncable tables carry a client clock `updated_at` (last-writer-wins) and a
--     server clock `server_updated_at` (pull cursor, set by trigger);
--   * text inputs are bounded with CHECK constraints (defence in depth on top of
--     app/Edge Function validation).

-- ---------------------------------------------------------------- helpers
create or replace function public.tg_set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.tg_set_server_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.server_updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- accounts
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  birth_year int check (birth_year between 1900 and 2100),
  role text not null default 'member' check (role in ('member', 'moderator', 'admin')),
  locale text not null default 'fr' check (locale in ('fr', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.tg_set_updated_at();

create table public.learners (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('self', 'child')),
  display_name text not null check (char_length(display_name) between 1 and 40),
  birth_year int not null check (birth_year between 1900 and 2100),
  level text not null check (level in ('primaire', 'college', 'lycee', 'superieur', 'adulte')),
  goals text[] not null default '{}' check (cardinality(goals) <= 6),
  subjects text[] not null default '{}' check (cardinality(subjects) <= 8),
  daily_goal_xp int not null default 40 check (daily_goal_xp between 10 and 500),
  avatar_tone text not null default 'indigo'
    check (avatar_tone in ('indigo', 'blue', 'rose', 'teal', 'slate', 'orange', 'violet', 'red', 'green', 'amber')),
  memory_enabled boolean not null default true,
  onboarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index learners_one_self_per_owner on public.learners (owner_id) where kind = 'self';
create index learners_owner_idx on public.learners (owner_id);
create trigger learners_updated_at before update on public.learners
  for each row execute function public.tg_set_updated_at();
create trigger learners_server_updated_at before insert or update on public.learners
  for each row execute function public.tg_set_server_updated_at();

create table public.parental_controls (
  learner_id uuid primary key references public.learners (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  ai_enabled boolean not null default true,
  allowed_assistants text[] not null default array['teacher', 'math', 'language', 'science', 'coding', 'exam', 'voice'],
  daily_ai_messages int not null default 30 check (daily_ai_messages between 0 and 500),
  course_generation_enabled boolean not null default false,
  image_upload_enabled boolean not null default false,
  daily_minutes_limit int check (daily_minutes_limit between 5 and 600),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now()
);
create index parental_controls_owner_idx on public.parental_controls (owner_id);
create trigger parental_controls_updated_at before update on public.parental_controls
  for each row execute function public.tg_set_updated_at();
create trigger parental_controls_server_updated_at before insert or update on public.parental_controls
  for each row execute function public.tg_set_server_updated_at();

-- ---------------------------------------------------------------- content
create table public.subjects (
  id text primary key check (id ~ '^[a-z][a-z0-9-]{1,30}$'),
  position int not null default 0,
  icon text not null,
  tone text not null,
  name_fr text not null,
  name_en text not null
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  subject_id text not null references public.subjects (id),
  title text not null check (char_length(title) between 3 and 140),
  summary text not null default '' check (char_length(summary) <= 600),
  level text not null check (level in ('primaire', 'college', 'lycee', 'superieur', 'adulte')),
  age_min int not null check (age_min between 3 and 99),
  age_max int not null check (age_max between 3 and 120),
  locale text not null default 'fr' check (locale in ('fr', 'en')),
  duration_minutes int not null default 20 check (duration_minutes between 1 and 600),
  source text not null check (source in ('official', 'ai', 'user')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  tags text[] not null default '{}' check (cardinality(tags) <= 12),
  owner_id uuid references public.profiles (id) on delete cascade,
  owner_learner_id uuid references public.learners (id) on delete cascade,
  version int not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  constraint courses_age_range check (age_max >= age_min),
  constraint courses_owner_consistency check (
    (source = 'official' and owner_id is null and owner_learner_id is null)
    or (source <> 'official' and owner_id is not null)
  )
);
create index courses_catalogue_idx on public.courses (status, source, subject_id);
create index courses_owner_idx on public.courses (owner_id) where owner_id is not null;
create trigger courses_updated_at before update on public.courses
  for each row execute function public.tg_set_updated_at();

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  position int not null check (position >= 0),
  title text not null check (char_length(title) between 1 and 160),
  content text not null check (char_length(content) <= 60000),
  key_points text[] not null default '{}' check (cardinality(key_points) <= 12),
  duration_minutes int not null default 5 check (duration_minutes between 1 and 240),
  unique (course_id, position) deferrable initially deferred
);
create index lessons_course_idx on public.lessons (course_id);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  lesson_id uuid references public.lessons (id) on delete set null,
  position int not null check (position >= 0),
  type text not null check (type in ('single_choice', 'multiple_choice', 'true_false', 'short_text', 'numeric')),
  prompt text not null check (char_length(prompt) between 1 and 2000),
  choices jsonb not null default '[]' check (jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) <= 8),
  answer jsonb not null check (jsonb_typeof(answer) = 'object'),
  explanation text not null default '' check (char_length(explanation) <= 4000),
  difficulty smallint not null default 2 check (difficulty between 1 and 3),
  constraint questions_answer_kind check (answer ->> 'kind' = type)
);
create index questions_course_idx on public.questions (course_id);
create index questions_lesson_idx on public.questions (lesson_id);

-- ---------------------------------------------------------------- learning data (synced)
create table public.course_progress (
  learner_id uuid not null references public.learners (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  completed_lessons uuid[] not null default '{}',
  last_lesson_id uuid,
  best_quiz_percent int check (best_quiz_percent between 0 and 100),
  completed_at timestamptz,
  updated_at timestamptz not null,
  server_updated_at timestamptz not null default now(),
  primary key (learner_id, course_id)
);
create trigger course_progress_server_updated_at before insert or update on public.course_progress
  for each row execute function public.tg_set_server_updated_at();

create table public.quiz_attempts (
  id uuid primary key,
  learner_id uuid not null references public.learners (id) on delete cascade,
  course_id uuid references public.courses (id) on delete set null,
  mode text not null check (mode in ('lesson', 'course', 'smart', 'exam', 'generated')),
  title text check (char_length(title) <= 160),
  score numeric(7, 2) not null check (score >= 0),
  max_score numeric(7, 2) not null check (max_score >= 0),
  percent int not null check (percent between 0 and 100),
  outcomes jsonb not null default '[]' check (jsonb_typeof(outcomes) = 'array' and jsonb_array_length(outcomes) <= 200),
  duration_seconds int not null default 0 check (duration_seconds between 0 and 86400),
  completed_at timestamptz not null,
  server_updated_at timestamptz not null default now(),
  constraint quiz_attempts_score_range check (score <= max_score)
);
create index quiz_attempts_learner_idx on public.quiz_attempts (learner_id, completed_at desc);
create trigger quiz_attempts_server_updated_at before insert or update on public.quiz_attempts
  for each row execute function public.tg_set_server_updated_at();

create table public.xp_events (
  id uuid primary key,
  learner_id uuid not null references public.learners (id) on delete cascade,
  amount int not null check (amount between 0 and 200),
  reason text not null check (reason in ('lesson', 'quiz', 'flashcards', 'exam', 'daily_goal', 'course', 'ai_course')),
  ref_id text check (char_length(ref_id) <= 80),
  day date not null,
  created_at timestamptz not null,
  server_updated_at timestamptz not null default now()
);
create index xp_events_learner_idx on public.xp_events (learner_id, day);
create trigger xp_events_server_updated_at before insert or update on public.xp_events
  for each row execute function public.tg_set_server_updated_at();

create table public.learner_badges (
  learner_id uuid not null references public.learners (id) on delete cascade,
  badge_id text not null check (badge_id in (
    'first_lesson', 'first_quiz', 'perfect_quiz', 'streak_3', 'streak_7', 'streak_30',
    'xp_1000', 'flashcards_50', 'course_completed', 'explorer')),
  earned_at timestamptz not null,
  server_updated_at timestamptz not null default now(),
  primary key (learner_id, badge_id)
);
create trigger learner_badges_server_updated_at before insert or update on public.learner_badges
  for each row execute function public.tg_set_server_updated_at();

create table public.flashcard_decks (
  id uuid primary key,
  learner_id uuid not null references public.learners (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  subject_id text references public.subjects (id),
  course_id uuid references public.courses (id) on delete set null,
  source text not null check (source in ('ai', 'user', 'course')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now()
);
create index flashcard_decks_learner_idx on public.flashcard_decks (learner_id);
create trigger flashcard_decks_server_updated_at before insert or update on public.flashcard_decks
  for each row execute function public.tg_set_server_updated_at();

create table public.flashcards (
  id uuid primary key,
  deck_id uuid not null references public.flashcard_decks (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  front text not null check (char_length(front) between 1 and 500),
  back text not null check (char_length(back) between 1 and 1000),
  ease numeric(4, 2) not null default 2.5 check (ease between 1.3 and 6),
  interval_days int not null default 0 check (interval_days between 0 and 365),
  repetitions int not null default 0 check (repetitions >= 0),
  lapses int not null default 0 check (lapses >= 0),
  review_count int not null default 0 check (review_count >= 0),
  due_at timestamptz not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now()
);
create index flashcards_deck_idx on public.flashcards (deck_id);
create index flashcards_learner_due_idx on public.flashcards (learner_id, due_at);
create trigger flashcards_server_updated_at before insert or update on public.flashcards
  for each row execute function public.tg_set_server_updated_at();

create table public.revision_sheets (
  id uuid primary key,
  learner_id uuid not null references public.learners (id) on delete cascade,
  course_id uuid references public.courses (id) on delete set null,
  title text not null check (char_length(title) between 1 and 160),
  content text not null check (char_length(content) <= 40000),
  source text not null check (source in ('ai', 'user')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now()
);
create index revision_sheets_learner_idx on public.revision_sheets (learner_id);
create trigger revision_sheets_server_updated_at before insert or update on public.revision_sheets
  for each row execute function public.tg_set_server_updated_at();

-- "Controlled pedagogical memory": short, visible, editable, deletable facts.
create table public.learner_memory (
  id uuid primary key,
  learner_id uuid not null references public.learners (id) on delete cascade,
  kind text not null check (kind in ('strength', 'difficulty', 'preference', 'goal', 'note')),
  content text not null check (char_length(content) between 2 and 280),
  source text not null check (source in ('ai', 'user', 'system')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  server_updated_at timestamptz not null default now()
);
create index learner_memory_learner_idx on public.learner_memory (learner_id);
create trigger learner_memory_server_updated_at before insert or update on public.learner_memory
  for each row execute function public.tg_set_server_updated_at();

-- ---------------------------------------------------------------- AI (written by the Edge Function only)
create table public.assistants_config (
  id text primary key check (id in ('teacher', 'math', 'language', 'science', 'coding', 'exam', 'creator', 'voice')),
  enabled boolean not null default true,
  model text not null default 'claude-opus-5-5' check (model ~ '^claude-[a-z0-9.-]{3,60}$'),
  effort text not null default 'low' check (effort in ('low', 'medium', 'high')),
  daily_limit int not null default 100 check (daily_limit between 0 and 5000),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
create trigger assistants_config_updated_at before update on public.assistants_config
  for each row execute function public.tg_set_updated_at();

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners (id) on delete cascade,
  assistant_id text not null references public.assistants_config (id),
  title text not null default '' check (char_length(title) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index conversations_learner_idx on public.conversations (learner_id, updated_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 60000),
  attachments jsonb not null default '[]' check (jsonb_typeof(attachments) = 'array'),
  moderated boolean not null default false,
  model text,
  created_at timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);

create table public.ai_usage (
  id bigint generated always as identity primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  learner_id uuid references public.learners (id) on delete set null,
  action text not null,
  assistant_id text,
  model text,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  status text not null default 'ok' check (status in ('ok', 'blocked', 'refused', 'error')),
  created_at timestamptz not null default now()
);
create index ai_usage_learner_day_idx on public.ai_usage (learner_id, created_at);
create index ai_usage_owner_idx on public.ai_usage (owner_id, created_at);

create table public.moderation_events (
  id bigint generated always as identity primary key,
  owner_id uuid references public.profiles (id) on delete cascade,
  learner_id uuid references public.learners (id) on delete set null,
  stage text not null check (stage in ('input', 'output')),
  category text not null,
  action text not null check (action in ('blocked', 'replaced', 'flagged')),
  excerpt text check (char_length(excerpt) <= 200),
  created_at timestamptz not null default now()
);
create index moderation_events_created_idx on public.moderation_events (created_at desc);

-- ---------------------------------------------------------------- moderation & admin
create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  learner_id uuid references public.learners (id) on delete set null,
  target_type text not null check (target_type in ('course', 'lesson', 'question', 'message')),
  target_id uuid not null,
  reason text not null check (reason in ('incorrect', 'inappropriate', 'harmful', 'other')),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz
);
create index content_reports_status_idx on public.content_reports (status, created_at desc);

create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
