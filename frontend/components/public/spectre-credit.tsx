"use client";

import { useEffect, useRef } from "react";
import { ArrowUpRight } from "lucide-react";

const NAME = "SPECTRE TECH LIMITED";
const URL = "https://spectretechltd.com";

const between = (min: number, max: number) => min + Math.random() * (max - min);
const chance = (p: number) => Math.random() < p;

type Step = [power: number, ms: number];

/** Uneven stutter, as if the current is struggling to hold. */
function stutter(count: number): Step[] {
  return Array.from({ length: count }, (_, i): Step =>
    i % 2 ? [between(0.65, 1.25), between(90, 300)] : [between(0, 0.3), between(80, 250)]);
}

/** Fault for the whole sign: an uneven dimming that never goes fully dark, sometimes ending in a surge. */
function wholeFault(): Step[] {
  const steps = Array.from({ length: Math.round(between(2, 4)) }, (): Step[] => [
    [between(0.45, 0.7), between(90, 260)],
    [between(0.85, 1.2), between(100, 320)],
  ]).flat();
  return chance(0.5) ? [...steps, [1.4, between(200, 380)]] : steps;
}

/** Fault for a few neighbouring letters: a longer, wilder stutter that may cut out part way. */
function partFault(): Step[] {
  return [
    ...stutter(Math.round(between(4, 8))),
    ...(chance(0.5) ? [[0, between(400, 1200)] as Step, ...stutter(Math.round(between(2, 4)))] : []),
    [1.4, between(120, 260)],
  ];
}

/** Footer credit that flickers like a failing neon sign. Steady for reduced motion and while hovered. */
export function SpectreCredit() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const letters = Array.from(el.querySelectorAll<HTMLElement | SVGElement>("[data-letter]"));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number | undefined;
    let visible = false;
    let hovered = false;

    const setPower = (power: number) => el.style.setProperty("--power", power.toFixed(2));
    const healLetters = () => letters.forEach((letter) => letter.style.removeProperty("--power"));
    const wait = (next: () => void, ms: number) => { timer = window.setTimeout(next, ms); };

    const play = (steps: Step[], apply: (power: number) => void, done: () => void) => {
      const [step, ...rest] = steps;
      if (!step) return done();
      apply(step[0]);
      wait(() => play(rest, apply, done), step[1]);
    };

    // The two effects take turns: the whole sign falters, then pieces of it misfire one after another.
    const runWhole = () => {
      healLetters();
      play(wholeFault(), setPower, () => {
        setPower(1);
        wait(() => runParts(Math.round(between(2, 4))), between(300, 1200));
      });
    };

    const runParts = (remaining: number) => {
      healLetters();
      const size = Math.round(between(2, 5));
      const from = Math.floor(Math.random() * (letters.length - size + 1));
      const part = letters.slice(from, from + size);
      const setPart = (power: number) => part.forEach((letter) => letter.style.setProperty("--power", power.toFixed(2)));
      play(partFault(), setPart, () => {
        if (remaining > 1) {
          setPart(1);
          wait(() => runParts(remaining - 1), between(80, 500));
          return;
        }
        // Sometimes the last piece stays half-dead until the whole sign falters again.
        setPart(chance(0.4) ? between(0.05, 0.25) : 1);
        wait(runWhole, chance(0.25) ? between(2500, 5000) : between(500, 1800));
      });
    };

    const sync = () => {
      window.clearTimeout(timer);
      healLetters();
      setPower(1);
      if (visible && !hovered && !reduced.matches) wait(runWhole, between(800, 1800));
    };
    const onEnter = () => { hovered = true; sync(); };
    const onLeave = () => { hovered = false; sync(); };

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(el);
    reduced.addEventListener("change", sync);
    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      reduced.removeEventListener("change", sync);
      el.removeEventListener("pointerenter", onEnter);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div ref={root} className="ls-credit">
      <span className="ls-creditLabel">This website is powered by</span>
      <a href={URL} target="_blank" rel="noopener" className="ls-creditName">
        <span className="sr-only">Spectre Tech Limited (opens in a new tab)</span>
        <span aria-hidden>
          {Array.from(NAME, (char, i) => (char === " " ? " " : <span key={i} data-letter>{char}</span>))}{" "}
          <ArrowUpRight data-letter size={8} className="ls-creditArrow inline-block" strokeWidth={3} />
        </span>
      </a>
    </div>
  );
}
