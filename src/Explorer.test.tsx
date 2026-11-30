import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Explorer from "./Explorer";
import type { ExplorerCountry } from "./domain";

const { explore, discovered } = vi.hoisted(() => ({ explore: vi.fn(), discovered: vi.fn() }));
vi.mock("./api", () => ({ api: { explore, discovered } }));

const catalog: ExplorerCountry[] = [
  {
    code: "CA", name: "Canada", officialName: "Canada", capital: "Ottawa", region: "North America",
    currency: "Canadian dollar", flag: "Maple leaf", difficulty: "easy",
    codeAlpha3: "CAN", borders: ["USA"],
    catalogKind: "iso_alpha2", flagSvgUrl: "https://flags.restcountries.com/ca.svg", population: 40000000,
    areaKm2: 9984670, languages: ["English", "French"], translations: { fr: "Canada français" },
    currencies: [{ code: "CAD", name: "Canadian dollar", symbol: "$" }],
    neighbors: [{ alpha3: "USA", code: "US", name: "United States" }],
    memberships: [{ name: "United Nations", member: true }], callingCodes: ["+1"], topLevelDomains: [".ca"],
    wikipediaUrl: "https://en.wikipedia.org/wiki/Canada", googleMapsUrl: "https://www.google.com/maps/place/Canada",
    practiceQuestionCount: 4,
  },
  {
    code: "US", name: "United States", officialName: "United States of America", capital: "Washington, D.C.", region: "North America",
    currency: "United States dollar", flag: null, difficulty: "easy",
    codeAlpha3: "USA", borders: [],
    catalogKind: "iso_alpha2", flagEmoji: "🇺🇸", practiceQuestionCount: 1,
  },
];

const france: ExplorerCountry = {
  code: "FR", name: "France", officialName: "French Republic", capital: "Paris", region: "Europe",
  currency: "Euro", flag: null, difficulty: "easy", codeAlpha3: "FRA", borders: [], catalogKind: "iso_alpha2",
};
const tuvalu: ExplorerCountry = {
  code: "TV", name: "Tuvalu", officialName: "Tuvalu", capital: "Funafuti", region: "Oceania",
  currency: null, flag: null, difficulty: "hard", codeAlpha3: "TUV", borders: [], catalogKind: "iso_alpha2",
};
const monaco: ExplorerCountry = {
  code: "MC", name: "Monaco", officialName: "Principality of Monaco", capital: "Monaco", region: "Europe",
  currency: "Euro", flag: null, difficulty: "medium", codeAlpha3: "MCO", borders: ["FRA"], catalogKind: "iso_alpha2",
};

