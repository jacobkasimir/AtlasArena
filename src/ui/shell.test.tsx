import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { GameShell } from "./GameShell";
import { PageTransition } from "./PageTransition";
import { EmptyState, ErrorState, LoadingState, Skeleton, StatusMessage } from "./States";

afterEach(cleanup);

it("GameShell renders header, status row and stage in the game tone", () => {
  const onExit = vi.fn();
  const { container } = render(
    <GameShell
      game="quiz"
      mode="Timed quiz"
      difficulty="Hard"
      progress={{ done: 3, total: 10, label: "Questions" }}
      score={240}
      streak={4}
      lives={{ left: 2, max: 3 }}
      timer={{ msLeft: 30_000, totalMs: 60_000, calm: false }}
      onExit={onExit}
      aside={<p>Sidebar</p>}
    >
      <p>Stage</p>
    </GameShell>,
  );
  expect(container.firstChild).toHaveClass("ui-shell", "tone-quiz", "has-aside");
  expect(screen.getByRole("heading", { level: 1, name: "Timed quiz" })).toBeInTheDocument();
  expect(screen.getByText("Hard")).toBeInTheDocument();
  expect(screen.getByRole("progressbar", { name: "Questions" })).toHaveAttribute("aria-valuenow", "3");
  expect(screen.getByText("240")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent("4 in a row");
  expect(screen.getByLabelText("2 of 3 lives left")).toBeInTheDocument();
  expect(screen.getByRole("timer")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Pause/ })).toBeNull(); // no fake pause
  fireEvent.click(screen.getByRole("button", { name: "Exit" }));
  expect(onExit).toHaveBeenCalledOnce();
  expect(screen.getByRole("complementary")).toHaveTextContent("Sidebar");
});

it("GameShell shows Pause / Resume only when the game supports it", () => {
  const onPause = vi.fn();
  const { rerender } = render(
    <GameShell game="flags" mode="Flag → Country" onPause={onPause} titleLevel={2}>
      <h1>Question</h1>
    </GameShell>,
  );
  expect(screen.getByRole("heading", { level: 2, name: "Flag → Country" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Pause" }));
  expect(onPause).toHaveBeenCalledOnce();
  rerender(
    <GameShell game="flags" mode="Flag → Country" onPause={onPause} paused>
      <p>Paused</p>
    </GameShell>,
  );
  expect(screen.getByRole("button", { name: "Resume" })).toHaveAttribute("aria-pressed", "true");
});

function Nav() {
  const navigate = useNavigate();
  return <button onClick={() => navigate("/b")}>Go</button>;
}

it("PageTransition restarts its animation on navigation without re-mounting or moving focus", () => {
  render(
    <MemoryRouter initialEntries={["/a"]}>
      <PageTransition>
        <input aria-label="Kept" defaultValue="" />
        <Nav />
      </PageTransition>
    </MemoryRouter>,
  );
  const input = screen.getByLabelText("Kept") as HTMLInputElement;
  fireEvent.change(input, { target: { value: "typed" } });
  const page = input.parentElement!;
  expect(page).not.toHaveClass("is-entering");
  const go = screen.getByRole("button", { name: "Go" });
  go.focus();
  act(() => go.click());
  expect(page).toHaveClass("is-entering");
  expect(page).toHaveAttribute("data-path", "/b");
  expect((screen.getByLabelText("Kept") as HTMLInputElement).value).toBe("typed");
  expect(document.activeElement).toBe(go);
});

it("States render one consistent look", () => {
  const retry = vi.fn();
  render(
    <>
      <LoadingState label="Loading flags…" />
      <Skeleton lines={2} label="Loading stats…" />
      <ErrorState title="Couldn't load" message="Network down" retry={retry} />
      <EmptyState icon="flag" title="No rounds yet" action={<button>Start</button>}>
        Play one.
      </EmptyState>
      <StatusMessage kind="success">Saved</StatusMessage>
    </>,
  );
  expect(screen.getByText("Loading flags…")).toBeInTheDocument();
  expect(screen.getByText("Loading stats…").closest("[aria-busy]")).toHaveAttribute("aria-busy", "true");
  expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
  expect(screen.getByRole("heading", { name: "No rounds yet" })).toBeInTheDocument();
  expect(screen.getByText("Saved").closest("[role=status]")).toHaveAttribute("data-kind", "success");
});
