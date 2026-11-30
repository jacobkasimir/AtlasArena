# XP, levels and survival rounds (XP rules version 2)

Approved by the product owner on 2026-11-26: daily challenge bonus, XP for every game, survival for Flags and
Capitals, and "it must be more difficult to gain XP, it must be explained and the level-ups get level by level more
difficult".

The server decides everything below (Postgres `SECURITY DEFINER` functions). `src/progression.ts` holds the same
numbers for the app: level bars, the explanation page (`XP_RULES`) and the device-local demo.

## 1. Level curve

* Level 1 → 2 needs **50 XP**. Every further level needs **40 XP more** than the one before:
  50, 90, 130, 170, … (`xpForLevel(n) = 40·n + 10`).
* Total XP to reach level L: `10·(L − 1)·(2L + 1)`.
* Maximum level: **100** (198,990 XP).
* Why these numbers: a typical quiz round now earns about 25 XP, so level 2 comes after two rounds, level 5 after
  about 17, level 10 after about 70, level 25 after about 470 and level 50 after about 1,900 rounds. Early levels come
  quickly; every level takes visibly longer than the last.

| Level | XP for this level | Total XP to reach it | ≈ quiz rounds (26 XP) |
|---:|---:|---:|---:|
| 1 | 50 | 0 | 0 |
| 2 | 90 | 50 | 2 |
| 3 | 130 | 140 | 5 |
| 4 | 170 | 270 | 10 |
| 5 | 210 | 440 | 17 |
| 6 | 250 | 650 | 25 |
| 7 | 290 | 900 | 35 |
| 8 | 330 | 1,190 | 46 |
| 9 | 370 | 1,520 | 58 |
| 10 | 410 | 1,890 | 73 |
| 11 | 450 | 2,300 | 88 |
| 12 | 490 | 2,750 | 106 |
| 13 | 530 | 3,240 | 125 |
| 14 | 570 | 3,770 | 145 |
| 15 | 610 | 4,340 | 167 |
| 16 | 650 | 4,950 | 190 |
| 17 | 690 | 5,600 | 215 |
| 18 | 730 | 6,290 | 242 |
| 19 | 770 | 7,020 | 270 |
| 20 | 810 | 7,790 | 300 |
| 21 | 850 | 8,600 | 331 |
| 22 | 890 | 9,450 | 363 |
| 23 | 930 | 10,340 | 398 |
| 24 | 970 | 11,270 | 433 |
| 25 | 1,010 | 12,240 | 471 |
| 26 | 1,050 | 13,250 | 510 |
| 27 | 1,090 | 14,300 | 550 |
| 28 | 1,130 | 15,390 | 592 |
| 29 | 1,170 | 16,520 | 635 |
| 30 | 1,210 | 17,690 | 680 |

## 2. Ways to earn XP

| Game | Rule | XP |
|---|---|---|
| Quiz (Classic, Timed, Endless) | per correct answer, by the question's difficulty | +2 easy · +3 medium · +4 hard · +5 expert |
| | finished round with at least one correct answer | +5 |
| | answer streak: best run in the round | +1 per 5 in a row, max +5 |
| | perfect round (≥ 10 answers, all correct) | +10 |
| | Practice | 0 |
| Daily challenge | finishing today's challenge, once per day (on top of its quiz XP) | +15 |
| | daily streak | +2 per streak day after the first, max +20 (11-day streak) |
| Flags | per flag right without a region hint, ranked rounds only | +1 |
| | perfect set (≥ 10 flags, all right, no hints) | +10 |
| Capitals | per correct answer, ranked rounds only | +2 |
| | perfect set (≥ 10) | +10 |
| Recall | per place named, ranked rounds only (also after giving up or time up) | +1 |
| | complete list (≥ 10 places) | +10 |
| Category Elimination | per solved clue step, rounds without hints | +1 |
| | solved puzzle | +10 easy · +15 medium · +20 hard |
| | each puzzle pays XP **once** (the first unhinted round that earns XP) | |

Ranked = whole set, timed or survival. Random samples ("10/25/50 random"), Practice, hinted Elimination rounds and
abandoned rounds earn nothing.

**Repeat rule** (Quiz, Flags, Capitals, Recall): XP-earning rounds of the *same set* on one UTC day earn
100 % (rounds 1–3), 50 % (rounds 4–6), 25 % (round 7 on), rounded down. A set is: Quiz – mode, difficulty, topics,
country and length (each daily challenge is its own set); Flags/Capitals/Recall – the ranked pool signature
(direction, catalog, region, pool, picks, time limit, survival). Daily bonus and Elimination are not reduced.

### Examples

