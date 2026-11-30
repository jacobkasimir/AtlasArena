begin;
-- Survival rounds for Flags and Capitals (approved by the product owner on 2026-11-26).
--
-- * A survival round plays the whole chosen set, untimed, and ends at the first miss: a flag or capital that is
--   answered wrong (Flags "Country → Flag": three wrong picks), or skipped. It cannot be combined with a random
--   sample or a time limit.
-- * It is ranked on its own: the pool signature of a survival round is md5(<whole-set signature> || ':survival'),
--   so survival bests never mix with whole-set bests. Rounds started without survival hash exactly as before.
-- * The round ends in arena_*_next after the miss (the player still sees the feedback). Places never reached stay
--   'pending' in the snapshot; results views leave them out and the review/discovered/statistics queries already
--   ignore pending entries. XP follows the normal ranked rules (20261126150000_progression_xp.sql).
-- * Recall has no survival variant: naming a list in any order has no "first miss".

alter table private.flags_sessions add column if not exists survival boolean not null default false;
alter table private.capital_sessions add column if not exists survival boolean not null default false;
alter table private.flags_sessions drop constraint if exists flags_sessions_survival_check;
alter table private.flags_sessions add constraint flags_sessions_survival_check
  check (not survival or (sample_size is null and time_limit_seconds is null));
alter table private.capital_sessions drop constraint if exists capital_sessions_survival_check;
alter table private.capital_sessions add constraint capital_sessions_survival_check
  check (not survival or (sample_size is null and time_limit_seconds is null));

-- ---------------------------------------------------------------------------
-- Flags
-- ---------------------------------------------------------------------------
alter function public.arena_flags_start(text, text, text, uuid, text, text[], integer, integer) set schema private;
alter function private.arena_flags_start(text, text, text, uuid, text, text[], integer, integer) rename to flags_start_core;

