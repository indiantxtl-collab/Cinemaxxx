"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Artwork from "./Artwork";
import Icon from "./Icon";
import useReducedMotion from "@/hooks/useReducedMotion";
import type { Channel } from "@/lib/catalogue";

interface Edges {
  start: boolean;
  end: boolean;
}

/**
 * Channel navigation for the home page: one horizontally scrollable row of the
 * administrator's channels, each with its uploaded logo and name. Selecting a
 * channel filters the library to the movies labelled with it; selecting it
 * again returns to the default rails. A channel with no titles is greyed out
 * and reports a zero count.
 */
function ChannelRail({
  channels,
  active,
  counts,
  onSelect,
}: {
  channels: readonly Channel[];
  active: number | null;
  counts: Record<number, number>;
  onSelect: (id: number | null) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  const latest = useRef<Edges>({ start: true, end: false });
  const [edges, setEdges] = useState<Edges>({ start: true, end: false });
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const update = () => {
      frame.current = null;
      const next = {
        start: track.scrollLeft <= 2,
        end: track.scrollLeft + track.clientWidth >= track.scrollWidth - 2,
      };
      if (next.start === latest.current.start && next.end === latest.current.end) return;
      latest.current = next;
      setEdges(next);
    };
    const schedule = () => {
      if (frame.current !== null) return;
      frame.current = window.requestAnimationFrame(update);
    };
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(track);
    track.addEventListener("scroll", schedule, { passive: true });
    schedule();
    return () => {
      observer?.disconnect();
      track.removeEventListener("scroll", schedule);
      if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    };
  }, [channels.length]);

  const nudge = useCallback(
    (direction: number) => {
      const track = trackRef.current;
      if (!track) return;
      track.scrollBy({
        left: direction * Math.max(track.clientWidth * 0.72, 240),
        behavior: reducedMotion ? "auto" : "smooth",
      });
    },
    [reducedMotion]
  );

  return (
    <section className="platform-rail" aria-label="Browse by channel">
      <div className="platform-rail-head">
        <div className="platform-rail-heading">
          <h2 className="platform-rail-title">Streaming platforms</h2>
          <p className="platform-rail-hint">
            {active !== null ? "Showing one channel · select it again to see everything" : "Where your library is available to stream"}
          </p>
        </div>
        <div className="platform-rail-actions">
          <button
            className="icon-button platform-arrow"
            type="button"
            aria-label="Scroll channels left"
            disabled={edges.start}
            onClick={() => nudge(-1)}
          >
            <Icon name="chevron-left" />
          </button>
          <button
            className="icon-button platform-arrow"
            type="button"
            aria-label="Scroll channels right"
            disabled={edges.end}
            onClick={() => nudge(1)}
          >
            <Icon name="chevron-right" />
          </button>
          <Link className="browse-all" href="/categories" aria-label="Explore all collections">
            <Icon name="explore" />
          </Link>
        </div>
      </div>
      <div
        className="platform-track hide-scrollbar"
        ref={trackRef}
        role="group"
        aria-label="Channels"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            nudge(event.key === "ArrowLeft" ? -1 : 1);
          }
        }}
      >
        {channels.map((channel, index) => {
          const count = counts[channel.id] ?? 0;
          const selected = active === channel.id;
          return (
            <button
              key={channel.id}
              type="button"
              className={`platform-orbit ${selected ? "is-selected" : ""} ${count === 0 ? "is-empty" : ""}`}
              aria-pressed={selected}
              aria-label={`${channel.name}${count > 0 ? `, ${count} ${count === 1 ? "title" : "titles"}` : ", no titles yet"}`}
              onClick={() => onSelect(selected ? null : channel.id)}
            >
              <span className="platform-orbit-disc">
                <Artwork
                  src={channel.logoUrl}
                  alt=""
                  className="platform-orbit-logo"
                  kind="backdrop"
                  priority={index < 6}
                  sizes="66px"
                />
              </span>
              <span className="platform-orbit-name">{channel.name}</span>
              <span className="platform-orbit-count">{count > 0 ? count : "—"}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

export default memo(ChannelRail);
