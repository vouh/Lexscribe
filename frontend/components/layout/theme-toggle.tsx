"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

const STORAGE_KEY = "lexscribe-theme";

/** Light/dark switch. The initial class is set by the inline script in app/layout.tsx. */
function subscribe(onChange:()=>void){
  const observer=new MutationObserver(onChange);
  observer.observe(document.documentElement,{attributes:true,attributeFilter:["class"]});
  return ()=>observer.disconnect();
}
export function ThemeToggle() {
  const dark=useSyncExternalStore(subscribe,()=>document.documentElement.classList.contains("dark"),()=>false);

  const toggle = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // Storage can be blocked (private mode); the toggle still works for this page view.
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      title={dark ? "Light theme" : "Dark theme"}
      className="grid size-10 shrink-0 place-items-center rounded-pill border border-line/60 bg-surface text-navy shadow-sm transition-colors hover:bg-cream"
    >
      {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </button>
  );
}