create or replace function public.arena_flags_start(
  p_direction text, p_region text, p_pool_tier text, p_request_id uuid, p_scope text default 'all',
  p_selected_codes text[] default null, p_size integer default null, p_time_limit_seconds integer default null,
  p_survival boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := private.require_user();
  v_view jsonb;
  v_session private.flags_sessions%rowtype;
begin
  if p_survival is null or (p_survival and (p_size is not null or p_time_limit_seconds is not null)) then
    raise exception 'INVALID_FLAGS_SELECTION';
  end if;
  v_view := private.flags_start_core(p_direction, p_region, p_pool_tier, p_request_id, p_scope,
    p_selected_codes, p_size, p_time_limit_seconds);
  select * into v_session from private.flags_sessions as session
  where session.id = (v_view ->> 'id')::uuid and session.user_id = v_uid for update;
  if v_session.survival is distinct from p_survival then
    -- Only a brand-new round can become a survival round; a reused request id must keep its setup.
    if not p_survival or v_session.state <> 'active' or exists (
      select 1 from private.flags_session_entries as entry where entry.session_id = v_session.id and entry.outcome <> 'pending'
    ) then
      raise exception 'FLAGS_REQUEST_ID_REUSED';
    end if;
    update private.flags_sessions set survival = true, pool_signature = md5(pool_signature || ':survival')
    where id = v_session.id;
  end if;
  return private.flags_view(v_session.id);
end;
$function$;

-- Same as 20261122170000_aligned_game_setups.sql, except that a survival round may end with unreached entries.
create or replace function private.flags_complete(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_session private.flags_sessions%rowtype;
  v_previous private.flags_sessions%rowtype;
  v_elapsed bigint;
  v_badge text;
  v_completed_at timestamptz;
  v_end timestamptz;
begin
  select * into v_session from private.flags_sessions as session
  where session.id = p_session_id for update;
  if not found or v_session.state <> 'active' then return; end if;
  if not v_session.survival and exists (select 1 from private.flags_session_entries as entry where entry.session_id = v_session.id and entry.outcome = 'pending') then
    raise exception 'FLAGS_ROUND_NOT_FINALIZED';
  end if;
  v_completed_at := clock_timestamp();
  v_end := least(v_completed_at, coalesce(v_session.deadline_at, 'infinity'::timestamptz));
  v_elapsed := greatest(0, floor(extract(epoch from (v_end - v_session.created_at)) * 1000)::bigint - v_session.paused_total_ms);
  if v_session.sample_size is not null then
    v_badge := 'unranked';
  else
    select * into v_previous from private.flags_sessions as prior
    where prior.user_id = v_session.user_id and prior.state = 'completed' and prior.sample_size is null
      and prior.direction = v_session.direction and prior.pool_signature = v_session.pool_signature
      and prior.rules_version = v_session.rules_version
    order by prior.score desc, prior.elapsed_ms asc, prior.completed_at asc limit 1;
    if not found then v_badge := 'first_run';
    elsif v_session.score > v_previous.score or (v_session.score = v_previous.score and v_elapsed < v_previous.elapsed_ms) then v_badge := 'new_best';
    else v_badge := 'not_best'; end if;
  end if;
  update private.flags_sessions set state = 'completed', completed_at = v_completed_at,
    elapsed_ms = v_elapsed, final_badge = v_badge where id = v_session.id;
end;
$function$;

create or replace function public.arena_flags_next(p_session_id uuid, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := private.require_user();
  v_session private.flags_sessions%rowtype;
  v_current private.flags_session_entries%rowtype;
  v_result jsonb;
begin
  if private.flags_expire(p_session_id) then return private.flags_view(p_session_id) || '{"timeUp": true}'::jsonb; end if;
  select * into v_session from private.flags_sessions as session
  where session.id = p_session_id and session.user_id = v_uid for update;
  if found and v_session.survival and v_session.state = 'active' and p_request_id is not null
    and not exists (select 1 from private.flags_action_requests as request
      where request.session_id = p_session_id and request.request_id = p_request_id) then
    select * into v_current from private.flags_session_entries as entry
    where entry.session_id = p_session_id and entry.position = v_session.current_position;
    if found and v_current.outcome in ('incorrect', 'skipped') then
      -- Survival: the first miss ends the round. Cached like every other action, so a retry gets the same answer.
      perform private.rate('flags_next', 120);
      perform private.flags_complete(p_session_id);
      v_result := private.flags_view(p_session_id);
      insert into private.flags_action_requests(session_id, request_id, request_fingerprint, response)
      values (p_session_id, p_request_id, md5('next'), v_result);
      return v_result;
    end if;
  end if;
  return private.flags_next_core(p_session_id, p_request_id);
end;
$function$;

-- Final Flags view: survival flag, unreached entries left out of finished survival rounds, XP.
create or replace function private.flags_view(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_view jsonb := private.flags_view_core(p_session_id);
  v_session private.flags_sessions%rowtype;
begin
  select * into v_session from private.flags_sessions as session where session.id = p_session_id;
  v_view := v_view || jsonb_build_object('scope', v_session.scope, 'timeLimitSeconds', v_session.time_limit_seconds,
    'deadlineAt', v_session.deadline_at, 'sampleSize', v_session.sample_size,
    'selectedCount', cardinality(v_session.selected_codes), 'selectedCodes', to_jsonb(v_session.selected_codes),
    'ranked', v_session.sample_size is null, 'survival', v_session.survival);
  if v_session.survival and v_session.state = 'completed' then
    v_view := jsonb_set(v_view, '{entries}', coalesce((
      select jsonb_agg(item.value order by item.ordinality)
      from jsonb_array_elements(v_view -> 'entries') with ordinality as item(value, ordinality)
      where item.value ->> 'outcome' <> 'pending'), '[]'::jsonb));
  end if;
  return v_view || private.xp_info(array['flags'], p_session_id);
end;
$function$;

alter function public.arena_flags_setup() set schema private;
alter function private.arena_flags_setup() rename to flags_setup_core;
create or replace function public.arena_flags_setup()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_setup jsonb;
begin
  perform private.require_user();
  v_setup := private.flags_setup_core();
  return jsonb_set(v_setup, '{activeSessions}', coalesce((
    select jsonb_agg(item.value || jsonb_build_object('survival', coalesce(session.survival, false)) order by item.ordinality)
    from jsonb_array_elements(v_setup -> 'activeSessions') with ordinality as item(value, ordinality)
    left join private.flags_sessions as session on session.id = (item.value ->> 'id')::uuid
  ), '[]'::jsonb));
end;
$function$;

-- ---------------------------------------------------------------------------
-- Capitals
-- ---------------------------------------------------------------------------
alter function public.arena_capitals_start(text, text, text[], text, uuid, text, integer, integer) set schema private;
alter function private.arena_capitals_start(text, text, text[], text, uuid, text, integer, integer) rename to capitals_start_options;

create or replace function public.arena_capitals_start(
  p_direction text, p_pool_mode text, p_selected_codes text[], p_region text, p_request_id uuid,
  p_scope text default 'all', p_size integer default null, p_time_limit_seconds integer default null,
  p_survival boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := private.require_user();
  v_view jsonb;
  v_session private.capital_sessions%rowtype;
begin
  if p_survival is null or (p_survival and (p_size is not null or p_time_limit_seconds is not null)) then
    raise exception 'INVALID_CAPITALS_SELECTION';
  end if;
  v_view := private.capitals_start_options(p_direction, p_pool_mode, p_selected_codes, p_region, p_request_id,
    p_scope, p_size, p_time_limit_seconds);
  select * into v_session from private.capital_sessions as session
  where session.id = (v_view ->> 'id')::uuid and session.user_id = v_uid for update;
  if v_session.survival is distinct from p_survival then
    if not p_survival or v_session.state <> 'active' or v_session.sample_size is not null
      or v_session.time_limit_seconds is not null or exists (
        select 1 from private.capital_session_entries as entry where entry.session_id = v_session.id and entry.outcome <> 'pending'
      ) then
      raise exception 'CAPITALS_REQUEST_ID_REUSED';
    end if;
    update private.capital_sessions set survival = true, pool_signature = md5(pool_signature || ':survival')
    where id = v_session.id;
  end if;
  return private.capitals_view(v_session.id);
end;
$function$;

create or replace function public.arena_capitals_next(p_session_id uuid, p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := private.require_user();
  v_session private.capital_sessions%rowtype;
  v_entry private.capital_session_entries%rowtype;
  v_previous private.capital_sessions%rowtype;
  v_has_previous boolean;
  v_completed_at timestamptz;
  v_elapsed bigint;
  v_response jsonb;
begin
  if private.capitals_expire(p_session_id) then return private.capitals_view(p_session_id) || '{"timeUp": true}'::jsonb; end if;
  select * into v_session from private.capital_sessions as session
  where session.id = p_session_id and session.user_id = v_uid for update;
  if found and v_session.survival and v_session.state = 'active' and p_request_id is not null
    and not exists (select 1 from private.capital_action_requests as request
      where request.user_id = v_uid and request.request_id = p_request_id) then
    select * into v_entry from private.capital_session_entries as entry
    where entry.session_id = p_session_id and entry.position = v_session.current_position;
    if found and v_entry.outcome in ('incorrect', 'skipped') then
      -- Survival: the first miss ends the round (badge rules as in arena_capitals_next of 20261110170000).
      perform private.rate('capitals_next', 120);
      v_completed_at := clock_timestamp();
      v_elapsed := greatest(0, floor(extract(epoch from (v_completed_at - v_session.created_at)) * 1000)::bigint);
      perform pg_advisory_xact_lock(hashtextextended(
        v_uid::text || v_session.direction || v_session.pool_signature || v_session.content_version || v_session.rules_version::text, 0));
      select * into v_previous from private.capital_sessions as previous
      where previous.user_id = v_uid and previous.state = 'completed'
        and previous.direction = v_session.direction and previous.pool_signature = v_session.pool_signature
        and previous.content_version = v_session.content_version and previous.rules_version = v_session.rules_version
      order by previous.score desc, previous.elapsed_ms asc, previous.completed_at asc limit 1;
      v_has_previous := found;
      update private.capital_sessions set state = 'completed', completed_at = v_completed_at, elapsed_ms = v_elapsed,
        final_badge = case when not v_has_previous then 'first_run'
          when v_session.score > v_previous.score or (v_session.score = v_previous.score and v_elapsed < v_previous.elapsed_ms)
          then 'new_best' else 'not_best' end
      where id = p_session_id;
      v_response := private.capitals_view(p_session_id);
      insert into private.capital_action_requests(user_id, request_id, operation, fingerprint, session_id, response)
      values (v_uid, p_request_id, 'next', md5(jsonb_build_array('next', p_session_id)::text), p_session_id, v_response);
      return v_response;
    end if;
  end if;
  v_response := private.capitals_next_core(p_session_id, p_request_id);
  if v_response ->> 'state' = 'completed' then
    perform private.capitals_settle(p_session_id);
    return private.capitals_view(p_session_id);
  end if;
  return v_response;
end;
$function$;

-- Final Capitals view: survival flag, unreached entries left out of finished survival rounds, XP.
create or replace function private.capitals_view(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_view jsonb := (private.capitals_view_core(p_session_id) - 'vocabulary') || jsonb_build_object('vocabulary', '[]'::jsonb);
  v_session private.capital_sessions%rowtype;
begin
  select * into v_session from private.capital_sessions as session where session.id = p_session_id;
  v_view := v_view || jsonb_build_object('scope', v_session.scope, 'timeLimitSeconds', v_session.time_limit_seconds,
    'deadlineAt', v_session.deadline_at, 'sampleSize', v_session.sample_size, 'ranked', v_session.sample_size is null,
    'survival', v_session.survival);
  if v_session.survival and v_session.state = 'completed' then
    v_view := jsonb_set(v_view, '{entries}', coalesce((
      select jsonb_agg(item.value order by item.ordinality)
      from jsonb_array_elements(v_view -> 'entries') with ordinality as item(value, ordinality)
      where item.value ->> 'outcome' <> 'pending'), '[]'::jsonb));
  end if;
  return v_view || private.xp_info(array['capitals'], p_session_id);
end;
$function$;

alter function public.arena_capitals_setup() set schema private;
alter function private.arena_capitals_setup() rename to capitals_setup_core;
create or replace function public.arena_capitals_setup()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_setup jsonb;
begin
  perform private.require_user();
  v_setup := private.capitals_setup_core();
  return jsonb_set(v_setup, '{activeSessions}', coalesce((
    select jsonb_agg(item.value || jsonb_build_object('survival', coalesce(session.survival, false)) order by item.ordinality)
    from jsonb_array_elements(v_setup -> 'activeSessions') with ordinality as item(value, ordinality)
    left join private.capital_sessions as session on session.id = (item.value ->> 'id')::uuid
  ), '[]'::jsonb));
end;
$function$;

-- ---------------------------------------------------------------------------
-- Personal bests: survival rounds are their own setups ('survival' in every row)
-- ---------------------------------------------------------------------------
-- Copy of arena_personal_bests from 20261122170000_aligned_game_setups.sql; changes: session.survival in the
-- Flags and Capitals windows and a 'survival' key in every row.
create or replace function public.arena_personal_bests()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := private.require_user();
begin
  perform private.rate('personal_bests', 60);
  return coalesce((
    select jsonb_agg(item.best order by item.best ->> 'completedAt' desc)
    from (
      select jsonb_build_object('game', 'flags', 'mode', r.direction, 'scope', r.scope, 'region', r.region,
        'pool', r.pool_tier, 'selectedCodes', to_jsonb(r.selected_codes), 'timeLimitSeconds', r.time_limit_seconds,
        'total', r.pool_count, 'correct', r.correct_count, 'score', r.score,
        'maxScore', r.pool_count * 100 - case when r.direction = 'flag_to_country' then r.hints_used * 40 else 0 end,
        'elapsedMs', r.elapsed_ms, 'completedAt', r.completed_at, 'runCount', r.runs, 'survival', r.survival) as best
      from (
        select session.*,
          row_number() over w_order as rn, count(*) over w_setup as runs
        from private.flags_sessions as session
        where session.user_id = v_uid and session.state = 'completed' and session.sample_size is null
        window w_setup as (partition by session.direction, session.region, session.pool_tier, session.scope,
            session.time_limit_seconds, session.selected_codes, session.survival),
          w_order as (partition by session.direction, session.region, session.pool_tier, session.scope,
            session.time_limit_seconds, session.selected_codes, session.survival
            order by session.score desc, session.elapsed_ms asc, session.completed_at asc)
      ) as r where r.rn = 1
      union all
      select jsonb_build_object('game', 'capitals', 'mode', r.direction, 'scope', r.scope, 'region', r.region,
        'pool', r.pool_mode, 'selectedCodes', to_jsonb(r.selected_codes), 'timeLimitSeconds', r.time_limit_seconds,
        'total', r.pool_count, 'correct', r.correct_count, 'score', r.score, 'maxScore', r.pool_count * 100,
        'elapsedMs', r.elapsed_ms, 'completedAt', r.completed_at, 'runCount', r.runs, 'survival', r.survival)
      from (
        select session.*,
          row_number() over w_order as rn, count(*) over w_setup as runs
        from private.capital_sessions as session
        where session.user_id = v_uid and session.state = 'completed' and session.sample_size is null
        window w_setup as (partition by session.direction, session.region, session.pool_mode, session.scope,
            session.time_limit_seconds, session.selected_codes, session.survival),
          w_order as (partition by session.direction, session.region, session.pool_mode, session.scope,
            session.time_limit_seconds, session.selected_codes, session.survival
            order by session.score desc, session.elapsed_ms asc, session.completed_at asc)
      ) as r where r.rn = 1
      union all
      select jsonb_build_object('game', 'recall', 'mode', r.kind, 'scope', r.scope, 'region', r.region,
        'pool', r.pool, 'selectedCodes', to_jsonb(r.selected_codes), 'timeLimitSeconds', r.time_limit_seconds,
        'total', r.total, 'correct', r.found_count, 'score', r.found_count, 'maxScore', r.total,
        'elapsedMs', r.elapsed_ms, 'completedAt', r.completed_at, 'runCount', r.runs, 'survival', false)
      from (
        select session.*,
          row_number() over (partition by session.pool_signature
            order by session.found_count desc, session.elapsed_ms asc, session.completed_at asc) as rn,
          count(*) over (partition by session.pool_signature) as runs
        from private.recall_sessions as session
        where session.user_id = v_uid and session.state = 'completed' and session.pool_signature is not null
      ) as r where r.rn = 1
    ) as item
  ), '[]'::jsonb);
end;
$function$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  private.flags_start_core(text, text, text, uuid, text, text[], integer, integer), private.flags_complete(uuid),
  private.flags_view(uuid), private.flags_setup_core(),
  private.capitals_start_options(text, text, text[], text, uuid, text, integer, integer), private.capitals_view(uuid),
  private.capitals_setup_core()
  from public, anon, authenticated;
revoke all on function
  public.arena_flags_start(text, text, text, uuid, text, text[], integer, integer, boolean),
  public.arena_flags_next(uuid, uuid), public.arena_flags_setup(),
  public.arena_capitals_start(text, text, text[], text, uuid, text, integer, integer, boolean),
  public.arena_capitals_next(uuid, uuid), public.arena_capitals_setup(),
  public.arena_personal_bests()
  from public, anon;
grant execute on function
  public.arena_flags_start(text, text, text, uuid, text, text[], integer, integer, boolean),
  public.arena_flags_next(uuid, uuid), public.arena_flags_setup(),
  public.arena_capitals_start(text, text, text[], text, uuid, text, integer, integer, boolean),
  public.arena_capitals_next(uuid, uuid), public.arena_capitals_setup(),
  public.arena_personal_bests()
  to authenticated;

notify pgrst, 'reload schema';
commit;
