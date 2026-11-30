begin;
-- Progression and scoring rules, version 2 (approved by the product owner on 2026-11-26).
--
-- What changes (see docs/redesign/XP.md for the player-facing rules and src/progression.ts for the same numbers):
--   1. Level curve: level n -> n + 1 needs 40·n + 10 XP (50, 90, 130, …), max level 100.
--      private.level_for_xp() replaces "1 + xp / 500" in the leaderboard and achievements.
--   2. Quiz XP is lower and explained item by item (was 20 + 10 per correct answer):
--      +2/+3/+4/+5 per correct answer by question difficulty, +5 finished round (>= 1 correct),
--      +1 per 5 answers in a row (max +5), +10 perfect round (>= 10 answers, all correct). Practice: 0.
--   3. Flags, Capitals, Recall and Category Elimination award XP for ranked completed rounds
--      (AFTER UPDATE triggers on the session tables, so every completion path is covered exactly once).
--   4. Daily challenge bonus: +15 once per day, +2 per streak day after the first (max +20).
--   5. Repeat rule (Quiz, Flags, Capitals, Recall): the 1st–3rd XP-earning round of the same set on a UTC day
--      earns 100 %, the 4th–6th 50 %, every further one 25 % (rounded down).
--   6. Stored XP is kept as it is (no data rewrite); levels are recomputed from it with the new curve.
--      Leaderboard ordering is unchanged: it still sorts by XP.
--   7. public.xp_events becomes the ledger for every source: new columns source / set_key / details,
--      primary key (source, session_id) instead of session_id, and no foreign key to quiz sessions.
--   8. Results views return xpGained / xpDetails; arena_daily_status returns the bonus; arena_xp_rules() returns
--      the server's curve so the backend test can compare it with the app.
-- Idempotency: every award goes through private.award_xp(), keyed by (source, session_id) with
-- "on conflict do nothing"; profiles.xp only grows when the ledger row was inserted.

-- ===========================================================================
-- 1. Level curve
-- ===========================================================================
-- XP needed to go from level p_level to p_level + 1. Constants are pinned by src/progression.test.ts.
create or replace function private.xp_level_step(p_level integer)
returns integer
language sql
immutable
set search_path = ''
as $function$
  select case when coalesce(p_level, 1) >= 100 then 0
    else 40 * greatest(coalesce(p_level, 1), 1) + 10 end;
$function$;

-- Total XP needed to reach p_level from zero (10·(L − 1)(2L + 1)).
create or replace function private.xp_total_for_level(p_level integer)
returns bigint
language sql
immutable
set search_path = ''
as $function$
  select coalesce(sum(private.xp_level_step(step.level)), 0)::bigint
  from generate_series(1, least(greatest(coalesce(p_level, 1), 1), 100) - 1) as step(level);
$function$;

-- Level for a total XP amount: 1 + the number of levels whose next total is already reached.
create or replace function private.level_for_xp(p_xp bigint)
returns integer
language sql
immutable
set search_path = ''
as $function$
  select (1 + count(*))::integer
  from (
    select sum(private.xp_level_step(step.level)) over (order by step.level) as total_next
    from generate_series(1, 99) as step(level)
  ) as levels
  where levels.total_next <= greatest(coalesce(p_xp, 0), 0);
$function$;

-- ===========================================================================
-- 2. XP ledger for every source
-- ===========================================================================
alter table public.xp_events
  add column if not exists source text not null default 'quiz',
  add column if not exists set_key text,
  add column if not exists details jsonb;
alter table public.xp_events drop constraint if exists xp_events_source_check;
alter table public.xp_events add constraint xp_events_source_check
  check (source in ('quiz', 'daily', 'flags', 'capitals', 'recall', 'elimination'));

-- The old primary key (session_id) and the foreign key to private.game_sessions only fit quiz rounds.
do $migration$
declare
  v_constraint record;
begin
  for v_constraint in
    select con.conname
    from pg_catalog.pg_constraint as con
    where con.conrelid = 'public.xp_events'::regclass
      and (con.contype = 'p' or (con.contype = 'f' and con.confrelid = 'private.game_sessions'::regclass))
  loop
    execute format('alter table public.xp_events drop constraint %I', v_constraint.conname);
  end loop;
end;
$migration$;
alter table public.xp_events add constraint xp_events_pkey primary key (source, session_id);
create index if not exists xp_events_repeat on public.xp_events (user_id, source, set_key, created_at desc);
create index if not exists xp_events_session on public.xp_events (session_id);

-- Share of a round's XP after p_prior XP-earning rounds of the same set earlier that UTC day.
create or replace function private.xp_repeat_percent(p_prior integer)
returns integer
language sql
immutable
set search_path = ''
as $function$
  select case when coalesce(p_prior, 0) < 3 then 100 when p_prior < 6 then 50 else 25 end;
$function$;

