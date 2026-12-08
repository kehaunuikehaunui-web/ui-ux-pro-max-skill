-- KHN LEARN AI — Supabase database linter 0011 (function_search_path_mutable):
-- pin the search_path of the one helper that had none. It references no object,
-- so its behaviour is unchanged.
alter function public.min_account_age() set search_path = '';
