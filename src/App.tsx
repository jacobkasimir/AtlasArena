import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./icons";
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api, configurationError, isDemo, supabase } from "./api";
import { ErrorBox, Loading, OfflineBanner } from "./components";
import { PhoneSuggestion } from "./PhoneSuggestion";
import { avatars } from "./domain";

import { Auth, AuthRedirect, Onboarding, Protected } from "./Auth";
import PlayerWindow from "./PlayerWindow";
import { ProfilePage } from "./Profile";
import { Settings } from "./Settings";
import { PageTransition } from "./ui/PageTransition";
import { bottomTabs, isPlayPath, playNowPath, primaryNav, rememberGame } from "./ui/nav";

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
  const menuButtonRef = useRef<HTMLButtonElement>(null);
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
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="app-header border-b border-line/15">
        <div className="shell topbar">
          <Link to="/home" className="brand-link" aria-label="Atlas Arena – Home">
            <img className="brand-mark logo-light" src="/icons/light-transparent.png" alt="" />
            <img className="brand-mark logo-dark" src="/icons/dark.png" alt="" />
            <img className="brand-wordmark wordmark-light" src="/icons/text_light-transparent.png" alt="" />
            <img className="brand-wordmark wordmark-dark" src="/icons/text_dark.png" alt="" />
          </Link>
          {identity && (
            <nav aria-label="Primary" className="topbar-nav">
              {primaryNav.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `topbar-link${isActive || (item.to === "/games" && isPlayPath(location.pathname)) ? " active" : ""}`
                  }
                >
                  <Icon name={item.icon} size={18} />
                  {item.label}
                </NavLink>
              ))}
              {identity.isAdmin && (
                <NavLink className="admin-nav-link" to="/admin" aria-label="Admin area">
                  Admin
                </NavLink>
              )}
            </nav>
          )}
          {identity && (
            <div className="topbar-actions">
              <Link className="primary play-now" to={playNow} aria-label="Play now">
                <Icon name="play" size={16} />
                <span className="play-now-text">Play now</span>
              </Link>
              <NavLink className="topbar-icon" to="/settings" aria-label="Settings" title="Settings">
                <Icon name="gear" size={21} />
              </NavLink>
              <div className="player-controls">
                <button
                  ref={menuButtonRef}
                  className="user-menu-button"
                  aria-label={`Open player panel for ${identity.username}`}
                  aria-expanded={playerWindow}
                  aria-haspopup="dialog"
                  onClick={() => {
                    setConfirmAccountAction(false);
                    setMenuMessage("");
                    setPlayerWindow(true);
                  }}
                >
                  <span className="player-avatar" aria-hidden="true">
                    {avatars[identity.avatar] ?? avatars[0]}
                  </span>
                  <span className="user-name">{identity.username}</span>
                </button>
                {!isDemo && (
                  <button
                    className="account-action-icon"
                    type="button"
                    aria-label={identity.isAnonymous ? "Sign in or link an account" : "Sign out"}
                    title={identity.isAnonymous ? "Sign in or link an account" : "Sign out"}
                    onClick={() => {
                      setMenuMessage("");
                      setConfirmAccountAction(true);
                      setPlayerWindow(true);
                    }}
                  >
                    <Icon name={identity.isAnonymous ? "login" : "logout"} size={19} />
                  </button>
                )}
              </div>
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
          LOCAL DEMO · Progress stays in this browser · Public, unverified sample questions
        </div>
      )}
      {identity && (
        <nav className="bottom-tabs" aria-label="Sections">
          {bottomTabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) => (isActive || (tab.to === "/games" && isPlayPath(location.pathname)) ? "active" : "")}
            >
              <Icon name={tab.icon} size={21} />
              {tab.label}
            </NavLink>
          ))}
        </nav>
      )}
      <OfflineBanner />
      <PhoneSuggestion />
      <main id="main" className="shell py-8 md:py-12">
        <Suspense fallback={<Loading />}>
          <PageTransition>
            <Outlet context={{ onProfileUpdated: updateProfileIdentity, isAdmin: Boolean(identity?.isAdmin) }} />
          </PageTransition>
        </Suspense>
      </main>
      <footer className="shell py-8 text-sm muted border-t border-line/15">
        Built for curious minds. No ads. No public chat.
        <span className="block mt-2">Every quiz question is checked against a source before it goes live.</span>
      </footer>
    </>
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
