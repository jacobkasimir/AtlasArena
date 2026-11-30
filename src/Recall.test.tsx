import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { normalizeRecall, recallHash, type RecallEntry, type RecallSession } from "./recall-domain";
import { reloadPrefs } from "./prefs";

const api = vi.hoisted(() => ({ recallView: vi.fn(), recallStart: vi.fn(), recallAnswer: vi.fn(), recallFinish: vi.fn() }));
vi.mock("./api", () => ({ isDemo: false, DEMO_UNAVAILABLE: "ONLINE_ONLY", api }));
import Recall from "./Recall";

afterEach(() => {
  cleanup();
  Object.values(api).forEach((fn) => fn.mockReset());
  localStorage.clear();
  reloadPrefs();
});

const entry = (position: number, name: string, found: boolean): RecallEntry => ({
  position,
  region: "Europe",
  prompt: null,
  alpha2: null,
  name,
  found,
  foundAt: found ? new Date().toISOString() : null,
  matched: found ? name : null,
  lang: found ? "en" : null,
  keys: null,
});

const done: RecallSession = {
  id: "r1",
  kind: "countries",
  scope: "un",
  region: "Europe",
  size: null,
  timeLimitSeconds: null,
  state: "completed",
  endReason: "gave_up",
  badge: "unranked",
  total: 3,
  found: 1,
  createdAt: new Date().toISOString(),
  deadlineAt: null,
  serverNow: new Date().toISOString(),
  completedAt: new Date().toISOString(),
  elapsedMs: 60_000,
  ranked: false,
  best: null,
  salt: null,
  ambiguous: [],
  entries: [entry(1, "Austria", true), entry(2, "Belgium", false), entry(3, "Croatia", false)],
};

const results = async () => {
  api.recallView.mockResolvedValue(done);
  render(
    <MemoryRouter initialEntries={["/recall/results/r1"]}>
      <Routes>
        <Route path="/recall/*" element={<Recall />} />
      </Routes>
    </MemoryRouter>,
  );
  return screen.findByRole("tablist", { name: "Answers" });
};

it("shows Missed and Found as real tabs with a linked tab panel", async () => {
  await results();
  const missed = screen.getByRole("tab", { name: "Missed · 2" });
  const found = screen.getByRole("tab", { name: "Found · 1" });
  expect(missed).toHaveAttribute("aria-selected", "true");
  expect(found).toHaveAttribute("aria-selected", "false");
  expect(missed).not.toHaveAttribute("aria-pressed");
  expect(found).not.toHaveAttribute("aria-pressed");
  expect(missed).toHaveAttribute("tabindex", "0");
  expect(found).toHaveAttribute("tabindex", "-1");
  const panel = screen.getByRole("tabpanel");
  expect(missed).toHaveAttribute("aria-controls", panel.id);
  expect(panel).toHaveAttribute("aria-labelledby", missed.id);
  expect(panel).toHaveTextContent("Belgium");
  expect(panel).not.toHaveTextContent("Austria");
});

it("moves between tabs with the arrow keys, Home and End", async () => {
  await results();
  const missed = screen.getByRole("tab", { name: "Missed · 2" });
  const found = screen.getByRole("tab", { name: "Found · 1" });
  missed.focus();
  fireEvent.keyDown(missed, { key: "ArrowRight" });
  expect(found).toHaveFocus();
  expect(found).toHaveAttribute("aria-selected", "true");
  expect(found).toHaveAttribute("tabindex", "0");
  expect(missed).toHaveAttribute("tabindex", "-1");
  expect(screen.getByRole("tabpanel")).toHaveTextContent("Austria");
  expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", found.id);
  fireEvent.keyDown(found, { key: "ArrowRight" });
  expect(missed).toHaveFocus();
  fireEvent.keyDown(missed, { key: "ArrowLeft" });
  expect(found).toHaveFocus();
  fireEvent.keyDown(found, { key: "Home" });
  expect(missed).toHaveFocus();
  expect(missed).toHaveAttribute("aria-selected", "true");
  fireEvent.keyDown(missed, { key: "End" });
  expect(found).toHaveFocus();
});

