// @vitest-environment node
import { afterAll, describe, expect, it } from "vitest";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { MAX_LEVEL, dailyBonusXp, flagsRoundXp, levelFor, levelTable, repeatPercent } from "../src/progression";

const url = process.env.TEST_SUPABASE_URL;
const anon = process.env.TEST_SUPABASE_ANON_KEY;
const service = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;
const configured = Boolean(url && anon && service);
const users: string[] = [];
let root: SupabaseClient;

afterAll(async () => {
  if (root) for (const id of users) await root.auth.admin.deleteUser(id);
});

describe.skipIf(!configured)("isolated Supabase integration project", () => {
  it("keeps generated usernames unconfirmed until the player claims one", async () => {
    const client = createClient(url!, anon!, { auth: { persistSession: false } });
    const signed = await client.auth.signInAnonymously();
    expect(signed.error).toBeNull();
    users.push(signed.data.user!.id);
    await client.rpc("arena_dashboard");
    const initial = await client.rpc("arena_username_confirmed");
    expect(initial.data).toBe(false);
    const username = `Player-${crypto.randomUUID().slice(0, 8)}`;
    const claimed = await client.rpc("arena_profile", {
      p_username: username, p_avatar: 0, p_favorites: []
    });
    expect(claimed.error).toBeNull();
    const confirmed = await client.rpc("arena_username_confirmed");
    expect(confirmed.data).toBe(true);
  });

  it("enforces trimmed case-insensitive usernames and serializes concurrent claims", async () => {
    root = createClient(url!, service!, { auth: { persistSession: false } });
    const clients = await Promise.all([0, 1].map(async () => {
      const client = createClient(url!, anon!, { auth: { persistSession: false } });
      const signed = await client.auth.signInAnonymously();
      expect(signed.error).toBeNull();
      users.push(signed.data.user!.id);
      await client.rpc("arena_dashboard");
      return client;
    }));
    const name = `Race-${crypto.randomUUID().slice(0, 7)}`;
    const claims = await Promise.all(clients.map((client, index) => client.rpc("arena_profile", {
      p_username: index ? ` ${name.toLowerCase()} ` : name,
      p_avatar: index, p_favorites: []
    })));
    expect(claims.filter(result => !result.error)).toHaveLength(1);
    expect(claims.filter(result => result.error)).toHaveLength(1);
    const profiles = await root.from("profiles").select("username").in("id", users);
    expect(new Set(profiles.data?.map(row => row.username.toLowerCase())).size).toBe(2);
  });

  it("keeps the user ID and profile progress when the anonymous identity is upgraded", async () => {
    root = root ?? createClient(url!, service!, { auth: { persistSession: false } });
    const client = createClient(url!, anon!, { auth: { persistSession: false } });
    const signed = await client.auth.signInAnonymously();
    const id = signed.data.user!.id;
    users.push(id);
    await client.rpc("arena_dashboard");
    await client.rpc("arena_profile", {p_username:`Upgrade-${crypto.randomUUID().slice(0,7)}`,p_avatar:2,p_favorites:[]});
    const before = await client.rpc("arena_dashboard");
    const upgradeEmail = `upgrade-${crypto.randomUUID()}@example.test`;
    const upgraded = await client.auth.updateUser({email:upgradeEmail,password:"isolated-test-password-123"});
    expect(upgraded.error).toBeNull();
    const after = await client.rpc("arena_dashboard");
    expect(upgraded.data.user?.id).toBe(id);
    expect(after.data.profile).toMatchObject({username:before.data.profile.username,avatar:2,xp:before.data.profile.xp});
  });

  it("checks authorization, import, secrecy, duplicates, and idempotent XP", async () => {
    root = createClient(url!, service!, { auth: { persistSession: false } });
    const a = createClient(url!, anon!, { auth: { persistSession: false } });
    const b = createClient(url!, anon!, { auth: { persistSession: false } });
    for (const c of [a, b]) {
      const r = await c.auth.signInAnonymously();
      expect(r.error).toBeNull();
      users.push(r.data.user!.id);
    }
    expect((await b.rpc("arena_admin_list")).error).not.toBeNull();

    const grant = await root.auth.admin.updateUserById(users[0], {
      app_metadata: { atlas_admin: true }
    });
    expect(grant.error).toBeNull();

    const prefix = "test-" + crypto.randomUUID().slice(0, 8);
    const records = Array.from({ length: 10 }, (_, i) => ({
      stableId: `${prefix}-${i}`, expectedVersion: 0,
      type: "mc", prompt: `Integration fixture ${i}: select A.`,
      category: "geography", subcategory: "cities", difficulty: "expert",
      options: ["a", "b", "c", "d"].map(id => ({ id, label: id.toUpperCase() })),
      correct: "a", explanation: "Integration fixture: A is the expected answer.",
      source: "https://example.org/test-fixture",
      sourceVerified: true, reviewStatus: "reviewed",
      lastReviewed: new Date().toISOString().slice(0, 10),
      referenceYear: null, countryCode: null, asset: null
    }));
    const invalid = structuredClone(records);
    invalid[0].correct = "invalid";
    const invalidResult = await a.rpc("arena_admin_import", {
      p_records: invalid, p_dry_run: true, p_publish: true
    });
    expect(invalidResult.data.ok).toBe(false);

    const imported = await a.rpc("arena_admin_import", {
      p_records: records, p_dry_run: false, p_publish: true
    });
    expect(imported.error).toBeNull();
    expect(imported.data.ok).toBe(true);

    const created = await a.rpc("arena_start", {
      p_mode: "classic", p_categories: ["cities"], p_difficulty: "expert"
    });
    expect(created.error).toBeNull();
    let s = created.data;
    expect(s.current).not.toHaveProperty("correct");
    expect(s.current).not.toHaveProperty("explanation");
    expect(s.reviews).toEqual([]);
    expect((await b.rpc("arena_view", { p_id: s.id })).error).not.toBeNull();
    const stolen = await b.from("profiles").select("*").eq("id", users[0]);
    expect(stolen.data).toEqual([]);

    const before = (await a.rpc("arena_dashboard")).data.profile.xp;
    for (let i = 0; i < 10; i++) {
      const params = { p_id: s.id, p_question: s.current.id, p_option: "a" };
      const response = await a.rpc("arena_answer", params);
      expect(response.error).toBeNull();
      s = response.data;
      if (s.status === "showing_feedback") {
        expect((await a.rpc("arena_answer", params)).error).not.toBeNull();
        s = (await a.rpc("arena_next", { p_id: s.id })).data;
      }
    }
    expect(s.status).toBe("completed");
    const once = (await a.rpc("arena_dashboard")).data.profile.xp;
    await a.rpc("arena_view", { p_id: s.id });
    await a.rpc("arena_view", { p_id: s.id });
    expect((await a.rpc("arena_dashboard")).data.profile.xp).toBe(once);
    expect(once).toBeGreaterThan(before);

    for (const r of records)
      await a.rpc("arena_admin_unpublish", { p_stable_id: r.stableId });
  }, 120000);

  it("persists Flags rules server-side, scopes ownership, and makes requests idempotent", async () => {
    const a = createClient(url!, anon!, { auth: { persistSession: false } });
    const b = createClient(url!, anon!, { auth: { persistSession: false } });
    for (const c of [a, b]) {
      const signed = await c.auth.signInAnonymously();
      expect(signed.error).toBeNull();
      users.push(signed.data.user!.id);
    }
    const setup = await a.rpc("arena_flags_setup");
    expect(setup.error).toBeNull();
    if (!setup.data.summary.easyCount) return; // Isolated projects may not have imported country assets.

    const startId = crypto.randomUUID();
    let game = await a.rpc("arena_flags_start", {
      p_direction: "country_to_flag", p_region: null, p_pool_tier: "easy", p_request_id: startId
    });
    expect(game.error).toBeNull();
    const sessionId = game.data.id as string;
    const target = game.data.current.id as string;
    const choices = game.data.current.choices as { id: string }[];
    const wrong = choices.find(option => option.id !== target);
    expect(wrong).toBeTruthy();

    const requestId = crypto.randomUUID();
    const firstWrong = await a.rpc("arena_flags_answer", {
      p_session_id: sessionId, p_entry_id: target, p_choice_id: wrong!.id,
      p_answer: null, p_request_id: requestId
    });
    expect(firstWrong.error).toBeNull();
    expect(firstWrong.data.current.attempts).toBe(1);
    expect(firstWrong.data.actionResult.outcome).toBe("wrong_choice");
    const retry = await a.rpc("arena_flags_answer", {
      p_session_id: sessionId, p_entry_id: target, p_choice_id: wrong!.id,
      p_answer: null, p_request_id: requestId
    });
    expect(retry.data.current.attempts).toBe(1);
    const duplicateOption = await a.rpc("arena_flags_answer", {
      p_session_id: sessionId, p_entry_id: target, p_choice_id: wrong!.id,
      p_answer: null, p_request_id: crypto.randomUUID()
    });
    expect(duplicateOption.data.current.attempts).toBe(1);
    expect(duplicateOption.data.actionResult.outcome).toBe("duplicate_choice");
    const reusedId = await a.rpc("arena_flags_answer", {
      p_session_id: sessionId, p_entry_id: target, p_choice_id: target,
      p_answer: null, p_request_id: requestId
    });
    expect(reusedId.error).not.toBeNull();

    const correct = await a.rpc("arena_flags_answer", {
      p_session_id: sessionId, p_entry_id: target, p_choice_id: target,
      p_answer: null, p_request_id: crypto.randomUUID()
    });
    expect(correct.error).toBeNull();
    expect(correct.data.score).toBe(60);
    expect((await b.rpc("arena_flags_view", { p_session_id: sessionId })).error).not.toBeNull();

    const textStart = await a.rpc("arena_flags_start", {
      p_direction: "flag_to_country", p_region: null, p_pool_tier: "easy", p_request_id: crypto.randomUUID()
    });
    expect(textStart.error).toBeNull();
    const textId = textStart.data.id as string;
    const entryId = textStart.data.current.id as string;
    const hint = await a.rpc("arena_flags_hint", { p_session_id: textId, p_entry_id: entryId, p_request_id: crypto.randomUUID() });
    expect(hint.error).toBeNull();
    expect(hint.data.current.hintUsed).toBe(true);
    const repeatedHint = await a.rpc("arena_flags_hint", { p_session_id: textId, p_entry_id: entryId, p_request_id: crypto.randomUUID() });
    expect(repeatedHint.data.hintsUsed).toBe(1);
    const skipped = await a.rpc("arena_flags_skip", { p_session_id: textId, p_entry_id: entryId, p_request_id: crypto.randomUUID() });
    expect(skipped.error).toBeNull();
    expect(skipped.data.skipped).toBe(1);
    expect(skipped.data.score).toBe(0);
    const pauseId = crypto.randomUUID();
    const paused = await a.rpc("arena_flags_pause", { p_session_id: textId, p_request_id: pauseId });
    expect(paused.error).toBeNull();
    expect(paused.data.state).toBe("paused");
    expect(paused.data.paused).toBe(true);
    const resumed = await a.rpc("arena_flags_resume", { p_session_id: textId, p_request_id: crypto.randomUUID() });
    expect(resumed.error).toBeNull();
    expect(resumed.data.state).toBe("active");
    const deleted = await a.rpc("arena_flags_delete", { p_session_id: textId, p_request_id: crypto.randomUUID() });
    expect(deleted.data.deleted).toBe(true);
    expect((await a.rpc("arena_flags_view", { p_session_id: textId })).error).not.toBeNull();
  }, 30000);

  it("keeps Capitals snapshots private, validates on the server, and makes requests idempotent", async () => {
    const a = createClient(url!, anon!, { auth: { persistSession: false } });
    const b = createClient(url!, anon!, { auth: { persistSession: false } });
    for (const client of [a, b]) {
      const signed = await client.auth.signInAnonymously();
      expect(signed.error).toBeNull();
      users.push(signed.data.user!.id);
    }
    const setup = await a.rpc("arena_capitals_setup");
    expect(setup.error).toBeNull();
    expect(setup.data.countries[0]).not.toHaveProperty("capitals");
    expect(setup.data.countries[0]).not.toHaveProperty("raw_data");
    const france = setup.data.countries.find((country: any) => country.name === "France" && country.countryToCapitalEligible && country.capitalToCountryEligible);
    if (!france) return; // Some isolated projects intentionally have no imported catalog.

    const startRequest = crypto.randomUUID();
    const params = {
      p_direction: "country_to_capital",
      p_pool_mode: "manual",
      p_selected_codes: [france.code],
      p_region: france.region,
      p_request_id: startRequest
    };
    const started = await a.rpc("arena_capitals_start", params);
    expect(started.error).toBeNull();
    expect(started.data.total).toBe(1);
    expect(started.data.current.prompt).toBe("Name a capital of France.");
    expect(started.data.current.acceptedAnswers).toBeNull();
    expect(started.data.current.sourceLinks).toEqual([]);
    const retriedStart = await a.rpc("arena_capitals_start", params);
    expect(retriedStart.data.id).toBe(started.data.id);
    const sessionId = started.data.id as string;
    const entryId = started.data.current.id as string;
    expect((await b.rpc("arena_capitals_view", { p_session_id: sessionId })).error).not.toBeNull();

    const answerRequest = crypto.randomUUID();
    const answerParams = {
      p_session_id: sessionId, p_entry_id: entryId, p_answer: "  PÁRIS ",
      p_candidate_id: null, p_request_id: answerRequest
    };
    const answer = await a.rpc("arena_capitals_answer", answerParams);
    expect(answer.error).toBeNull();
    expect(answer.data.score).toBe(100);
    expect(answer.data.current.outcome).toBe("correct");
    expect(answer.data.current.acceptedAnswers.map((item: any) => item.name)).toContain("Paris");
    const retriedAnswer = await a.rpc("arena_capitals_answer", answerParams);
    expect(retriedAnswer.data.score).toBe(100);
    const reused = await a.rpc("arena_capitals_answer", { ...answerParams, p_answer: "London" });
    expect(reused.error).not.toBeNull();

    const completed = await a.rpc("arena_capitals_next", { p_session_id: sessionId, p_request_id: crypto.randomUUID() });
    expect(completed.error).toBeNull();
    expect(completed.data.state).toBe("completed");
    expect(completed.data.finalBadge).toBe("first_run");
    expect(completed.data.topFive).toHaveLength(1);
    expect((await b.rpc("arena_capitals_results", { p_session_id: sessionId })).error).not.toBeNull();

    const reverse = await a.rpc("arena_capitals_start", {
      p_direction: "capital_to_country", p_pool_mode: "manual",
      p_selected_codes: [france.code], p_region: france.region, p_request_id: crypto.randomUUID()
    });
    expect(reverse.error).toBeNull();
    expect(reverse.data.current.prompt).toBe("Paris");
    expect(reverse.data.current.countryName).toBeNull();
    expect(reverse.data.current.countryCode).toBeNull();
    expect(reverse.data.current.sourceLinks).toEqual([]);
    const reverseAnswer = await a.rpc("arena_capitals_answer", {
      p_session_id: reverse.data.id, p_entry_id: reverse.data.current.id, p_answer: "FR",
      p_candidate_id: null, p_request_id: crypto.randomUUID()
    });
    expect(reverseAnswer.error).toBeNull();
    expect(reverseAnswer.data.score).toBe(100);
    expect(reverseAnswer.data.current.acceptedAnswers.map((item: any) => item.name)).toContain("France");
  }, 30000);

  it("reports discovered places only from the caller's correct server-side outcomes", async () => {
    const guest = createClient(url!, anon!, { auth: { persistSession: false } });
    expect((await guest.rpc("arena_discovered")).error).not.toBeNull();

    const a = createClient(url!, anon!, { auth: { persistSession: false } });
    const b = createClient(url!, anon!, { auth: { persistSession: false } });
    for (const client of [a, b]) {
      const signed = await client.auth.signInAnonymously();
      expect(signed.error).toBeNull();
      users.push(signed.data.user!.id);
    }
    const empty = await a.rpc("arena_discovered");
    expect(empty.error).toBeNull();
    expect(empty.data).toEqual({ codes: [], bySource: { flags: 0, capitals: 0, recall: 0, quiz: 0 }, total: 0 });

    const setup = await a.rpc("arena_flags_setup");
    expect(setup.error).toBeNull();
    if (!setup.data.summary.easyCount) return; // Isolated projects may not have imported country assets.
    const game = await a.rpc("arena_flags_start", {
      p_direction: "country_to_flag", p_region: null, p_pool_tier: "easy", p_request_id: crypto.randomUUID()
    });
    expect(game.error).toBeNull();
    const sessionId = game.data.id as string;
    const target = game.data.current.id as string;
    const wrong = (game.data.current.choices as { id: string }[]).find(option => option.id !== target)!;
    await a.rpc("arena_flags_answer", {
      p_session_id: sessionId, p_entry_id: target, p_choice_id: wrong.id, p_answer: null, p_request_id: crypto.randomUUID()
    });
    expect((await a.rpc("arena_discovered")).data.total).toBe(0);

    const correct = await a.rpc("arena_flags_answer", {
      p_session_id: sessionId, p_entry_id: target, p_choice_id: target, p_answer: null, p_request_id: crypto.randomUUID()
    });
    expect(correct.error).toBeNull();
    const found = await a.rpc("arena_discovered");
    expect(found.error).toBeNull();
    expect(found.data.bySource.flags).toBe(1);
    expect(found.data.total).toBe(found.data.codes.length);
    expect(found.data.codes.every((code: string) => /^[A-Z]{2}$/.test(code))).toBe(true);
    expect((await b.rpc("arena_discovered")).data.total).toBe(0);

    const abandoned = await a.rpc("arena_flags_abandon", { p_session_id: sessionId, p_request_id: crypto.randomUUID() });
    expect(abandoned.error).toBeNull();
    expect((await a.rpc("arena_discovered")).data.total).toBe(0);
  }, 30000);

  it("uses the same level curve as the app (arena_xp_rules vs src/progression.ts)", async () => {
    const client = createClient(url!, anon!, { auth: { persistSession: false } });
    const signed = await client.auth.signInAnonymously();
    expect(signed.error).toBeNull();
    users.push(signed.data.user!.id);
    const probes = [0, 1, 49, 50, 51, 139, 140, 1729, 1730, 1890, 49489, 49490, 198989, 198990, 10_000_000];
    const rules = await client.rpc("arena_xp_rules", { p_probe: probes });
    expect(rules.error).toBeNull();
    expect(rules.data.maxLevel).toBe(MAX_LEVEL);
    expect(rules.data.levels).toEqual(levelTable());
    expect(rules.data.probes).toEqual(probes.map((xp) => ({ xp, level: levelFor(xp) })));
    expect(rules.data.repeatPercent).toEqual([repeatPercent(0), repeatPercent(3), repeatPercent(6)]);
    expect(rules.data.dailyBonus).toEqual(Array.from({ length: 12 }, (_, day) => dailyBonusXp(day + 1).base));
    const anonymous = createClient(url!, anon!, { auth: { persistSession: false } });
    expect((await anonymous.rpc("arena_xp_rules")).error).not.toBeNull();
  });

  it("awards Flags XP once per ranked round and ends survival rounds at the first miss", async () => {
    const a = createClient(url!, anon!, { auth: { persistSession: false } });
    const signed = await a.auth.signInAnonymously();
    expect(signed.error).toBeNull();
    users.push(signed.data.user!.id);
    const setup = await a.rpc("arena_flags_setup");
    expect(setup.error).toBeNull();
    const regions = (setup.data.regions as { id: string; easyCount: number }[]).filter((region) => region.easyCount > 0 && region.easyCount <= 40);
    if (!regions.length) return; // Isolated projects may not have imported country assets.
    const region = regions.sort((x, y) => x.easyCount - y.easyCount)[0].id;
    const xpOf = async () => (await a.rpc("arena_dashboard")).data.profile.xp as number;
    const before = await xpOf();

    // Whole set, every flag right: +1 per flag, +10 when the set has at least 10.
    let game = await a.rpc("arena_flags_start", { p_direction: "country_to_flag", p_region: region, p_pool_tier: "easy", p_request_id: crypto.randomUUID() });
    expect(game.error).toBeNull();
    const sessionId = game.data.id as string;
    while (game.data.state === "active") {
      const entry = game.data.current.id as string;
      game = await a.rpc("arena_flags_answer", { p_session_id: sessionId, p_entry_id: entry, p_choice_id: entry, p_answer: null, p_request_id: crypto.randomUUID() });
      expect(game.error).toBeNull();
      game = await a.rpc("arena_flags_next", { p_session_id: sessionId, p_request_id: crypto.randomUUID() });
      expect(game.error).toBeNull();
    }
    const total = game.data.total as number;
    const expected = flagsRoundXp({ ranked: true, total, correct: total, correctWithoutHint: total, hintsUsed: 0 }).base;
    expect(game.data.xpGained).toBe(expected);
    expect(game.data.survival).toBe(false);
    const results = await a.rpc("arena_flags_results", { p_session_id: sessionId });
    expect(results.data.xpGained).toBe(expected);
    expect(await xpOf()).toBe(before + expected);

    // Survival: one right, then three wrong picks end the round; separate signature, cached retry.
    let survival = await a.rpc("arena_flags_start", {
      p_direction: "country_to_flag", p_region: region, p_pool_tier: "easy", p_request_id: crypto.randomUUID(), p_survival: true,
    });
    expect(survival.error).toBeNull();
    expect(survival.data.survival).toBe(true);
    expect(survival.data.poolSignature).not.toBe(game.data.poolSignature);
    const survivalId = survival.data.id as string;
    const first = survival.data.current.id as string;
    await a.rpc("arena_flags_answer", { p_session_id: survivalId, p_entry_id: first, p_choice_id: first, p_answer: null, p_request_id: crypto.randomUUID() });
    survival = await a.rpc("arena_flags_next", { p_session_id: survivalId, p_request_id: crypto.randomUUID() });
    const second = survival.data.current;
    for (const wrong of (second.choices as { id: string }[]).filter((choice) => choice.id !== second.id).slice(0, 3)) {
      survival = await a.rpc("arena_flags_answer", { p_session_id: survivalId, p_entry_id: second.id, p_choice_id: wrong.id, p_answer: null, p_request_id: crypto.randomUUID() });
    }
    const nextId = crypto.randomUUID();
    const ended = await a.rpc("arena_flags_next", { p_session_id: survivalId, p_request_id: nextId });
    expect(ended.error).toBeNull();
    expect(ended.data.state).toBe("completed");
    expect(ended.data.entries).toHaveLength(2);
    expect(ended.data.total).toBe(total);
    expect(ended.data.xpGained).toBe(1);
    const again = await a.rpc("arena_flags_next", { p_session_id: survivalId, p_request_id: nextId });
    expect(again.data).toEqual(ended.data);
    expect(await xpOf()).toBe(before + expected + 1);
    const bests = (await a.rpc("arena_personal_bests")).data as { game: string; region: string | null; survival: boolean }[];
    expect(bests.filter((best) => best.game === "flags" && best.region === region).map((best) => best.survival).sort()).toEqual([false, true]);
    const mixed = await a.rpc("arena_flags_start", {
      p_direction: "country_to_flag", p_region: region, p_pool_tier: "easy", p_request_id: crypto.randomUUID(), p_size: 10, p_survival: true,
    });
    expect(mixed.error).not.toBeNull();
  }, 60000);
});