-- Daily challenge bonus for a streak of p_streak days (today included).
create or replace function private.daily_bonus_xp(p_streak integer)
returns integer
language sql
immutable
set search_path = ''
as $function$
  select 15 + least(20, 2 * greatest(coalesce(p_streak, 1) - 1, 0));
$function$;

-- Keeps only items with XP > 0; xp_total adds them up.
create or replace function private.xp_items(p_items jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $function$
  select coalesce(jsonb_agg(item.value order by item.ordinality), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality as item(value, ordinality)
  where coalesce((item.value ->> 'xp')::integer, 0) > 0;
$function$;

create or replace function private.xp_total(p_items jsonb)
returns integer
language sql
immutable
set search_path = ''
as $function$
  select coalesce(sum((item.value ->> 'xp')::integer), 0)::integer
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) as item(value);
$function$;

-- The only place that writes XP. Exactly once per (source, session): a retry returns the stored amount.
create or replace function private.award_xp(
  p_user uuid, p_source text, p_session uuid, p_set_key text, p_items jsonb, p_repeat boolean, p_extra jsonb default '{}'::jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_items jsonb := private.xp_items(p_items);
  v_base integer;
  v_existing integer;
  v_prior integer := 0;
  v_percent integer := 100;
  v_amount integer;
  v_inserted integer;
begin
  select event.amount into v_existing from public.xp_events as event
  where event.source = p_source and event.session_id = p_session;
  if found then return v_existing; end if;
  v_base := private.xp_total(v_items);
  if v_base <= 0 then return 0; end if;

  -- Same lock order as private.require_user(): award checks for one player never interleave.
  perform 1 from public.profiles as profile where profile.id = p_user for update;
  if p_repeat then
    select count(*)::integer into v_prior
    from public.xp_events as event
    where event.user_id = p_user and event.source = p_source and event.set_key = p_set_key
      and event.created_at >= (private.daily_today()::timestamp at time zone 'utc');
    v_percent := private.xp_repeat_percent(v_prior);
  end if;
  v_amount := (v_base * v_percent) / 100;
  if v_amount <= 0 then return 0; end if;

  insert into public.xp_events (session_id, user_id, amount, source, set_key, details)
  values (p_session, p_user, v_amount, p_source, p_set_key,
    coalesce(p_extra, '{}'::jsonb) || jsonb_build_object('items', v_items, 'base', v_base,
      'repeatPercent', v_percent, 'roundsToday', v_prior, 'rulesVersion', 2))
  on conflict (source, session_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 1 then
    update public.profiles set xp = xp + v_amount where id = p_user;
    return v_amount;
  end if;
  return coalesce((select event.amount from public.xp_events as event
    where event.source = p_source and event.session_id = p_session), 0);
end;
$function$;

-- XP awarded to one session, for the results views: { xpGained, xpDetails: { <source>: details + xp } }.
create or replace function private.xp_info(p_sources text[], p_session uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'xpGained', coalesce(sum(event.amount), 0)::integer,
    'xpDetails', coalesce(jsonb_object_agg(event.source, coalesce(event.details, '{}'::jsonb)
      || jsonb_build_object('xp', event.amount)) filter (where event.source is not null), '{}'::jsonb))
  from public.xp_events as event
  where event.session_id = p_session and event.source = any(p_sources);
$function$;

-- ===========================================================================
-- 3. Quiz rounds and the daily challenge
-- ===========================================================================
create or replace function private.quiz_xp_items(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_session private.game_sessions%rowtype;
  v_answered integer;
  v_correct integer;
  v_points integer;
begin
  select * into v_session from private.game_sessions as session where session.id = p_session_id;
  if not found or v_session.mode = 'practice' then return '[]'::jsonb; end if;
  select count(*)::integer, (count(*) filter (where answer.correct))::integer,
      coalesce(sum(case when answer.correct then
        case snapshot.difficulty when 'easy' then 2 when 'medium' then 3 when 'hard' then 4 else 5 end
      else 0 end), 0)::integer
    into v_answered, v_correct, v_points
  from private.answer_submissions as answer
  join private.session_questions as snapshot
    on snapshot.session_id = answer.session_id and snapshot.question_id = answer.question_id
  where answer.session_id = p_session_id;
  if v_answered = 0 then return '[]'::jsonb; end if;
  return jsonb_build_array(
    jsonb_build_object('rule', 'quiz.correct', 'xp', v_points, 'count', v_correct),
    jsonb_build_object('rule', 'quiz.round', 'xp', case when v_correct > 0 then 5 else 0 end),
    jsonb_build_object('rule', 'quiz.streak', 'xp', least(5, v_session.best_streak / 5)),
    jsonb_build_object('rule', 'quiz.perfect', 'xp', case when v_answered >= 10 and v_correct = v_answered then 10 else 0 end));
end;
$function$;

-- Same as 20250101000000_arena.sql, with the new XP rules and the daily bonus.
create or replace function private.complete(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_session private.game_sessions;
  v_awarded integer;
  v_streak integer;
  v_bonus integer;
begin
  select session.*
  into v_session
  from private.game_sessions as session
  where session.id = p_id
  for update;

  if not found then
    raise exception 'SESSION_NOT_FOUND';
  end if;

  if v_session.state in ('completed', 'abandoned') then
    return;
  end if;

  update private.game_sessions
  set
    state = 'completed',
    completed_at = clock_timestamp(),
    current_question = null,
    xp = 0,
    version = version + 1
  where id = p_id;

  -- A set is mode + difficulty + topics + country + length; every daily challenge is its own set.
  v_awarded := private.award_xp(
    v_session.user_id, 'quiz', p_id,
    case when v_session.daily_date is not null then 'daily:' || v_session.daily_date::text
      else concat_ws('|', v_session.mode, v_session.difficulty,
        coalesce((select string_agg(category.value, ',' order by category.value)
          from unnest(v_session.session_categories) as category(value)), '*'),
        coalesce(v_session.session_country, '*'), coalesce(v_session.session_question_count::text, '*')) end,
    private.quiz_xp_items(p_id),
    v_session.daily_date is null);
  update private.game_sessions set xp = v_awarded where id = p_id;

  if v_session.daily_date is not null and exists (
    select 1 from private.answer_submissions as answer where answer.session_id = p_id
  ) then
    v_streak := greatest(1, coalesce((private.daily_streaks(v_session.user_id, v_session.daily_date) ->> 'current')::integer, 1));
    v_bonus := private.daily_bonus_xp(v_streak);
    perform private.award_xp(v_session.user_id, 'daily', p_id, 'daily',
      jsonb_build_array(
        jsonb_build_object('rule', 'daily.complete', 'xp', 15),
        jsonb_build_object('rule', 'daily.streak', 'xp', v_bonus - 15, 'count', v_streak)),
      false,
      jsonb_build_object('streak', v_streak, 'day', v_session.daily_date));
  end if;

  insert into public.player_category_stats as stats (
    user_id,
    subcategory,
    mode,
    correct,
    incorrect
  )
  select
    v_session.user_id,
    snapshot.subcategory,
    v_session.mode,
    (count(*) filter (where answer.correct))::integer,
    (count(*) filter (where not answer.correct))::integer
  from private.answer_submissions as answer
  join private.session_questions as snapshot
    on snapshot.session_id = answer.session_id
   and snapshot.question_id = answer.question_id
  where answer.session_id = p_id
  group by snapshot.subcategory
  on conflict (user_id, subcategory, mode)
  do update set
    correct = stats.correct + excluded.correct,
    incorrect = stats.incorrect + excluded.incorrect;
end;
$function$;

-- Quiz views (play, feedback, results, daily) also report the XP of a finished round.
alter function private.view(uuid) rename to view_core;
create or replace function private.view(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return private.view_core(p_id) || private.xp_info(array['quiz', 'daily'], p_id);
end;
$function$;

alter function public.arena_daily_status() set schema private;
alter function private.arena_daily_status() rename to daily_status_core;
create or replace function public.arena_daily_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_status jsonb;
  v_session uuid;
  v_current integer;
  v_done boolean;
begin
  perform private.require_user();
  v_status := private.daily_status_core();
  v_session := (v_status ->> 'sessionId')::uuid;
  v_current := coalesce((v_status -> 'streak' ->> 'current')::integer, 0);
  v_done := v_status ->> 'state' = 'completed';
  return v_status || jsonb_build_object('xp', jsonb_build_object(
    'quiz', (select event.amount from public.xp_events as event where event.source = 'quiz' and event.session_id = v_session),
    'bonus', (select event.amount from public.xp_events as event where event.source = 'daily' and event.session_id = v_session),
    -- Bonus for finishing today's challenge with the streak it would then have.
    'bonusIfCompleted', private.daily_bonus_xp(case when v_done then greatest(v_current, 1) else v_current + 1 end)));
end;
$function$;

-- ===========================================================================
-- 4. Flags, Capitals, Recall and Category Elimination
-- ===========================================================================
-- Each completed ranked round is scored once, right when its state becomes 'completed', whichever RPC did it
-- (answer, next, skip, time up, give up, lazy expiry). Abandoned rounds and practice samples earn nothing.

create or replace function private.xp_flags_completed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_right integer;
begin
  if new.sample_size is not null then return null; end if;
  select count(*)::integer into v_right from private.flags_session_entries as entry
  where entry.session_id = new.id and entry.outcome = 'correct' and not entry.hint_used;
  perform private.award_xp(new.user_id, 'flags', new.id, new.pool_signature, jsonb_build_array(
    jsonb_build_object('rule', 'flags.correct', 'xp', v_right, 'count', v_right),
    jsonb_build_object('rule', 'flags.perfect', 'xp',
      case when new.pool_count >= 10 and new.correct_count = new.pool_count and new.hints_used = 0 then 10 else 0 end)), true);
  return null;
end;
$function$;
drop trigger if exists flags_sessions_award_xp on private.flags_sessions;
create trigger flags_sessions_award_xp
  after update of state on private.flags_sessions
  for each row when (new.state = 'completed' and old.state is distinct from 'completed')
  execute function private.xp_flags_completed();

create or replace function private.xp_capitals_completed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_right integer;
begin
  if new.sample_size is not null then return null; end if;
  select count(*)::integer into v_right from private.capital_session_entries as entry
  where entry.session_id = new.id and entry.outcome = 'correct';
  perform private.award_xp(new.user_id, 'capitals', new.id, new.direction || ':' || new.pool_signature, jsonb_build_array(
    jsonb_build_object('rule', 'capitals.correct', 'xp', 2 * v_right, 'count', v_right),
    jsonb_build_object('rule', 'capitals.perfect', 'xp',
      case when new.pool_count >= 10 and v_right = new.pool_count then 10 else 0 end)), true);
  return null;
end;
$function$;
drop trigger if exists capital_sessions_award_xp on private.capital_sessions;
create trigger capital_sessions_award_xp
  after update of state on private.capital_sessions
  for each row when (new.state = 'completed' and old.state is distinct from 'completed')
  execute function private.xp_capitals_completed();

create or replace function private.xp_recall_completed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.pool_signature is null then return null; end if;
  perform private.award_xp(new.user_id, 'recall', new.id, new.pool_signature, jsonb_build_array(
    jsonb_build_object('rule', 'recall.found', 'xp', new.found_count, 'count', new.found_count),
    jsonb_build_object('rule', 'recall.perfect', 'xp',
      case when new.total >= 10 and new.found_count = new.total then 10 else 0 end)), true);
  return null;
end;
$function$;
drop trigger if exists recall_sessions_award_xp on private.recall_sessions;
create trigger recall_sessions_award_xp
  after update of state on private.recall_sessions
  for each row when (new.state = 'completed' and old.state is distinct from 'completed')
  execute function private.xp_recall_completed();

create or replace function private.xp_elimination_completed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_difficulty text;
  v_steps integer;
begin
  -- Hinted rounds are unranked; each puzzle pays XP only once.
  if jsonb_array_length(coalesce(new.hints, '[]'::jsonb)) > 0 then return null; end if;
  if exists (select 1 from public.xp_events as event
      where event.user_id = new.user_id and event.source = 'elimination' and event.set_key = new.puzzle_id) then
    return null;
  end if;
  select puzzle.difficulty into v_difficulty from private.elimination_puzzles as puzzle where puzzle.id = new.puzzle_id;
  v_steps := private.elim_solved(new.progress);
  perform private.award_xp(new.user_id, 'elimination', new.id, new.puzzle_id, jsonb_build_array(
    jsonb_build_object('rule', 'elimination.step', 'xp', v_steps, 'count', v_steps),
    jsonb_build_object('rule', 'elimination.solved', 'xp', case when new.end_reason = 'all_solved' then
      case v_difficulty when 'easy' then 10 when 'medium' then 15 else 20 end else 0 end)), false);
  return null;
end;
$function$;
drop trigger if exists elimination_sessions_award_xp on private.elimination_sessions;
create trigger elimination_sessions_award_xp
  after update of state on private.elimination_sessions
  for each row when (new.state = 'completed' and old.state is distinct from 'completed')
  execute function private.xp_elimination_completed();

-- Views: the same output as before plus xpGained / xpDetails.
create or replace function private.flags_view(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return private.flags_view_core(p_session_id) || coalesce((
    select jsonb_build_object('scope', session.scope, 'timeLimitSeconds', session.time_limit_seconds,
      'deadlineAt', session.deadline_at, 'sampleSize', session.sample_size,
      'selectedCount', cardinality(session.selected_codes), 'selectedCodes', to_jsonb(session.selected_codes),
      'ranked', session.sample_size is null)
    from private.flags_sessions as session where session.id = p_session_id), '{}'::jsonb)
    || private.xp_info(array['flags'], p_session_id);
end;
$function$;

create or replace function private.capitals_view(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return (private.capitals_view_core(p_session_id) - 'vocabulary') || jsonb_build_object('vocabulary', '[]'::jsonb)
    || coalesce((
      select jsonb_build_object('scope', session.scope, 'timeLimitSeconds', session.time_limit_seconds,
        'deadlineAt', session.deadline_at, 'sampleSize', session.sample_size, 'ranked', session.sample_size is null)
      from private.capital_sessions as session where session.id = p_session_id), '{}'::jsonb)
    || private.xp_info(array['capitals'], p_session_id);
end;
$function$;

alter function private.recall_view(uuid) rename to recall_view_core;
create or replace function private.recall_view(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_view jsonb := private.recall_view_core(p_session_id);
begin
  if v_view is null then return null; end if;
  return v_view || private.xp_info(array['recall'], p_session_id);
end;
$function$;

alter function private.elim_view(uuid) rename to elim_view_core;
create or replace function private.elim_view(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  return private.elim_view_core(p_id) || private.xp_info(array['elimination'], p_id);
end;
$function$;

-- ===========================================================================
-- 5. The server's curve, for the explanation page and the backend test
-- ===========================================================================
create or replace function public.arena_xp_rules(p_probe bigint[] default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform private.require_user();
  perform private.rate('xp_rules', 30);
  if cardinality(p_probe) > 200 then raise exception 'INVALID_XP_PROBE'; end if;
  return jsonb_build_object(
    'rulesVersion', 2,
    'maxLevel', 100,
    'levels', (select jsonb_agg(jsonb_build_object('level', level.n, 'step', private.xp_level_step(level.n),
        'total', private.xp_total_for_level(level.n)) order by level.n) from generate_series(1, 100) as level(n)),
    'repeatPercent', jsonb_build_array(private.xp_repeat_percent(0), private.xp_repeat_percent(3), private.xp_repeat_percent(6)),
    'dailyBonus', (select jsonb_agg(private.daily_bonus_xp(day.n) order by day.n) from generate_series(1, 12) as day(n)),
    'probes', coalesce((select jsonb_agg(jsonb_build_object('xp', probe.xp, 'level', private.level_for_xp(probe.xp)) order by probe.ordinality)
      from unnest(p_probe) with ordinality as probe(xp, ordinality)), '[]'::jsonb));
end;
$function$;

-- ===========================================================================
-- 6. Levels in the leaderboard and achievements use the new curve
-- ===========================================================================
-- Copies of 20261123215612_leaderboard_details.sql and 20261123221757_achievements_v2.sql; the only change in each
-- is "1 + xp / 500" -> private.level_for_xp(xp). Ordering is unchanged (by XP).
create or replace function public.arena_leaderboard(p_period text default 'all')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := private.require_user();
  v_since timestamptz;
  v_today date := private.daily_today();
begin
  if p_period is null or p_period not in ('all', 'week') then raise exception 'INVALID_LEADERBOARD_PERIOD'; end if;
  perform private.rate('leaderboard', 60);
  v_since := case when p_period = 'week' then clock_timestamp() - interval '7 days' end;

  return (
    with stats as (
      select game.user_id,
        count(*) filter (where game.state = 'completed') as games,
        coalesce(sum(game.correct) filter (where game.state = 'completed' and game.mode <> 'practice'), 0) as correct,
        coalesce(sum(game.incorrect) filter (where game.state = 'completed' and game.mode <> 'practice'), 0) as incorrect,
        coalesce(max(game.best_streak), 0) as best_streak,
        max(game.completed_at) as last_played
      from private.game_sessions as game
      group by game.user_id
    ), period_xp as (
      select event.user_id, sum(event.amount)::integer as xp
      from public.xp_events as event
      where v_since is not null and event.created_at >= v_since
      group by event.user_id
    ), players as materialized (
      select profile.id, profile.username, profile.avatar, profile.xp, profile.created_at,
        case when v_since is null then profile.xp else coalesce(period_xp.xp, 0) end as points,
        coalesce(stats.games, 0) as games, coalesce(stats.correct, 0) as correct,
        coalesce(stats.incorrect, 0) as incorrect, coalesce(stats.best_streak, 0) as best_streak,
        stats.last_played
      from public.profiles as profile
      left join stats on stats.user_id = profile.id
      left join period_xp on period_xp.user_id = profile.id
      where profile.username_confirmed
    ), ordered as materialized (
      select players.id, players.points,
        row_number() over (order by players.points desc, players.xp desc, players.created_at asc,
          lower(players.username), players.id) as player_rank
      from players
      where players.points > 0
    ), shown as (
      select players.*, ordered.player_rank
      from players
      left join ordered on ordered.id = players.id
      where ordered.player_rank <= 25 or players.id = v_uid
    ), entries as (
      select shown.id, shown.player_rank, jsonb_build_object(
        'rank', shown.player_rank, 'username', shown.username, 'avatar', shown.avatar,
        'xp', shown.xp, 'points', shown.points, 'level', private.level_for_xp(shown.xp),
        'games', shown.games,
        'accuracy', case when shown.correct + shown.incorrect > 0
          then round(100.0 * shown.correct / (shown.correct + shown.incorrect))::integer end,
        'bestStreak', shown.best_streak,
        'dailyStreak', coalesce((private.daily_streaks(shown.id, v_today) ->> 'current')::integer, 0),
        'lastPlayedAt', shown.last_played,
        'isYou', shown.id = v_uid
      ) as entry
      from shown
    )
    select jsonb_build_object(
      'period', p_period,
      'totalPlayers', (select count(*) from ordered),
      'currentRank', (select ordered.player_rank from ordered where ordered.id = v_uid),
      'players', coalesce((select jsonb_agg(entries.entry order by entries.player_rank) from entries where entries.player_rank <= 25), '[]'::jsonb),
      'you', (select entries.entry from entries where entries.id = v_uid),
      'ahead', (
        select jsonb_build_object('rank', above.player_rank, 'username', profile.username, 'gap', above.points - me.points + 1)
        from ordered as me
        join ordered as above on above.player_rank = me.player_rank - 1
        join public.profiles as profile on profile.id = above.id
        where me.id = v_uid
      )
    )
  );
end;
$function$;

create or replace function public.arena_achievements()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := private.require_user();
  v_today date := private.daily_today();
  v_games integer; v_perfect integer; v_lightning integer; v_streak integer; v_endless integer; v_timed integer;
  v_answered integer; v_correct integer; v_accuracy numeric;
  v_level integer;
  v_daily_days integer; v_daily_best integer; v_daily_perfect integer; v_daily_wins integer;
  v_flags integer; v_flags_total integer; v_flags_perfect integer;
  v_capitals integer; v_capitals_un integer; v_capitals_un_total integer; v_capitals_perfect integer;
  v_region integer; v_regions integer; v_regions_total integer; v_world integer; v_speed_world integer;
  v_capital_world integer; v_everything integer; v_polyglot integer; v_cleared integer;
begin
  perform private.rate('achievements', 60);

  -- Quiz games
  select count(*),
      count(*) filter (where game.mode = 'classic' and game.correct = 10 and game.incorrect = 0),
      count(*) filter (where game.mode = 'classic' and game.correct = 10 and game.incorrect = 0 and game.response_ms <= 30000),
      coalesce(max(game.best_streak), 0),
      coalesce(max(game.correct) filter (where game.mode = 'endless'), 0),
      coalesce(max(game.correct) filter (where game.mode = 'timed'), 0),
      coalesce(sum(game.correct + game.incorrect) filter (where game.mode <> 'practice'), 0),
      coalesce(sum(game.correct) filter (where game.mode <> 'practice'), 0),
      count(*) filter (where game.daily_date is not null and game.correct = 10)
    into v_games, v_perfect, v_lightning, v_streak, v_endless, v_timed, v_answered, v_correct, v_daily_perfect
    from private.game_sessions as game where game.user_id = v_uid and game.state = 'completed';
  v_accuracy := case when v_answered > 0 then 100.0 * v_correct / v_answered else 0 end;
  select private.level_for_xp(profile.xp) into v_level from public.profiles as profile where profile.id = v_uid;

  -- Daily challenge
  v_daily_best := coalesce((private.daily_streaks(v_uid, v_today) ->> 'best')::integer, 0);
  select count(distinct game.daily_date) into v_daily_days
    from private.game_sessions as game
    where game.user_id = v_uid and game.daily_date is not null and game.state = 'completed';
  select count(*) into v_daily_wins from (
    select game.daily_date, game.user_id,
      rank() over (partition by game.daily_date order by game.score desc) as day_rank
    from private.game_sessions as game
    where game.daily_date is not null and game.daily_date < v_today and game.state = 'completed'
  ) as ranked where ranked.user_id = v_uid and ranked.day_rank = 1;

  -- Flags
  select count(distinct entry.country_code) into v_flags
    from private.flags_session_entries as entry join private.flags_sessions as round on round.id = entry.session_id
    where round.user_id = v_uid and entry.outcome = 'correct';
  select count(*) into v_flags_total from private.countries as country where country.flag_svg_url is not null;
  select count(*) into v_flags_perfect from private.flags_sessions as round
    where round.user_id = v_uid and round.state = 'completed' and round.region is null and round.sample_size is null
      and round.pool_tier = 'all' and coalesce(cardinality(round.selected_codes), 0) = 0
      and round.incorrect_count = 0 and round.skipped_count = 0 and round.hints_used = 0
      and round.correct_count = round.pool_count;

  -- Capitals (Capitals game plus capitals typed in Recall)
  with named as (
    select entry.country_code as code from private.capital_session_entries as entry
      join private.capital_sessions as round on round.id = entry.session_id
      where round.user_id = v_uid and entry.outcome = 'correct' and round.direction = 'country_to_capital'
    union
    select entry.country_code from private.recall_session_entries as entry
      join private.recall_sessions as round on round.id = entry.session_id
      where round.user_id = v_uid and round.kind = 'capitals' and entry.found_at is not null
  )
  select count(*), count(*) filter (where exists (
      select 1 from private.countries as country where country.code = named.code and country.membership_un))
    into v_capitals, v_capitals_un from named;
  select count(*) into v_capitals_un_total from private.recall_catalog() as catalog
    where catalog.un and jsonb_array_length(catalog.capital_names) > 0;
  select count(*) into v_capitals_perfect from private.capital_sessions as round
    where round.user_id = v_uid and round.state = 'completed' and round.direction = 'country_to_capital'
      and round.region is null and round.sample_size is null and round.pool_mode = 'all'
      and coalesce(cardinality(round.selected_codes), 0) = 0
      and round.incorrect_count = 0 and round.skipped_count = 0 and round.correct_count = round.pool_count;

  -- Recall: only full rounds (every place of the chosen area) count
  select count(*) filter (where round.kind = 'countries' and round.region is not null),
      count(distinct round.region) filter (where round.kind = 'countries' and round.region is not null),
      count(*) filter (where round.kind = 'countries' and round.region is null),
      count(*) filter (where round.kind = 'countries' and round.region is null and round.elapsed_ms <= 600000),
      count(*) filter (where round.kind = 'capitals' and round.region is null),
      count(*) filter (where round.kind = 'countries' and round.region is null and round.scope = 'all')
    into v_region, v_regions, v_world, v_speed_world, v_capital_world, v_everything
    from private.recall_sessions as round
    where round.user_id = v_uid and round.end_reason = 'all_found' and round.set_size is null and round.pool = 'all';
  select count(distinct catalog.region) into v_regions_total from private.recall_catalog() as catalog where catalog.un;
  select count(distinct entry.matched_lang) into v_polyglot
    from private.recall_session_entries as entry join private.recall_sessions as round on round.id = entry.session_id
    where round.user_id = v_uid and entry.matched_lang in ('de', 'fr');

  select count(*) into v_cleared from private.review_cleared as cleared where cleared.user_id = v_uid;

  return (select jsonb_agg(jsonb_build_object('id', item.id, 'category', item.category, 'tier', item.tier, 'icon', item.icon,
      'title', item.title, 'description', item.description,
      'current', least(item.current, item.target), 'target', item.target,
      'earned', item.current >= item.target and item.ok) order by item.ord)
    from (values
      (1,  'first-game',       'quiz',     'bronze',   'quiz',      'First steps',          'Finish your first quiz game.', v_games, 1, true),
      (2,  'regular',          'quiz',     'bronze',   'layers',    'Regular',              'Finish 25 quiz games.', v_games, 25, true),
      (3,  'veteran',          'quiz',     'silver',   'layers',    'Veteran',              'Finish 100 quiz games.', v_games, 100, true),
      (4,  'marathoner',       'quiz',     'gold',     'hourglass', 'Marathoner',           'Finish 500 quiz games.', v_games, 500, true),
      (5,  'on-fire',          'quiz',     'bronze',   'flame',     'On fire',              'Get 10 quiz answers right in a row.', v_streak, 10, true),
      (6,  'unstoppable',      'quiz',     'silver',   'flame',     'Unstoppable',          'Get 25 quiz answers right in a row.', v_streak, 25, true),
      (7,  'untouchable',      'quiz',     'platinum', 'flame',     'Untouchable',          'Get 50 quiz answers right in a row in one game.', v_streak, 50, true),
      (8,  'flawless',         'quiz',     'silver',   'gem',       'Flawless',             'Answer all ten questions of a Classic game correctly.', v_perfect, 1, true),
      (9,  'perfectionist',    'quiz',     'gold',     'gem',       'Perfectionist',        'Play 10 flawless Classic games.', v_perfect, 10, true),
      (10, 'lightning',        'quiz',     'platinum', 'zap',       'Lightning round',      'A flawless Classic game in under 30 seconds of answer time.', v_lightning, 1, true),
      (11, 'speedrunner',      'quiz',     'gold',     'timer',     'Speedrunner',          'Get 30 answers right in one Timed Challenge.', v_timed, 30, true),
      (12, 'deep-dive',        'quiz',     'silver',   'infinity',  'Deep dive',            'Get 25 answers right in one Endless game.', v_endless, 25, true),
      (13, 'endless-horizon',  'quiz',     'platinum', 'infinity',  'Endless horizon',      'Get 75 answers right in one Endless game.', v_endless, 75, true),
      (14, 'sharpshooter',     'quiz',     'platinum', 'target',    'Sharpshooter',         'Keep 90% accuracy over at least 1,000 scored answers.',
            case when v_accuracy >= 90 then v_answered else least(v_answered, 999) end, 1000, v_accuracy >= 90),
      (15, 'level-5',          'progress', 'bronze',   'trending',  'Rising star',          'Reach level 5.', v_level, 5, true),
      (16, 'level-10',         'progress', 'silver',   'trending',  'Seasoned explorer',    'Reach level 10.', v_level, 10, true),
      (17, 'level-25',         'progress', 'gold',     'crown',     'Grand cartographer',   'Reach level 25.', v_level, 25, true),
      (18, 'level-50',         'progress', 'platinum', 'crown',     'Living atlas',         'Reach level 50.', v_level, 50, true),
      (19, 'daily-first',      'daily',    'bronze',   'calendar',  'Daily habit',          'Play your first daily challenge.', v_daily_days, 1, true),
      (20, 'daily-7',          'daily',    'silver',   'calendar',  'Seven days strong',    'Play the daily challenge 7 days in a row.', v_daily_best, 7, true),
      (21, 'daily-30',         'daily',    'gold',     'calendar',  'Month of maps',        'Play the daily challenge 30 days in a row.', v_daily_best, 30, true),
      (22, 'daily-100',        'daily',    'platinum', 'calendar',  'Centurion',            'Play the daily challenge 100 days in a row.', v_daily_best, 100, true),
      (23, 'daily-perfect',    'daily',    'silver',   'star',      'Perfect day',          'Get all ten daily questions right.', v_daily_perfect, 1, true),
      (24, 'daily-champion',   'daily',    'gold',     'podium',    'Champion of the day',  'Finish a daily challenge in first place.', v_daily_wins, 1, true),
      (25, 'flags-50',         'flags',    'bronze',   'flag',      'Flag spotter',         'Recognise 50 different flags.', v_flags, 50, true),
      (26, 'flags-150',        'flags',    'silver',   'flag',      'Vexillologist',        'Recognise 150 different flags.', v_flags, 150, true),
      (27, 'flags-all',        'flags',    'gold',     'flag',      'Every flag flies',     'Recognise every flag in the atlas.', v_flags, v_flags_total, true),
      (28, 'flags-master',     'flags',    'platinum', 'shield',    'Flag master',          'Finish a whole-world flags round with no mistakes, hints or skips.', v_flags_perfect, 1, true),
      (29, 'capitals-50',      'capitals', 'bronze',   'capital',   'Capital collector',    'Name 50 different capitals.', v_capitals, 50, true),
      (30, 'capitals-150',     'capitals', 'silver',   'capital',   'Atlas scholar',        'Name 150 different capitals.', v_capitals, 150, true),
      (31, 'capitals-un',      'capitals', 'gold',     'capital',   'Capital of capitals',  'Name the capital of every UN member state.', v_capitals_un, v_capitals_un_total, true),
      (32, 'capitals-master',  'capitals', 'platinum', 'shield',    'Capital master',       'Finish a whole-world Country → Capital round with no mistakes or skips.', v_capitals_perfect, 1, true),
      (33, 'continental',      'recall',   'bronze',   'map',       'Continental',          'Name every country of a region in one Recall round.', v_region, 1, true),
      (34, 'six-continents',   'recall',   'gold',     'map',       'All six continents',   'Complete a Recall round for every inhabited region.', v_regions, v_regions_total, true),
      (35, 'world-tour',       'recall',   'gold',     'globe',     'World tour',           'Name all UN member states in one Recall round.', v_world, 1, true),
      (36, 'speed-atlas',      'recall',   'platinum', 'zap',       'Speed atlas',          'Name all UN member states in under 10 minutes.', v_speed_world, 1, true),
      (37, 'capital-marathon', 'recall',   'platinum', 'sparkles',  'Capital marathon',     'Name every UN capital in one Recall round.', v_capital_world, 1, true),
      (38, 'every-place',      'recall',   'platinum', 'compass',   'Every place on Earth', 'Name every country and territory in one Recall round.', v_everything, 1, true),
      (39, 'polyglot',         'recall',   'silver',   'languages', 'Polyglot',             'Get Recall answers right in both German and French.', v_polyglot, 2, true),
      (40, 'second-chances',   'review',   'bronze',   'review',    'Second chances',       'Clear 25 mistakes in Review.', v_cleared, 25, true),
      (41, 'lesson-learned',   'review',   'silver',   'review',    'Lesson learned',       'Clear 100 mistakes in Review.', v_cleared, 100, true),
      (42, 'clean-slate',      'review',   'gold',     'book',      'Clean slate',          'Clear 500 mistakes in Review.', v_cleared, 500, true)
    ) as item(ord, id, category, tier, icon, title, description, current, target, ok));
end;
$function$;

-- ===========================================================================
-- 7. Grants
-- ===========================================================================
revoke all on function
  private.xp_level_step(integer), private.xp_total_for_level(integer), private.level_for_xp(bigint),
  private.xp_repeat_percent(integer), private.daily_bonus_xp(integer), private.xp_items(jsonb), private.xp_total(jsonb),
  private.award_xp(uuid, text, uuid, text, jsonb, boolean, jsonb), private.xp_info(text[], uuid),
  private.quiz_xp_items(uuid), private.complete(uuid), private.view(uuid), private.view_core(uuid),
  private.daily_status_core(),
  private.xp_flags_completed(), private.xp_capitals_completed(), private.xp_recall_completed(), private.xp_elimination_completed(),
  private.flags_view(uuid), private.capitals_view(uuid), private.recall_view(uuid), private.recall_view_core(uuid),
  private.elim_view(uuid), private.elim_view_core(uuid)
  from public, anon, authenticated;
revoke all on function public.arena_daily_status(), public.arena_xp_rules(bigint[]),
  public.arena_leaderboard(text), public.arena_achievements() from public, anon;
grant execute on function public.arena_daily_status(), public.arena_xp_rules(bigint[]),
  public.arena_leaderboard(text), public.arena_achievements() to authenticated;

notify pgrst, 'reload schema';
commit;