beforeEach(() => { discovered.mockRejectedValue(new Error("ONLINE_ONLY")); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const openCard = (name: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name} – show details`) }));
const panel = () => document.querySelector<HTMLElement>(".explorer-detail")!;
const shape = (code: string) => document.querySelector<SVGElement>(`.explorer-map-shapes [data-code="${code}"]`);
const findMap = () => screen.findByRole("img", { name: /^World map/ });

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.search}</output>;
}
function renderExplorer(entry = "/explorer") {
  return render(<MemoryRouter initialEntries={[entry]}><Explorer /><Where /></MemoryRouter>);
}

it("shows flag cards and opens a detail view with facts, neighbours, links and practice", async () => {
  explore.mockResolvedValue(catalog);
  render(<MemoryRouter><Explorer /></MemoryRouter>);

  expect(await screen.findByText("Showing 1–2 of 2 places")).toBeInTheDocument();
  expect(screen.getByText("Ottawa")).toBeInTheDocument();
  expect(document.querySelector(".explorer-detail")).not.toBeInTheDocument();
  openCard("Canada");
  const region = screen.getByRole("region", { name: "Canada" });
  expect(region).toHaveTextContent("Ottawa");
  expect(screen.getByText("Practice this place")).toBeInTheDocument();
  expect(screen.getByText("9,984,670 km²")).toBeInTheDocument();
  expect(screen.getByText("40,000,000")).toBeInTheDocument();
  expect(screen.getByText("UN member")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Open in Google Maps/ })).toHaveAttribute("href", "https://www.google.com/maps/place/Canada");
  expect(screen.getByText(/not been independently verified/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Flags of North America" })).toHaveAttribute("href", "/flags?mode=flag_to_country&region=North+America");

  fireEvent.click(screen.getByRole("button", { name: "Show United States (USA)" }));
  expect(panel()).toHaveTextContent("United States of America");
  expect(screen.getByText(/Practice needs 4 published questions/)).toBeInTheDocument();
  fireEvent.keyDown(window, { key: "Escape" });
  await waitFor(() => expect(document.querySelector(".explorer-detail")).not.toBeInTheDocument());

  const sortRegion = screen.getByRole("button", { name: "Sort by region" });
  fireEvent.click(sortRegion);
  expect(sortRegion).toHaveAttribute("aria-pressed", "true");
});

it("keeps every catalog entry searchable and gives only the first visible flag high priority", async () => {
  explore.mockResolvedValue(catalog);
  render(<MemoryRouter><Explorer /></MemoryRouter>);

  const firstFlag = await screen.findByAltText("Flag of Canada");
  expect(firstFlag).toHaveAttribute("loading", "eager");
  expect(firstFlag).toHaveAttribute("fetchpriority", "high");
  const search = screen.getByPlaceholderText("Try Canada, Ottawa, or CA…");
  fireEvent.change(search, { target: { value: "washington" } });
  await waitFor(() => expect(screen.getByText("Showing 1–1 of 1 places")).toBeInTheDocument());
  expect(screen.getByText("United States")).toBeInTheDocument();
});

it("resolves neighbour codes from the full catalog and steps through places", async () => {
  const fullCatalog = [
    { ...catalog[0], borders: ["FRA", "ZZZ"] },
    ...Array.from({ length: 23 }, (_, index): ExplorerCountry => ({
      code: `X${String(index).padStart(2, "0")}`, codeAlpha3: `X${String(index).padStart(2, "0")}X`,
      name: `Catalog entry ${String(index).padStart(2, "0")}`, officialName: "Catalog entry",
      capital: null, region: "Test region", currency: null, flag: null, difficulty: "easy",
    })),
    { ...catalog[1], code: "FR", codeAlpha3: "FRA", name: "France", officialName: "French Republic", borders: null },
  ];
  explore.mockResolvedValue(fullCatalog);
  render(<MemoryRouter initialEntries={["/explorer"]}><Explorer /></MemoryRouter>);

  expect(await screen.findByText("Showing 1–24 of 25 places")).toBeInTheDocument();
  openCard("Canada");
  expect(screen.getByText("ZZZ")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Show France (FRA)" }));
  expect(panel()).toHaveTextContent("French Republic");
  expect(screen.getByText("Border data not available")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Previous place" }));
  expect(panel()).toHaveTextContent("Catalog entry 22");
});

it("uses q and place on direct open and distinguishes missing border data from no land borders", async () => {
  explore.mockResolvedValue([
    { ...catalog[0], codeAlpha3: "CAN", borders: null },
    { ...catalog[1], code: "FR", codeAlpha3: "FRA", name: "France", borders: [] },
  ]);
  render(<MemoryRouter initialEntries={["/explorer?q=FR&place=FR"]}><Explorer /></MemoryRouter>);

  expect(await screen.findByText("Showing 1–1 of 1 places")).toBeInTheDocument();
  expect(screen.getByPlaceholderText("Try Canada, Ottawa, or CA…")).toHaveValue("FR");
  expect(screen.getByRole("region", { name: "France" })).toBeInTheDocument();
  expect(screen.getByText("No land borders")).toBeInTheDocument();
});

it("shows recognized country names for known Alpha-3 codes missing from the catalog", async () => {
  explore.mockResolvedValue([{
    ...catalog[0], codeAlpha3: "AFG", borders: ["IRN", "PAK", "TKM", "UZB", "TJK", "CHN"],
  }]);
  render(<MemoryRouter><Explorer /></MemoryRouter>);
  expect(await screen.findByText("Showing 1–1 of 1 places")).toBeInTheDocument();
  openCard("Canada");
  for (const neighbor of ["Iran (IRN)", "Pakistan (PAK)", "Turkmenistan (TKM)", "Uzbekistan (UZB)", "Tajikistan (TJK)", "China (CHN)"]) {
    expect(screen.getByText(neighbor)).toBeInTheDocument();
  }
});

it("keeps list, map and panel in sync through ?place=", async () => {
  explore.mockResolvedValue([...catalog, france]);
  renderExplorer();
  await findMap();
  await waitFor(() => expect(shape("CA")).not.toBeNull());

  // Map → panel + URL + list
  fireEvent.click(shape("CA")!);
  expect(screen.getByRole("region", { name: "Canada" })).toBeInTheDocument();
  expect(screen.getByTestId("where")).toHaveTextContent("?place=CA");
  expect(shape("CA")).toHaveClass("is-selected");
  expect(screen.getByRole("button", { name: /^Canada – show details/ })).toHaveClass("is-selected");
  // Neighbours are tinted on the map; a neighbour chip selects on the map.
  expect(shape("US")).toHaveClass("is-neighbour");
  fireEvent.click(screen.getByRole("button", { name: "Show United States (USA)" }));
  expect(screen.getByTestId("where")).toHaveTextContent("?place=US");
  expect(shape("US")).toHaveClass("is-selected");
  expect(shape("CA")).not.toHaveClass("is-selected");

  // List → map
  openCard("France");
  expect(shape("FR")).toHaveClass("is-selected");
  expect(screen.getByRole("img", { name: /France selected/ })).toBeInTheDocument();

  // Practise links into the existing setups
  expect(screen.getByRole("link", { name: "Flag of France" })).toHaveAttribute("href", "/flags?mode=flag_to_country&pool=manual&picks=FR");
  expect(screen.getByRole("link", { name: "Capital of France" })).toHaveAttribute("href", "/capitals?mode=country_to_capital&pool=manual&picks=FR");
  expect(screen.getByRole("link", { name: "Capitals of Europe" })).toHaveAttribute("href", "/capitals?mode=country_to_capital&region=Europe");

  fireEvent.click(screen.getByRole("button", { name: "Close details" }));
  expect(screen.getByTestId("where")).not.toHaveTextContent("place=");
  expect(shape("FR")).not.toHaveClass("is-selected");
});

it("opens ?place= on direct load, marks places without geometry and draws microstates as dots", async () => {
  explore.mockResolvedValue([...catalog, france, tuvalu, monaco]);
  renderExplorer("/explorer?place=TV");
  await findMap();
  expect(await screen.findByText("Not on the map")).toBeInTheDocument();
  const dot = document.querySelector('.explorer-map-dots [data-code="MC"]');
  expect(dot).not.toBeNull();
  const hit = dot!.querySelector(".explorer-map-dot-hit")!;
  // 12 px radius at 1 map unit per px in jsdom (no layout) → 24 px hit area
  expect(Number(hit.getAttribute("r"))).toBeGreaterThanOrEqual(12);
  fireEvent.click(dot!);
  expect(screen.getByRole("region", { name: "Monaco" })).toBeInTheDocument();
  expect(screen.queryByText("Not on the map")).not.toBeInTheDocument();
});

it("tints discovered places and shows x of y discovered per region", async () => {
  discovered.mockResolvedValue({ codes: ["CA", "FR"], bySource: { flags: 2, capitals: 0, recall: 0, quiz: 0 }, total: 2 });
  explore.mockResolvedValue([...catalog, france, monaco]);
  renderExplorer();
  await findMap();
  await waitFor(() => expect(shape("CA")).toHaveClass("is-discovered"));
  expect(shape("US")).not.toHaveClass("is-discovered");
  expect(screen.getByRole("list", { name: "Map legend" })).toHaveTextContent("Discovered");
  expect(screen.getByRole("list", { name: "Map legend" })).toHaveTextContent("Not discovered yet");
  expect(document.querySelector(".explorer-discovery-total")).toHaveTextContent("2 of 4 places discovered");
  const byRegion = screen.getByRole("list", { name: "Discovered places by region" });
  expect(within(byRegion).getAllByText("1 of 2 discovered")).toHaveLength(2); // North America, Europe
  expect(screen.getByRole("button", { name: "Europe, 1 of 2 discovered" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Canada – show details \(discovered\)/ })).toBeInTheDocument();
  openCard("Canada");
  expect(within(panel()).getByText("Discovered")).toBeInTheDocument();
});

it("hides discovered marks when they are unavailable", async () => {
  explore.mockResolvedValue([...catalog, france]);
  renderExplorer();
  await findMap();
  await waitFor(() => expect(shape("CA")).not.toBeNull());
  expect(shape("CA")).not.toHaveClass("is-discovered");
  expect(screen.getByRole("list", { name: "Map legend" })).not.toHaveTextContent("Discovered");
  expect(document.querySelector(".explorer-discovery-total")).not.toBeInTheDocument();
  expect(screen.queryByText("Discovered")).not.toBeInTheDocument();
});

it("dims other regions on the map when a region is chosen and offers region practice", async () => {
  explore.mockResolvedValue([...catalog, france, monaco]);
  renderExplorer();
  await findMap();
  await waitFor(() => expect(shape("FR")).not.toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "Europe, 2 places" }));
  expect(screen.getByText("Showing 1–2 of 2 places")).toBeInTheDocument();
  expect(shape("FR")).not.toHaveClass("is-dimmed");
  expect(shape("CA")).toHaveClass("is-dimmed");
  expect(screen.getByRole("img", { name: /Europe highlighted/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reset map view to Europe" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Flags of Europe" })).toHaveAttribute("href", "/flags?mode=flag_to_country&region=Europe");
  // The view zoomed in to fit Europe (no animation in jsdom without layout).
  await waitFor(() => expect(screen.getByText(/^Zoom /).textContent).not.toBe("Zoom 1.0×"));
  fireEvent.click(screen.getByRole("button", { name: "All regions 4" }));
  expect(shape("CA")).not.toHaveClass("is-dimmed");
});

it("zoom buttons respect the limits", async () => {
  explore.mockResolvedValue(catalog);
  renderExplorer();
  await findMap();
  const zoomOut = screen.getByRole("button", { name: "Zoom out" });
  const zoomIn = screen.getByRole("button", { name: "Zoom in" });
  expect(zoomOut).toBeDisabled();
  for (let i = 0; i < 6; i++) await act(async () => { fireEvent.click(zoomIn); await new Promise(resolve => setTimeout(resolve, 320)); });
  await waitFor(() => expect(zoomIn).toBeDisabled());
  expect(screen.getByText("Zoom 16×")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Reset map view" }));
  await waitFor(() => expect(zoomOut).toBeDisabled());
}, 10_000);

it("keeps the list as the full keyboard path and highlights the focused card on the map", async () => {
  explore.mockResolvedValue([...catalog, france]);
  renderExplorer();
  await findMap();
  await waitFor(() => expect(shape("FR")).not.toBeNull());
  // Map shapes are not tab stops.
  expect(document.querySelectorAll(".explorer-map-svg [tabindex]").length).toBe(0);
  const card = screen.getByRole("button", { name: /^France – show details/ });
  act(() => card.focus());
  await waitFor(() => expect(document.querySelector(".explorer-map-outline.is-highlight")).not.toBeNull());
  fireEvent.click(card); // Enter / Space on a button
  const heading = screen.getByRole("heading", { level: 2, name: "France" });
  await waitFor(() => expect(heading).toHaveFocus());
  fireEvent.keyDown(heading, { key: "ArrowLeft" });
  expect(screen.getByRole("region", { name: "Canada" })).toBeInTheDocument();
  fireEvent.keyDown(window, { key: "Escape" });
  await waitFor(() => expect(document.querySelector(".explorer-detail")).not.toBeInTheDocument());
  await waitFor(() => expect(card).toHaveFocus());
});

it("uses a modal dialog with a focus trap on narrow screens", async () => {
  const matchMedia = vi.fn((query: string) => ({
    matches: query.includes("max-width: 1099px"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
  vi.stubGlobal("matchMedia", matchMedia);
  try {
    explore.mockResolvedValue(catalog);
    renderExplorer("/explorer?place=CA");
    const dialog = await screen.findByRole("dialog", { name: "Canada" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(document.body.style.overflow).toBe("hidden");
  } finally {
    vi.unstubAllGlobals();
  }
});
