// Short fade/rise when the route changes. It restarts a CSS animation instead of re-mounting the page, so
// game state survives, and it never moves focus (Layout focuses the page h1). Off under reduced motion
// (the CSS animation only exists in a no-preference media query and not with Settings → Reduce motion).
import { ReactNode, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

export function PageTransition({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (first.current) {
      first.current = false;
      return;
    }
    element.classList.remove("is-entering");
    void element.offsetWidth; // restart the animation
    element.classList.add("is-entering");
  }, [pathname]);
  return (
    <div ref={ref} className="ui-page" data-path={pathname}>
      {children}
    </div>
  );
}
