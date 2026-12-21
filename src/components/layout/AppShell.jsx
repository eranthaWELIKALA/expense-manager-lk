import React, { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { Banner, Button, LoadingScreen } from "../ui";
import { useWorkspace } from "../../contexts/WorkspaceContext";
import { backend } from "../../services/backend";
import { ProfileSwitcher } from "./ProfileSwitcher";
import { UserMenu } from "./UserMenu";
import { SuspenseOutlet } from "./SuspenseOutlet";

/** Keeps --top-h on the page at the sticky top bar's height, for things that stick just under it. */
function useTopHeight(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty("--top-h", el.offsetHeight + "px"));
    ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty("--top-h"); };
  }, [ref]);
}

/** Signed-in chrome: brand, profile switcher, account menu. */
export function AppShell() {
  const { ready, error } = useWorkspace();
  const top = useRef(null);
  useTopHeight(top);

  return (
    <div className="wrap">
      <header className="top" ref={top}>
        <Link to="/" className="brand" aria-label="Monthly Money Plan — home">
          <span className="brand-mark" aria-hidden>M</span>
          <span className="brand-txt"><b>Monthly Money Plan</b><span>by bank account</span></span>
        </Link>
        {ready && <ProfileSwitcher />}
        <div className="top-end">{ready && <UserMenu />}</div>
      </header>

      {backend.kind === "local" && (
        <Banner tone="warn">Demo mode — data is stored only in this browser and isn't protected. Don't enter real financial details.</Banner>
      )}

      {error
        ? <Banner tone="error" action={<Button size="sm" onClick={() => window.location.reload()}>Reload</Button>}>{error}</Banner>
        : ready ? <SuspenseOutlet /> : <LoadingScreen />}
    </div>
  );
}
