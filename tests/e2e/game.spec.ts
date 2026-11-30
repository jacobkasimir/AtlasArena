import { expect, test, type Page } from "@playwright/test";

// This spec drives the desktop app (also at phone sizes in the "mobile" project). On a phone, Auto view mode
// opens the phone app at /phone, so pin the desktop view – except in the test that checks that redirect.
test.beforeEach(async ({ page }, info) => {
  if (info.title.startsWith("phones open the phone app")) return;
  await page.addInitScript(() => localStorage.setItem("atlas-view-mode", "desktop"));
});

test("phones open the phone app in Auto view mode", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "phone detection needs a touch-only phone");
  await page.goto("/");
  await expect(page).toHaveURL(/\/phone\//);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

async function startGuest(page:Page){
  await page.goto("/");
  await page.getByLabel("Username").fill(`Explorer${Math.floor(Math.random()*100000)}`);
  await page.getByRole("button", { name: "Continue to Atlas Arena" }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

/** Play page → Quiz → quiz setup (mode cards, difficulty, topic). */
async function openQuiz(page:Page, mode?: "classic"|"practice"|"timed"|"endless"){
  await openGame(page, "Quiz");
  await expect(page).toHaveURL(/\/quiz/);
  if (mode) await page.locator(`input[name="mode"][value="${mode}"]`).check({force:true});
  await page.getByRole("button", { name: "Start game", exact: true }).click();
  await expect(page.locator("button.answer").first()).toBeVisible();
}

/** Main navigation → Play page (/games) → the game's Play button. Works with header nav and bottom tabs. */
async function openGame(page:Page, game:string){
  await page.getByRole("link", { name: "Play", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByRole("link", { name: `Play ${game}`, exact: true }).click();
}

test("primary navigation reaches every section", async ({ page }) => {
  await startGuest(page);
  for (const [name, path] of [["Play","/games"],["Explorer","/explorer"],["Challenges","/challenges"],["Statistics","/statistics"],["Home","/home"]] as const) {
    await page.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
  await page.goto("/profile#achievements");
  await expect(page).toHaveURL(/\/achievements$/);
  await expect(page.getByRole("link", { name: "Play now" })).toBeVisible();
});

test("guest completes Classic, reviews results, refreshes without extra XP", async ({ page }) => {
  await startGuest(page);
  await openQuiz(page);
  await page.screenshot({path:`test-results/atlas-game-${test.info().project.name}.png`});
  for (let i = 0; i < 10; i++) {
    await page.locator("button.answer").first().click();
    if (i < 9) await page.getByRole("button", { name: "Next question", exact: false }).click();
    else await page.getByRole("button", { name: /See results/ }).click();
  }
  await expect(page).toHaveURL(/\/results\//);
  await expect(page.getByText("Your answer review", { exact: true })).toBeVisible();
  const xpValue = page.getByText(/XP earned/).getByText(/\+[\d,]+ XP/);
  const xp = await xpValue.innerText();
  await page.reload();
  await expect(page.getByText(/XP earned/).getByText(/\+[\d,]+ XP/)).toHaveText(xp);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("Practice has no countdown", async ({ page }) => {
  await startGuest(page);
  await openQuiz(page, "practice");
  await expect(page.getByText("Time left", { exact: true })).toHaveCount(0);
});

test("Timed completes after the actual demo deadline", async ({ page }) => {
  await startGuest(page);
  await openQuiz(page, "timed");
  await expect(page.getByText("Time left", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/results\//, { timeout: 70000 });
});

test("demo does not pretend to provide admin operations", async ({ page }) => {
  await startGuest(page);
  await page.goto("/admin");
  await expect(page.getByText(/Administration requires Supabase/)).toBeVisible();
});

test("home stays within desktop, tablet, and narrow phone viewports", async ({ page }) => {
  await page.setViewportSize({width:320,height:780});
  await startGuest(page);
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({width,height:900});
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width===320||width===1440) await page.screenshot({path:`test-results/atlas-home-${width}-${test.info().project.name}.png`});
  }
});

test("number keys can select an answer", async ({ page }) => {
  await startGuest(page);
  await openQuiz(page);
  await page.locator(".quiz-prompt").click();
  await page.keyboard.press("1");
  await expect(page.locator(".quiz-feedback")).toBeVisible();
  await expect(page.getByRole("button", { name: "Next question", exact: false })).toBeVisible();
});

test("Explorer map and list stay in sync, filter, open details, and stay usable in both themes on a phone", async ({ page }) => {
  await startGuest(page);
  await page.getByRole("link", { name: "Explorer", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Every place has a story." })).toBeVisible();
  await expect(page.locator(".country-card").first()).toBeVisible();

  // World map (lazy chunk): zoom limits, read-only, with attribution.
  await expect(page.getByRole("img", { name: /^World map/ })).toBeVisible();
  await expect(page.getByText("Borders simplified.", { exact: false })).toBeVisible();
  const zoomOut = page.getByRole("button", { name: "Zoom out" });
  await expect(zoomOut).toBeDisabled();
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(zoomOut).toBeEnabled();
  await page.getByRole("button", { name: "Reset map view" }).click();
  await expect(zoomOut).toBeDisabled();

  // Clicking a place on the map opens its details and selects it in the URL.
  const shape = page.locator(".explorer-map-shapes path[data-code]").first();
  const code = await shape.getAttribute("data-code");
  await shape.dispatchEvent("click");
  await expect(page).toHaveURL(new RegExp(`place=${code}`));
  await expect(page.locator(".explorer-detail")).toBeVisible();
  await expect(page.locator(".explorer-map-outline.is-selected")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator(".explorer-detail")).toHaveCount(0);

  // Region filter and sort (list = keyboard path).
  const regions = page.getByRole("group", { name: "Region" });
  await regions.getByRole("button").nth(1).click();
  await expect(page.locator(".explorer-meta [role=status]")).toContainText("of");
  await expect(page.locator(".explorer-map-shapes path.is-dimmed").first()).toBeAttached();
  await page.getByRole("button", { name: "Sort by region" }).click();
  await page.locator(".country-card").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".explorer-detail h2")).toBeFocused();
  await page.screenshot({ path: `test-results/atlas-explorer-detail-${test.info().project.name}.png` });
  await page.keyboard.press("Escape");

  for (const theme of ["light", "dark"]) {
    await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.screenshot({ path: `test-results/atlas-explorer-${theme}-${test.info().project.name}.png` });
  }

  await page.setViewportSize({ width: 320, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.locator(".country-card").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.screenshot({ path: `test-results/atlas-explorer-mobile-${test.info().project.name}.png` });
});

/** Status line of the Flags feedback banner (the page has other, empty live regions too). */
const flagsFeedback = (page: Page) => page.locator(".geo-feedback [role=status]");

test("Flags keeps its option grid and feedback stable across a reload", async ({ page }) => {
  await startGuest(page);
  await openGame(page, "Flags");
  await expect(page.getByRole("heading", { level: 1, name: "Know your flags?" })).toBeVisible();
  const start = page.getByRole("button", { name: "Start round", exact: true });
  const regions = page.getByRole("group", { name: "Region" });
  await regions.getByRole("button", { name: /^Asia/ }).click();
  await expect(regions.getByRole("button", { name: /^Asia/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /^Country → Flag/ })).toContainText("2 flags");
  await regions.getByRole("button", { name: /^Whole world/ }).click();
  await expect(page.getByRole("button", { name: /^Country → Flag/ })).toContainText("12 flags");
  const difficulty = page.getByRole("group", { name: "Difficulty" });
  await difficulty.getByRole("button", { name: /^All/ }).click();
  await difficulty.getByRole("button", { name: /^Well-known/ }).click();
  await expect(difficulty.getByRole("button", { name: /^Well-known/ })).toHaveAttribute("aria-pressed", "true");
  await start.click();
  await expect(page.getByText("Find this country’s flag", { exact: true })).toBeVisible();
  const target = await page.evaluate(() => {
    const store = JSON.parse(localStorage.getItem("atlas-flags-demo-v1") || "{}");
    const session = store.sessions.at(-1);
    const target = session.current.id;
    const options = [...session.entries].sort((a, b) => a.choicePosition - b.choicePosition);
    return { target, wrongPosition: options.findIndex(entry => entry.id !== target) + 1,
      rightPosition: options.findIndex(entry => entry.id === target) + 1 };
  });
  await page.getByRole("button", { name: "Flag option 1", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Flag option 2", exact: true })).toBeFocused();
  await page.getByRole("button", { name: `Flag option ${target.wrongPosition}`, exact: true }).click();
  await expect(flagsFeedback(page)).toContainText("2 attempts remaining");
  await expect(page.getByRole("button", { name: new RegExp(`^Flag option ${target.wrongPosition}, incorrect selection`) })).toBeDisabled();
  await page.reload();
  await expect(flagsFeedback(page)).toContainText("2 attempts remaining");
  await page.getByRole("button", { name: `Flag option ${target.rightPosition}`, exact: true }).click();
  await expect(flagsFeedback(page)).toContainText("Correct · second try · 60 points");
  await page.getByRole("button", { name: "Next flag" }).click();
  await expect(page.getByText("Flag 2 of 12")).toBeVisible();
  for (const theme of ["light", "dark"]) {
    await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  }
  await page.setViewportSize({ width: 320, height: 780 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("Save and leave pauses the clock and saved rounds can be discarded", async ({ page }) => {
  await startGuest(page);
  await openGame(page, "Flags");
  await page.getByRole("button", { name: "Start round", exact: true }).click();
  await expect(page.getByRole("button",{name:"Save and leave"})).toBeVisible();
  await page.waitForTimeout(1100);
  await page.getByRole("button",{name:"Save and leave"}).click();
  await expect(page.getByRole("heading",{name:"Unfinished rounds"})).toBeVisible();
  await expect(page.getByRole("link",{name:"Resume"})).toBeVisible();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("atlas-flags-demo-v1")||"{}").sessions.at(-1));
  expect(saved.state).toBe("paused");
  const elapsed=saved.elapsedMs;
  await page.waitForTimeout(1000);
  const stillPaused=await page.evaluate(()=>JSON.parse(localStorage.getItem("atlas-flags-demo-v1")||"{}").sessions.at(-1));
  expect(stillPaused.elapsedMs).toBe(elapsed);
  await page.getByRole("button",{name:"Discard",exact:true}).click();
  const confirm = page.getByRole("dialog");
  if (await confirm.isVisible().catch(() => false)) await confirm.getByRole("button").filter({ hasText: /Discard|Delete/ }).first().click();
  await expect(page.getByText("None – rounds are saved automatically", { exact: false })).toBeVisible();
});

test("Flag to Country supports hints, skip, and result review without XP", async ({ page }) => {
  await startGuest(page);
  await openGame(page, "Flags");
  await page.getByRole("button", { name: /^Flag → Country/ }).click();
  await page.getByRole("button", { name: "Start round", exact: true }).click();
  await expect(page.getByRole("button", { name: /Show region hint/ })).toBeVisible();
  await page.getByRole("button", { name: /Show region hint/ }).click();
  await expect(page.getByText(/^Region:/)).toBeVisible();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(flagsFeedback(page)).toContainText("Skipped · 0 points");
  for (let i = 1; i < 12; i++) {
    await page.getByRole("button", { name: "Next flag" }).click();
    await page.getByRole("button", { name: "Skip", exact: true }).click();
  }
  await page.getByRole("button", { name: "View results" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Flags results" })).toBeVisible();
  await expect(page.getByText("First run for this setup", { exact: false })).toBeVisible();
  await expect(page.getByText("Points of 1,160: 0")).toBeAttached();
  await expect(page.getByText("Region hints used: 1.")).toBeVisible();
  await expect(page.getByText("This round earned no XP.", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your answer review" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
