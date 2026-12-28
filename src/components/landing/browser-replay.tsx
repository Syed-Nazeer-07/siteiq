"use client";

import React, { useEffect, useRef, useState } from "react";

/* Box and cursor positions are percentages measured from the real 1440x900 page. */
const STEPS = [
  { title: "Open the page", note: "Loads it and records the response", box: null, cursor: { x: 46, y: 40 } },
  {
    title: "Check links and images",
    note: "Follows every link it finds",
    box: { left: 30.8, top: 5.7, width: 35.4, height: 4.8 },
    cursor: { x: 40, y: 8.1 },
  },
  {
    title: "Click “Create free account”",
    note: "Acts the way a visitor would",
    box: { left: 33.8, top: 52.1, width: 15.1, height: 6.8 },
    cursor: { x: 44, y: 55.6 },
  },
  { title: "Check three layouts", note: "Desktop, tablet and phone", box: null, cursor: null },
] as const;

const SPAN_MS = 3000;

export function BrowserReplay() {
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(false);
  const [auto, setAuto] = useState(true);
  const playing = auto && visible;

  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (still) {
          setAuto(false);
          setStep(2);
          observer.disconnect();
          return;
        }
        setVisible(Boolean(entry?.isIntersecting));
      },
      { threshold: 0.25 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setStep((s) => (s + 1) % STEPS.length), SPAN_MS);
    return () => clearTimeout(timer);
  }, [playing, step]);

  const current = STEPS[step] ?? STEPS[0];
  const layouts = step === 3;
  const device = "rounded-md bg-white p-1.5 text-[#0c2226] shadow-[0_30px_50px_-24px_rgb(0_30_34/0.8)] transition duration-500";

  return (
    <div ref={root}>
      <div className="grid items-end gap-4 sm:grid-cols-[minmax(0,832fr)_minmax(0,272fr)_minmax(0,148fr)] sm:gap-6">
        <figure className={`${device} ${layouts ? "opacity-80" : ""}`}>
          <div className="relative aspect-[1440/900] overflow-hidden bg-white">
            <img
              src="/landing/desktop.webp"
              width={1440}
              height={900}
              loading="lazy"
              alt="The page under test, as the automated browser sees it at 1440 pixels wide"
              className="h-full w-full"
            />
            {step === 0 && (
              <span
                key={`sweep-${visible}`}
                aria-hidden="true"
                className="sweep absolute inset-x-0 h-0.5 bg-[#ffcc33] shadow-[0_0_18px_4px_rgb(255_204_51/0.7)]"
              />
            )}
            {current.box && (
              <span
                aria-hidden="true"
                className="enter absolute rounded-full border-[3px] border-[#e8602c] shadow-[0_0_0_2px_white]"
                style={{
                  left: `${current.box.left}%`,
                  top: `${current.box.top}%`,
                  width: `${current.box.width}%`,
                  height: `${current.box.height}%`,
                }}
              />
            )}
            <span
              aria-hidden="true"
              className="absolute transition-all duration-700 ease-[cubic-bezier(0.4,0,0.2,1)]"
              style={{
                left: `${current.cursor?.x ?? 46}%`,
                top: `${current.cursor?.y ?? 40}%`,
                opacity: current.cursor ? 1 : 0,
              }}
            >
              {step === 2 && (
                <span key="ripple" className="ripple absolute -left-5 -top-5 h-10 w-10 rounded-full border-2 border-[#e8602c]" />
              )}
              <svg viewBox="0 0 24 24" className="relative h-5 w-5 drop-shadow-[0_2px_4px_rgb(0_0_0/0.6)] sm:h-9 sm:w-9">
                <path d="M3 2l7.5 19 2.4-7.6L20.5 11z" fill="#e8602c" stroke="white" strokeWidth="1.8" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
          <figcaption className="flex justify-between gap-3 px-1 pb-0.5 pt-2 text-xs font-bold sm:text-sm">
            <span>{current.title}</span>
            <span className="font-medium text-[#5d7473]">1440 × 900</span>
          </figcaption>
        </figure>
        {[
          { src: "/landing/tablet.webp", width: 480, height: 640, name: "Tablet", px: 768 },
          { src: "/landing/phone.webp", width: 300, height: 649, name: "Phone", px: 390 },
        ].map((d, i) => (
          <figure
            key={d.name}
            className={`${device} hidden sm:block ${layouts ? "-translate-y-3 ring-4 ring-[#ffcc33]" : ""}`}
            style={{ transitionDelay: layouts ? `${i * 160}ms` : "0ms" }}
          >
            <img
              src={d.src}
              width={d.width}
              height={d.height}
              loading="lazy"
              alt={`The same page at ${d.px} pixels wide`}
              className="h-auto w-full"
            />
            <figcaption className="flex flex-wrap justify-between gap-x-2 px-1 pb-0.5 pt-2 text-xs font-bold">
              <span>{d.name}</span>
              <span className="hidden font-medium text-[#5d7473] lg:inline">{d.px} px</span>
            </figcaption>
          </figure>
        ))}
      </div>

      <ol className="mt-10 grid gap-x-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <button
              type="button"
              onClick={() => {
                setAuto(false);
                setStep(i);
              }}
              aria-current={i === step ? "step" : undefined}
              className="w-full pb-3 text-left"
            >
              <span aria-hidden="true" className="block h-1 bg-white/25">
                {i === step && (
                  <span
                    key={`${step}-${playing}`}
                    className={`block h-full bg-[var(--highlight)] ${playing ? "replay-fill" : ""}`}
                    style={{ ["--span" as string]: `${SPAN_MS}ms` }}
                  />
                )}
              </span>
              <span className={`mt-3 block font-bold ${i === step ? "" : "text-[var(--on-band-muted)]"}`}>{s.title}</span>
              <span className="block text-sm text-[var(--on-band-muted)]">{s.note}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--on-band-muted)]">
        <p>Example replay on a real page. A live test shows a new screenshot after each action, not video.</p>
        <button
          type="button"
          onClick={() => setAuto((a) => !a)}
          className="font-bold text-[var(--on-band)] underline underline-offset-4"
        >
          {auto ? "Pause replay" : "Play replay"}
        </button>
      </div>
    </div>
  );
}
