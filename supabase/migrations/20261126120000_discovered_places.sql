-- Countries discovered: public.arena_discovered()
--
-- What counts as "discovered" (shown in the UI as "Places you have answered correctly at least once in
-- Quiz, Flags, Capitals or Recall"):
--   A catalog place (private.countries.code) is discovered by the calling user once a server-stored outcome
--   says the user answered it correctly in a round that is not abandoned (active, paused or completed):
--   * flags    - private.flags_session_entries.outcome = 'correct'
--                (session in private.flags_sessions, state <> 'abandoned')
--   * capitals - private.capital_session_entries.outcome = 'correct'
--                (session in private.capital_sessions, state <> 'abandoned')
--   * recall   - private.recall_session_entries.found_at is not null
--                (session in private.recall_sessions, state <> 'abandoned')
--   * quiz     - private.answer_submissions.correct for a question in private.questions with a non-null
--                country_code, joined by answer_submissions.question_id = questions.id (the same key
--                session_questions uses), in a private.game_sessions round with state <> 'abandoned'
--                (classic, practice, timed, endless and the daily challenge). Only question versions that were
--                publishable (review_status = 'reviewed' and source_verified) count; rounds only ever serve
--                published versions, the check keeps drafts out even if that ever changed.
--   Deleted rounds no longer exist and therefore no longer count. Review-my-mistakes and Elimination rounds do
--   not count. Only ISO 3166-1 alpha-2 codes (^[A-Z]{2}$) are returned; non-ISO catalog entries (code
--   'entity:...') are left out.
--
-- Returns { codes: text[] (sorted, distinct), bySource: { flags, capitals, recall, quiz }, total }.
--   bySource.<game> = number of distinct codes discovered through that game (a place can count in several
--   games); total = number of distinct codes overall (= cardinality of codes).
-- Only the caller's own rows are read (user_id = private.require_user()); no answers, prompts or explanations
-- are returned. Not stable: private.require_user() and private.rate() write.

begin;

-- Per-user lookups of all non-abandoned rounds; the existing partial indexes only cover single states.
create index if not exists flags_sessions_user_state on private.flags_sessions (user_id, state);
create index if not exists capital_sessions_user_state on private.capital_sessions (user_id, state);
create index if not exists recall_sessions_user_state on private.recall_sessions (user_id, state);

create or replace function public.arena_discovered()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := private.require_user();
  v_result jsonb;
begin
  perform private.rate('discovered', 60);

  with found as (
    select 'flags'::text as source, entry.country_code as code
    from private.flags_sessions as session
    join private.flags_session_entries as entry on entry.session_id = session.id
    where session.user_id = v_uid
      and session.state <> 'abandoned'
      and entry.outcome = 'correct'
    union
    select 'capitals'::text, entry.country_code
    from private.capital_sessions as session
    join private.capital_session_entries as entry on entry.session_id = session.id
    where session.user_id = v_uid
      and session.state <> 'abandoned'
      and entry.outcome = 'correct'
    union
    select 'recall'::text, entry.country_code
    from private.recall_sessions as session
    join private.recall_session_entries as entry on entry.session_id = session.id
    where session.user_id = v_uid
      and session.state <> 'abandoned'
      and entry.found_at is not null
    union
    select 'quiz'::text, question.country_code
    from private.game_sessions as session
    join private.answer_submissions as answer on answer.session_id = session.id
    join private.questions as question on question.id = answer.question_id
    where session.user_id = v_uid
      and session.state <> 'abandoned'
      and answer.correct
      and question.country_code is not null
      and question.review_status = 'reviewed'
      and question.source_verified
  ),
  valid as (
    select found.source, found.code
    from found
    where found.code ~ '^[A-Z]{2}$'
  )
  select jsonb_build_object(
    'codes', coalesce(
      (select jsonb_agg(place.code order by place.code) from (select distinct valid.code from valid) as place),
      '[]'::jsonb
    ),
    'bySource', jsonb_build_object(
      'flags', count(distinct valid.code) filter (where valid.source = 'flags'),
      'capitals', count(distinct valid.code) filter (where valid.source = 'capitals'),
      'recall', count(distinct valid.code) filter (where valid.source = 'recall'),
      'quiz', count(distinct valid.code) filter (where valid.source = 'quiz')
    ),
    'total', count(distinct valid.code)
  )
  into v_result
  from valid;

  return v_result;
end;
$function$;

revoke all on function public.arena_discovered() from public, anon;
grant execute on function public.arena_discovered() to authenticated;

notify pgrst, 'reload schema';
commit;