* Classic, medium, 7 of 10 right, best streak 4: 7 × 3 + 5 = **26 XP** (was 20 + 70 = 90).
* Classic, expert, 10 of 10: 50 + 5 + 2 + 10 = **67 XP** (was 120).
* The same Classic set a 4th time that day: 26 → **13 XP**.
* Daily challenge, 10 mixed right, 5-day streak: quiz 50 (33 + 5 + 2 + 10 for 3/3/2/2 easy/medium/hard/expert)
  plus bonus 15 + 8 = **73 XP**.
* Flags, Europe whole set (≈ 50 flags), 47 right, 2 with hints: 45 XP.
* Capitals, whole world (≈ 195), 150 right: 300 XP – a 20-minute effort.
* Recall, all 54 African countries: 54 + 10 = **64 XP**.
* Elimination hard puzzle solved without hints (16 steps): 16 + 20 = **36 XP**, once.

## 3. Survival (Flags and Capitals)

* Setup step "How many?" offers **Survival** next to "Whole set" (Flags and Capitals only). It plays the whole set,
  without a time limit and without a random sample, and **ends at the first miss**: a wrong answer, a skip, or in
  "Country → Flag" a flag not found within three picks.
* The round ends when the player continues after the miss (the feedback is still shown). Places never reached are
  left out of the results.
* Ranked on its own: the pool signature is `md5(<whole-set signature> || ':survival')`. Whole-set and timed rounds
  keep exactly the same signatures as before. Personal bests carry `survival` and never mix.
* Results "Play again" and "Change setup" keep survival (`setupUrl` adds `survival=1`, `roundOptions` passes it).
* **Recall has no survival**: a list named in any order has no "first miss".
* The phone setup screens do not offer survival yet (they keep it when replaying a survival round).

## 4. Data and API

* `public.xp_events` is the ledger for every source: `source` (`quiz`, `daily`, `flags`, `capitals`, `recall`,
  `elimination`), `set_key`, `details` (`items`, `base`, `repeatPercent`, `roundsToday`, `rulesVersion`, plus `streak`
  and `day` for the daily bonus). Primary key `(source, session_id)`.
* Results views add `xpGained` (number) and `xpDetails` (`{ <source>: details + xp }`): quiz views (`arena_view`,
  `arena_answer`, `arena_result`, …; daily rounds include the bonus), Flags and Capitals session views, Recall views,
  Elimination views. `arena_daily_status` adds `xp: { quiz, bonus, bonusIfCompleted }`.
* `arena_dashboard` returns `profile.xp` as before; the app computes the level with `levelFor`.
* `arena_leaderboard` and `arena_achievements` compute the level with `private.level_for_xp`.
* `arena_xp_rules(p_probe bigint[])` returns the server curve (all 100 levels), repeat percents, daily bonuses and the
  levels of the probe values; the backend test compares it with `src/progression.ts`.
* Demo: `src/xp-demo.ts` is a device-local ledger with the same rules (Quiz, Flags, Capitals, Recall; Daily and
  Elimination are online only). Demo quiz rounds finished before this change keep their old XP.

## 4b. Where the app shows XP

* Levels everywhere (Profile, player window, leaderboard, Home, phone Home/Profile/results) come from
  `src/progression.ts` (`levelFor`, `levelProgress`, `xpForLevel`); `domain.level()` delegates to `levelFor`.
* Results: Quiz (desktop `ResultsScreen`, phone `ResultHero` with the XP bar right after the round). Flags, Capitals,
  Recall and Category Elimination show `XpEarned` (`src/XpEarned.tsx`): "+N XP", the server's item breakdown, the
  repeat-rule line ("Same set, 4th round today: 50% of 22 XP") or why a round earned nothing (practice sample,
  hinted, puzzle already paid). The phone results of those games show a plain "+N XP" line (`ResultHero xpEarned`).
* Explanation: Profile → "How XP works" (`<details id="xp-rules">`, opened by the "How XP works" link on every
  results screen). It renders the level rule, a level table (1–10, 15, 20, 25, 30) and every entry of `XP_RULES`.

## 5. Migration review notes

`supabase/migrations/20261126150000_progression_xp.sql`

1. `private.xp_level_step`, `private.xp_total_for_level`, `private.level_for_xp` (immutable, no writes).
2. `public.xp_events`: new columns, new check, drops the old primary key and the foreign key to
   `private.game_sessions` (found by catalog lookup, the user FK stays), new primary key `(source, session_id)`, two
   indexes. Consequence: deleting a quiz session no longer deletes its XP row (only active rounds can be deleted, and
   they have none; account deletion still cascades through `user_id`).
