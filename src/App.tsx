import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { Icon } from "./icons";
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api, configurationError, isDemo, supabase } from "./api";
import { ErrorBox, Loading, OfflineBanner } from "./components";
import { PhoneSuggestion } from "./PhoneSuggestion";
import { ProfileMenu } from "./ProfileMenu";
import { ThemeToggle } from "./ThemeToggle";

import { Auth, AuthRedirect, Onboarding, Protected } from "./Auth";
import PlayerWindow from "./PlayerWindow";
import { ProfilePage } from "./Profile";
import { Settings } from "./Settings";
import { PageTransition } from "./ui/PageTransition";
import {
  bottomTabs,
  isPlayPath,
  playNowPath,
  primaryNav,
  readSidebarCollapsed,
  rememberGame,
  writeSidebarCollapsed,
} from "./ui/nav";

const Admin = lazy(() => import("./Admin"));
const Explorer = lazy(() => import("./Explorer"));
const Flags = lazy(() => import("./Flags"));
const Capitals = lazy(() => import("./Capitals"));
const Recall = lazy(() => import("./Recall"));
const Elimination = lazy(() => import("./Elimination"));
const Hub = lazy(() => import("./Hub"));
const Review = lazy(() => import("./Review"));
// Interim pages created by package A; packages B (Games, Challenges) and G (Achievements, Statistics) replace them.
const Games = lazy(() => import("./Games"));
const Challenges = lazy(() => import("./Challenges"));
const AchievementsPage = lazy(() => import("./AchievementsPage"));
const StatisticsPage = lazy(() => import("./StatisticsPage"));
const QuizSetup = lazy(() => import("./Quiz").then((module) => ({ default: module.QuizSetup })));
const Game = lazy(() => import("./Quiz").then((module) => ({ default: module.Game })));
const Results = lazy(() => import("./Quiz").then((module) => ({ default: module.Results })));

