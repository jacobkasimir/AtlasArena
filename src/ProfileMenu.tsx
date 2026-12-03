// Account menu: the compact dropdown behind the player's avatar in the top bar.
// It only offers what already exists: the player panel, Profile, Achievements, Settings, Admin (admins) and
// sign in / sign out (which opens the existing confirmation in the player panel).
import { KeyboardEvent as ReactKeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "./icons";
import { avatars } from "./domain";

export type MenuIdentity = {
  username: string;
  avatar: number;
  isAnonymous: boolean;
  isAdmin: boolean;
};

type Item =
  | { kind: "link"; label: string; icon: IconName; to: string }
  | { kind: "action"; label: string; icon: IconName; onSelect: () => void; tone?: "danger" };

export function ProfileMenu({
  identity,
  isDemo,
  playerPanelOpen,
  onOpenPlayerPanel,
  onAccountAction,
}: {
  identity: MenuIdentity;
  isDemo: boolean;
  playerPanelOpen: boolean;
  onOpenPlayerPanel: () => void;
  onAccountAction: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const menuId = useId();

  const status = isDemo ? "Local demo" : identity.isAnonymous ? "Guest player" : "Signed in";

  // Every action closes the menu and hands focus back to the trigger first, so dialogs that remember the
  // focused element (the player panel) return focus to the avatar button when they close.
  const run = (action: () => void) => () => {
    setOpen(false);
    triggerRef.current?.focus();
    action();
  };

  const items: Item[] = [
    { kind: "action", label: "Player overview", icon: "compass", onSelect: run(onOpenPlayerPanel) },
    { kind: "link", label: "Profile", icon: "user", to: "/profile" },
    { kind: "link", label: "Achievements", icon: "medal", to: "/achievements" },
    { kind: "link", label: "Settings", icon: "gear", to: "/settings" },
    ...(identity.isAdmin ? [{ kind: "link", label: "Admin", icon: "shield", to: "/admin" } as Item] : []),
    ...(isDemo
      ? []
      : [
          {
            kind: "action",
            label: identity.isAnonymous ? "Sign in or link an account" : "Sign out",
            icon: identity.isAnonymous ? "login" : "logout",
            onSelect: run(onAccountAction),
            tone: identity.isAnonymous ? undefined : "danger",
          } as Item,
        ]),
  ];
  const accountIndex = isDemo ? -1 : items.length - 1;
  itemRefs.current.length = items.length;

  // Focus the first item when the menu opens.
  useEffect(() => {
    if (open) itemRefs.current[0]?.focus();
  }, [open]);

  // Close on a click or tap outside.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  function moveFocus(step: number | "first" | "last") {
    const nodes = itemRefs.current.filter((node): node is HTMLElement => Boolean(node));
    if (!nodes.length) return;
    const current = nodes.indexOf(document.activeElement as HTMLElement);
    let next = 0;
    if (step === "first") next = 0;
    else if (step === "last") next = nodes.length - 1;
    else next = (current + step + nodes.length) % nodes.length;
    nodes[next].focus();
  }

  function onMenuKey(event: ReactKeyboardEvent<HTMLDivElement>) {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        moveFocus(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        moveFocus(-1);
        break;
      case "Home":
        event.preventDefault();
        moveFocus("first");
        break;
      case "End":
        event.preventDefault();
        moveFocus("last");
        break;
      case "Escape":
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  }

  function onTriggerKey(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
    }
  }

  return (
    <div className="profile-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="profile-trigger"
        aria-label={`Account menu for ${identity.username}`}
        aria-haspopup="menu"
        aria-expanded={open || playerPanelOpen}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={onTriggerKey}
      >
        <span className="profile-avatar" aria-hidden="true">
          {avatars[identity.avatar] ?? avatars[0]}
        </span>
        <span className="profile-trigger-name">{identity.username}</span>
        <Icon name="chevronRight" size={14} className="profile-trigger-caret" />
      </button>
      {open && (
        <div className="menu-panel profile-menu-panel" id={menuId} role="menu" aria-label="Account" onKeyDown={onMenuKey}>
          <div className="profile-menu-head" role="presentation">
            <span className="profile-avatar is-large" aria-hidden="true">
              {avatars[identity.avatar] ?? avatars[0]}
            </span>
            <span className="profile-menu-identity">
              <strong>{identity.username}</strong>
              <small>{status}</small>
            </span>
          </div>
          <div className="menu-separator" role="separator" />
          {items.map((item, index) => {
            const content = (
              <>
                <Icon name={item.icon} size={18} />
                <span>{item.label}</span>
              </>
            );
            const separator = index === accountIndex ? <div className="menu-separator" role="separator" /> : null;
            if (item.kind === "link") {
              return (
                <Link
                  key={item.label}
                  ref={(node) => (itemRefs.current[index] = node)}
                  to={item.to}
                  role="menuitem"
                  tabIndex={-1}
                  className="menu-item"
                  onClick={() => setOpen(false)}
                >
                  {content}
                </Link>
              );
            }
            return (
              <div key={item.label} role="none">
                {separator}
                <button
                  ref={(node) => (itemRefs.current[index] = node)}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={`menu-item${item.tone === "danger" ? " is-danger" : ""}`}
                  onClick={item.onSelect}
                >
                  {content}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