3. `private.award_xp` – the only writer: idempotent per (source, session), locks the profile row, applies the repeat
   rule, adds to `profiles.xp` only when the ledger row was inserted.
4. `private.complete` (quiz completion, same structure as before) now uses `private.quiz_xp_items` and adds the daily
   bonus; `game_sessions.xp` stores the quiz part.
5. `private.view` renamed to `private.view_core`; new `private.view` adds the XP fields. Same pattern for
   `recall_view` and `elim_view`; `flags_view` and `capitals_view` are re-created (they already wrap `*_view_core`).
6. `public.arena_daily_status` moved to `private.daily_status_core`; the new public wrapper adds `xp`.
7. AFTER UPDATE OF state triggers on `flags_sessions`, `capital_sessions`, `recall_sessions`,
   `elimination_sessions` award XP when a round becomes `completed`, whichever RPC completed it.
8. `arena_leaderboard` and `arena_achievements`: copies of the latest versions with only the level expression changed.
9. `public.arena_xp_rules` (require_user, rate 30/min, volatile).

`supabase/migrations/20261126151000_flags_capitals_survival.sql`

1. `survival boolean` on `flags_sessions` / `capital_sessions` with a check (no sample, no time limit).
2. `arena_flags_start` / `arena_capitals_start` (8 arguments) moved to `private.flags_start_core` /
   `private.capitals_start_options`; new 9-argument public wrappers (`p_survival boolean default false`). Clients that
   don't send `p_survival` behave exactly as before.
3. `private.flags_complete`: a survival round may complete with unreached (`pending`) entries.
4. `arena_flags_next` / `arena_capitals_next`: after a miss in a survival round they complete it, cache the response
   under the request id, otherwise delegate as before.
5. `flags_view` / `capitals_view`: `survival` key, unreached entries left out of finished survival rounds.
6. `arena_flags_setup` / `arena_capitals_setup` moved to `private.*_setup_core`; wrappers add `survival` to
   `activeSessions`.
7. `arena_personal_bests`: survival in the Flags/Capitals windows and a `survival` key in every row.
   `arena_flags_bests` / `arena_capitals_bests` (unused by the app) are unchanged: they group by signature, so
   survival boards are separate there too but carry no `survival` key.

Ordering effects: stored XP is kept, levels are recomputed with the new curve. Leaderboard ordering is unchanged
(still by XP). Players below roughly 12,000 XP get a higher level than before (500 XP: 2 → 5; 2,000 XP: 5 → 10), players
above it a lower one (20,000 XP: 41 → 31), which can also change "Reach level n" achievements. New XP is roughly a third
of what the old quiz rule gave, so levels above ~25 now take far longer.

## 6. Verification (2026-11-30, before human review)

Not applied to the hosted database. All 43 migrations were applied in order to an empty PGlite 0.6 database (its PostgreSQL 19 build, newer than the hosted one) with
stub `auth` schema and roles; foreign keys were not enforced during the run and the Elimination catalog data check was
turned into a notice (the country catalog is imported separately, not by migrations). Then, with the 12 demo countries (`src/demo-countries.json`):

* `arena_xp_rules`: 100 levels and 17 probe values equal the closed form `10·(L − 1)(2L + 1)` used by the app;
  repeat percents 100/50/25; daily bonus 15, 17, … 35 (capped).
* `private.award_xp`: 26, 26, 26, 13, 13, 13, 6 for seven rounds of one set; a retry returns the stored amount and
  adds nothing; `profiles.xp` equals the ledger sum.
* `private.complete` (quiz): medium 7/10 with best streak 4 → 26; expert 10/10 → 67; practice → 0; 4th round of the
  same set → 13; daily 10/10 (3 easy, 3 medium, 2 hard, 2 expert), streak 1 → 50 + 15 = 65; calling it twice awards
  once; `arena_daily_status.xp` = `{ quiz: 50, bonus: 15, bonusIfCompleted: 15 }`.
* Flags survival (flag → country): signature = `md5(whole-set signature || ':survival')`, the whole-set round keeps
  its old signature; 3 right then a wrong answer → completed after "next", 4 entries shown, `xpGained` 3, a retried
  "next" returns the cached result; personal bests carry `survival: true`; survival with a sample is rejected;
  samples are unranked.
* Capitals survival: same signature rule; 2 right then a skip → completed, `xpGained` 4.
* Every new or replaced public RPC: `SECURITY DEFINER`, `search_path=""`, volatile, executable by `authenticated`
  only; private helpers not executable by `anon`/`authenticated`.
* Not exercised: Recall and Elimination XP triggers, the leaderboard with players, achievements progress values.
