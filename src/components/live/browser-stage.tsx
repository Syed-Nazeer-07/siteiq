"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Maximize2, Minimize2, PanelRightClose, PanelRightOpen } from "lucide-react";
import type { ExecutionStepRecord } from "@/lib/db/types";
import { pointerVerb, stepName } from "./step-names";

/** Swaps frames only once the next image has arrived, so the pointer never sits on the wrong screenshot. */
function useLoadedFrame(step: ExecutionStepRecord | null) {
  const [shown, setShown] = useState(step);
  useEffect(() => {
    if (!step) return;
    let current = true;
    const image = new window.Image();
    image.onload = image.onerror = () => {
      if (current) setShown(step);
    };
    image.src = `/api/screenshots/${step.screenshot_id}`;
    return () => {
      current = false;
    };
  }, [step]);
  return shown;
}

const percent = (value: number, total: number) => `${(value / total) * 100}%`;

const iconButton =
  "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]";

export function BrowserStage({
  frame,
  totalSteps,
  fallbackUrl,
  isActive,
  following,
  onFollow,
  minimized,
  onMinimize,
  wide,
  onWide,
}: {
  /** The step whose screenshot is on stage. */
  frame: ExecutionStepRecord | null;
  totalSteps: number;
  fallbackUrl: string;
  isActive: boolean;
  following: boolean;
  onFollow: () => void;
  minimized: boolean;
  onMinimize: (value: boolean) => void;
  wide: boolean;
  onWide: (value: boolean) => void;
}) {
  const shown = useLoadedFrame(frame);
  const box = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void box.current?.requestFullscreen?.();
  };

  const width = shown?.viewport_width ?? 1440;
  const height = shown?.viewport_height ?? 900;
  const pointer = shown && shown.cursor_x !== null && shown.cursor_y !== null ? shown : null;
  const target = shown?.meta_json?.box;

  return (
    <div
      ref={box}
      className={`flex min-w-0 flex-col overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--surface)] ${fullscreen ? "h-screen" : ""}`}
    >
      <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-xs">{shown?.meta_json?.url || fallbackUrl}</p>
          <p className="truncate text-xs text-[var(--text-subtle)]">
            {shown?.meta_json?.title || "Page title appears with the first screenshot"}
          </p>
        </div>
        <span className="hidden shrink-0 font-mono text-xs text-[var(--text-subtle)] sm:inline">
          {width}×{height}
        </span>
        {!fullscreen && (
          <>
            <button type="button" className={`${iconButton} hidden lg:inline-flex`} onClick={() => onWide(!wide)} aria-pressed={wide} title={wide ? "Show steps beside the browser" : "Widen the browser"}>
              {wide ? <PanelRightOpen className="h-4 w-4" /> : <PanelRightClose className="h-4 w-4" />}
              <span className="sr-only">{wide ? "Show steps beside the browser" : "Widen the browser"}</span>
            </button>
            <button type="button" className={iconButton} onClick={() => onMinimize(!minimized)} aria-expanded={!minimized} title={minimized ? "Show the browser" : "Minimize the browser"}>
              {minimized ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
              <span className="sr-only">{minimized ? "Show the browser" : "Minimize the browser"}</span>
            </button>
          </>
        )}
        <button type="button" className={iconButton} onClick={toggleFullscreen} title={fullscreen ? "Leave full screen" : "Full screen"}>
          {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          <span className="sr-only">{fullscreen ? "Leave full screen" : "Full screen"}</span>
        </button>
      </div>

      {(!minimized || fullscreen) && (
        <>
          <div
            className={`flex items-center justify-center bg-[var(--bg-subtle)] p-2 [container-type:size] ${
              fullscreen ? "min-h-0 flex-1" : `aspect-[16/10] max-h-[calc(100vh-14rem)] w-full ${height > width ? "min-h-[26rem]" : "min-h-[13rem]"}`
            }`}
          >
            {shown ? (
              // Sized to the screenshot's own shape, so percentages land on the exact pixel.
              <div
                className="relative overflow-hidden border border-[var(--border)] bg-white"
                style={{ aspectRatio: `${width} / ${height}`, width: `min(100cqw, calc(100cqh * ${width / height}))` }}
              >
                <img
                  src={`/api/screenshots/${shown.screenshot_id}`}
                  alt={`The tested page at step ${shown.step_number}: ${stepName(shown.action)}`}
                  className="block h-full w-full"
                />
                {pointer && target && (
                  <span
                    className="pointer-events-none absolute border-2 border-[var(--accent)] bg-[var(--accent)]/10 shadow-[0_0_0_2px_#ffcc33]"
                    style={{
                      left: percent(target.x, width),
                      top: percent(target.y, height),
                      width: percent(target.width, width),
                      height: percent(target.height, height),
                    }}
                  />
                )}
                {pointer && (
                  <span
                    className="pointer-events-none absolute transition-[left,top] duration-500 ease-out motion-reduce:transition-none"
                    style={{ left: percent(pointer.cursor_x!, width), top: percent(pointer.cursor_y!, height) }}
                  >
                    <span key={pointer.id} className="click-ripple absolute -left-5 -top-5 h-10 w-10 rounded-full border-4 border-[#e8602c]" />
                    <svg viewBox="0 0 24 24" className="relative h-7 w-7 -translate-x-[4px] -translate-y-[3px] drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)]" aria-hidden="true">
                      <path d="M4 3l15 9.2-6.6 1.3 3.7 6.6-3.1 1.7-3.6-6.7L4 19.6V3z" fill="#e8602c" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
                    </svg>
                    <span className="absolute left-5 top-4 whitespace-nowrap rounded-[3px] bg-[#e8602c] px-1.5 py-0.5 text-xs font-semibold text-white">
                      {pointerVerb(pointer.action)}
                    </span>
                  </span>
                )}
              </div>
            ) : (
              <p className="max-w-xs text-center text-sm text-[var(--text-muted)]">
                {!isActive
                  ? "This run has no screenshots."
                  : totalSteps === 0
                    ? "Waiting for the first screenshot. The browser is starting."
                    : frame
                      ? "Loading the screenshot."
                      : "No screenshot could be taken so far. The test is still running; see the steps."}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-3 py-2 text-xs text-[var(--text-muted)]">
            <span aria-live="polite">
              {shown
                ? `Step ${shown.step_number} of ${totalSteps}: ${stepName(shown.action)}. A screenshot per step, not video.`
                : "A screenshot is taken as each step runs."}
            </span>
            {!following && (
              <button type="button" className="font-semibold text-[var(--accent)] hover:underline" onClick={onFollow}>
                {isActive ? "Back to latest" : "Show last step"}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