function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const [playerWindow, setPlayerWindow] = useState(false);
  const [confirmAccountAction, setConfirmAccountAction] = useState(false);
  const [menuMessage, setMenuMessage] = useState("");
  const [identity, setIdentity] = useState<{
    username: string;
    avatar: number;
    isAnonymous: boolean;
    isAdmin: boolean;
    userId: string;
  } | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => readSidebarCollapsed());
  const toggleSidebar = () =>
    setSidebarCollapsed((value) => {
      writeSidebarCollapsed(!value);
      return !value;
    });
  useEffect(() => {
    let live = true;
    if (isDemo) {
      if (localStorage.getItem("atlas-demo-signed-out") === "yes") {
        setIdentity(null);
        return;
      }
      setIdentity(
        (current) => current ?? { username: "Explorer", avatar: 0, isAnonymous: true, isAdmin: false, userId: "demo" },
      );
      api
        .dashboard()
        .then((d) => {
          if (live)
            setIdentity({
              username: d.profile.username,
              avatar: d.profile.avatar,
              isAnonymous: true,
              isAdmin: false,
              userId: "demo",
            });
        })
        .catch(() => {});
      return () => {
        live = false;
      };
    }
    supabase?.auth.getSession().then(({ data }) => {
      if (live && data.session?.user) {
        const user = data.session.user;
        const m = user.user_metadata ?? {};
        const isAnonymous = Boolean(user.is_anonymous);
        const isAdmin = Boolean(identity?.userId === user.id && identity.isAdmin);
        setIdentity({
          username: String(m.username ?? m.requested_username ?? "Explorer"),
          avatar: Number(m.avatar ?? 0),
          isAnonymous,
          isAdmin,
          userId: user.id,
        });
        api
          .dashboard()
          .then((d) => {
            if (live)
              setIdentity({
                username: d.profile.username,
                avatar: d.profile.avatar,
                isAnonymous,
                isAdmin: Boolean(d.profile.admin),
                userId: user.id,
              });
          })
          .catch(() => {});
      }
    });
    return () => {
      live = false;
    };
  }, [location.pathname]);
  // PlayerWindow returns focus to whichever header button opened it.
  const closePlayerWindow = useCallback(() => {
    setPlayerWindow(false);
    setConfirmAccountAction(false);
  }, []);
  async function confirmAccountChange() {
    if (!identity) return;
    if (identity.isAnonymous) {
      setPlayerWindow(false);
      navigate("/auth?mode=link");
      return;
    }
    try {
      await api.signOut();
      localStorage.removeItem("atlas-view-cache");
      setIdentity(null);
      setPlayerWindow(false);
      setConfirmAccountAction(false);
      navigate("/", { replace: true });
    } catch (e) {
      setMenuMessage((e as Error).message || "Sign out failed. Your session is still active.");
      setConfirmAccountAction(false);
    }
  }
  useEffect(() => {
    const title = document.querySelector("main h1") as HTMLElement | null;
    title?.focus({ preventScroll: true });
    rememberGame(location.pathname);
  }, [location.pathname]);
  const playNow = playNowPath();
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const update = () => {
      if (!localStorage.getItem("atlas-theme")) {
        const meta = document.querySelector('meta[name="theme-color"]');
        meta?.setAttribute("content", media.matches ? "#f5f8ff" : "#0B1020");
      }
    };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const updateProfileIdentity = (username: string, avatar: number) =>
    setIdentity((current) => (current ? { ...current, username, avatar } : current));
  const isActivePath = (to: string, isActive: boolean) => isActive || (to === "/games" && isPlayPath(location.pathname));
  const brand = (
    <Link to="/home" className="brand-link" aria-label="Atlas Arena – Home">
      <img className="brand-mark logo-light" src="/icons/logo-light.png" alt="" />
      <img className="brand-mark logo-dark" src="/icons/logo-dark.png" alt="" />
      <img className="brand-wordmark wordmark-light" src="/icons/wordmark-light.png" alt="" />
      <img className="brand-wordmark wordmark-dark" src="/icons/wordmark-dark.png" alt="" />
    </Link>
  );
  return (
    <div className={`app-frame${identity ? " has-sidebar" : ""}${sidebarCollapsed ? " is-collapsed" : ""}`}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      {identity && (
        <aside className="app-sidebar" aria-label="Sidebar">
          <div className="sidebar-brand">{brand}</div>
          <nav aria-label="Primary" className="sidebar-nav">
            {primaryNav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                title={sidebarCollapsed ? item.label : undefined}
                className={({ isActive }) => `sidebar-link${isActivePath(item.to, isActive) ? " active" : ""}`}
              >
                <Icon name={item.icon} size={20} />
                <span className="sidebar-label">{item.label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-footer">
            {identity.isAdmin && (
              <NavLink
                className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
                to="/admin"
                aria-label="Admin area"
                title={sidebarCollapsed ? "Admin" : undefined}
              >
                <Icon name="shield" size={20} />
                <span className="sidebar-label">Admin</span>
              </NavLink>
            )}
            <NavLink
              className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
              to="/settings"
              aria-label="Settings"
              title={sidebarCollapsed ? "Settings" : undefined}
            >
              <Icon name="gear" size={20} />
              <span className="sidebar-label">Settings</span>
            </NavLink>
            <button
              type="button"
              className="sidebar-collapse"
              aria-pressed={sidebarCollapsed}
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={toggleSidebar}
            >
              <Icon name={sidebarCollapsed ? "chevronRight" : "chevronLeft"} size={18} />
              <span className="sidebar-label">Collapse</span>
            </button>
          </div>
        </aside>
      )}
      <div className="app-column">
        <header className="app-header">
          <div className="shell topbar">
            <div className="topbar-brand">{brand}</div>
            {identity && (
              <div className="topbar-actions">
                <ThemeToggle />
                <Link className="primary play-now" to={playNow} aria-label="Play now">
                  <Icon name="play" size={16} />
                  <span className="play-now-text">Play now</span>
                </Link>
                <ProfileMenu
                  identity={identity}
                  isDemo={isDemo}
                  playerPanelOpen={playerWindow}
                  onOpenPlayerPanel={() => {
                    setConfirmAccountAction(false);
                    setMenuMessage("");
                    setPlayerWindow(true);
                  }}
                  onAccountAction={() => {
                    setMenuMessage("");
                    setConfirmAccountAction(true);
                    setPlayerWindow(true);
                  }}
                />
              </div>
            )}
          </div>
        </header>
        {identity && playerWindow && (
          <PlayerWindow
            identity={identity}
            confirming={confirmAccountAction}
            setConfirming={setConfirmAccountAction}
            message={menuMessage}
            onProfileUpdated={updateProfileIdentity}
            onClose={closePlayerWindow}
            onConfirm={confirmAccountChange}
          />
        )}
        {isDemo && (
          <div className="demo-banner">
            <Icon name="info" size={16} />
            <span>Local demo · Progress stays in this browser · Public, unverified sample questions</span>
          </div>
        )}
        {identity && (
          <nav className="bottom-tabs" aria-label="Sections">
            {bottomTabs.map((tab) => (
              <NavLink key={tab.to} to={tab.to} className={({ isActive }) => (isActivePath(tab.to, isActive) ? "active" : "")}>
                <Icon name={tab.icon} size={21} />
                {tab.label}
              </NavLink>
            ))}
          </nav>
        )}
        <OfflineBanner />
        <PhoneSuggestion />
        <main id="main" className="shell app-main">
          <Suspense fallback={<Loading />}>
            <PageTransition>
              <Outlet context={{ onProfileUpdated: updateProfileIdentity, isAdmin: Boolean(identity?.isAdmin) }} />
            </PageTransition>
          </Suspense>
        </main>
        <footer className="shell app-footer">
          <span>Built for curious minds. No ads. No public chat.</span>
          <span>Every quiz question is checked against a source before it goes live.</span>
        </footer>
      </div>
    </div>
  );
}

/** /profile#statistics and /profile#achievements moved to their own pages; old links keep working. */
function ProfileRoute() {
  const { hash } = useLocation();
  if (hash === "#statistics") return <Navigate to="/statistics" replace />;
  if (hash === "#achievements") return <Navigate to="/achievements" replace />;
  return <ProfilePage />;
}

export default function App() {
  if (configurationError)
    return (
      <main className="shell py-10">
        <ErrorBox message={configurationError} />
      </main>
    );
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<AuthRedirect />} />
        <Route
          path="home"
          element={
            <Protected>
              <Hub />
            </Protected>
          }
        />
        <Route
          path="quiz"
          element={
            <Protected>
              <QuizSetup />
            </Protected>
          }
        />
        <Route
          path="play/:id"
          element={
            <Protected>
              <Game />
            </Protected>
          }
        />
        <Route
          path="results/:id"
          element={
            <Protected>
              <Results />
            </Protected>
          }
        />
        <Route
          path="games"
          element={
            <Protected>
              <Games />
            </Protected>
          }
        />
        <Route
          path="challenges"
          element={
            <Protected>
              <Challenges />
            </Protected>
          }
        />
        <Route
          path="achievements"
          element={
            <Protected>
              <AchievementsPage />
            </Protected>
          }
        />
        <Route
          path="statistics"
          element={
            <Protected>
              <StatisticsPage />
            </Protected>
          }
        />
        <Route
          path="profile"
          element={
            <Protected>
              <ProfileRoute />
            </Protected>
          }
        />
        <Route
          path="onboarding"
          element={
            <Protected>
              <Onboarding />
            </Protected>
          }
        />
        <Route
          path="settings"
          element={
            <Protected>
              <Settings />
            </Protected>
          }
        />
        <Route path="auth" element={<Auth />} />
        <Route
          path="explorer"
          element={
            <Protected>
              <Explorer />
            </Protected>
          }
        />
        <Route
          path="flags/*"
          element={
            <Protected>
              <Flags />
            </Protected>
          }
        />
        <Route
          path="recall/*"
          element={
            <Protected>
              <Recall />
            </Protected>
          }
        />
        <Route
          path="elimination/*"
          element={
            <Protected>
              <Elimination />
            </Protected>
          }
        />
        <Route
          path="review/*"
          element={
            <Protected>
              <Review />
            </Protected>
          }
        />
        <Route
          path="capitals/*"
          element={
            <Protected>
              <Capitals />
            </Protected>
          }
        />
        <Route
          path="admin"
          element={
            <Protected>
              <Admin />
            </Protected>
          }
        />
        <Route
          path="*"
          element={
            <section className="card">
              <h1 tabIndex={-1} className="heading">
                Uncharted territory.
              </h1>
              <Link className="primary mt-5" to="/">
                Return home
              </Link>
            </section>
          }
        />
      </Route>
    </Routes>
  );
}