it("selects a tab on click", async () => {
  await results();
  fireEvent.click(screen.getByRole("tab", { name: "Found · 1" }));
  expect(screen.getByRole("tab", { name: "Found · 1" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tabpanel")).toHaveTextContent("Austria");
});

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/recall/*" element={<Recall />} />
        <Route path="/recall" element={<p>Setup page</p>} />
      </Routes>
    </MemoryRouter>,
  );

it("shows the results screen: found of total, time, practice badge for samples, Missed first, XP and Play again", async () => {
  api.recallView.mockResolvedValue({ ...done, size: 3, xpGained: 0 });
  api.recallStart.mockResolvedValue({ ...done, id: "r2", state: "active" });
  at("/recall/results/r1");
  expect(await screen.findByRole("heading", { level: 1, name: "Recall results" })).toBeInTheDocument();
  expect(screen.getByText(/Practice · not ranked/)).toBeInTheDocument();
  expect(screen.getByText("Round complete")).toBeInTheDocument();
  expect(screen.getByText("1:00", { selector: "dd *, dd" })).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Missed · 2" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByTestId("xp-earned")).toHaveTextContent("Random samples are practice and earn no XP.");
  fireEvent.click(screen.getByRole("button", { name: /Play again/ }));
  await waitFor(() => expect(api.recallStart).toHaveBeenCalledTimes(1));
  expect(api.recallStart.mock.calls[0][0]).toMatchObject({ kind: "countries", scope: "un", region: "Europe", size: 3 });
});

it("marks a ranked new best and leaves out the practice badge", async () => {
  api.recallView.mockResolvedValue({ ...done, ranked: true, badge: "new_best", found: 3, endReason: "all_found",
    entries: done.entries.map((item) => ({ ...item, found: true, matched: item.name, lang: "en" as const })) });
  at("/recall/results/r1");
  expect(await screen.findByText(/New personal best/)).toBeInTheDocument();
  expect(screen.queryByText(/not ranked/)).not.toBeInTheDocument();
  expect(screen.getByText("Perfect recall!")).toBeInTheDocument();
});

const SALT = "0123456789abcdef";
const keyed = async (position: number, name: string): Promise<RecallEntry> => ({
  ...entry(position, name, false),
  name: null,
  keys: [{ h: await recallHash(SALT, normalizeRecall(name)), l: "en", x: [] }],
});
const activeRound = async (): Promise<RecallSession> => ({
  ...done,
  id: "p1",
  state: "active",
  endReason: null,
  badge: null,
  found: 0,
  completedAt: null,
  elapsedMs: null,
  salt: SALT,
  entries: [await keyed(1, "Austria"), await keyed(2, "Belgium")],
  total: 2,
});

it("plays inside the game shell: typed names are matched by hash, confirmed by the server and rolled back when refused", async () => {
  api.recallView.mockResolvedValue(await activeRound());
  api.recallAnswer
    .mockResolvedValueOnce({ status: "found", name: "Austria", alpha2: "AT", matched: "Austria", lang: "en", state: "active" })
    .mockResolvedValueOnce({ status: "not_found" });
  at("/recall/play/p1");
  const input = await screen.findByLabelText("Type a country");
  expect(screen.getByRole("heading", { level: 1, name: "Countries of Europe" })).toBeInTheDocument();
  const progress = screen.getByRole("progressbar", { name: "Found" });
  fireEvent.change(input, { target: { value: "austria" } });
  await waitFor(() => expect(api.recallAnswer).toHaveBeenCalledWith("p1", 1, "austria"));
  await waitFor(() => expect(progress).toHaveAttribute("aria-valuenow", "1"));
  expect(within(screen.getByRole("list", { name: "Recently found" })).getByText("austria", { exact: false })).toBeInTheDocument();

  fireEvent.change(input, { target: { value: "Belgium" } });
  await waitFor(() => expect(api.recallAnswer).toHaveBeenCalledWith("p1", 2, "Belgium"));
  expect(await screen.findByText("“Belgium” could not be confirmed. Try another spelling.")).toBeInTheDocument();
  expect(progress).toHaveAttribute("aria-valuenow", "1");

  fireEvent.change(input, { target: { value: "Narnia" } });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(await screen.findByText("“Narnia” isn't in this set.")).toBeInTheDocument();
  expect(input).toHaveClass("is-shaking");
});

it("asks before leaving and before giving up", async () => {
  api.recallView.mockResolvedValue(await activeRound());
  api.recallFinish.mockResolvedValue(undefined);
  at("/recall/play/p1");
  const input = await screen.findByLabelText("Type a country");
  fireEvent.click(screen.getByRole("button", { name: /Save and leave/ }));
  const dialog = screen.getByRole("dialog", { name: "Leave this round?" });
  fireEvent.click(within(dialog).getByRole("button", { name: "Keep going" }));
  await waitFor(() => expect(input).toHaveFocus());

  fireEvent.click(screen.getByRole("button", { name: "Give up" }));
  const keep = screen.getByRole("button", { name: "Keep going" });
  await waitFor(() => expect(keep).toHaveFocus());
  fireEvent.click(within(screen.getByRole("group", { name: "Give up?" })).getByRole("button", { name: "Give up" }));
  await waitFor(() => expect(api.recallFinish).toHaveBeenCalledWith("p1"));
});
