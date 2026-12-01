"use client";

import { memo, useEffect, useState } from "react";
import Artwork from "./Artwork";

/** One administrator-created channel, as the studio lists it. */
export interface ChannelOption {
  id: number;
  name: string;
  logoUrl: string | null;
  enabled: boolean;
}

export const NO_CHANNELS_MESSAGE = "No channels available. Add a channel from Channel Management.";

/**
 * Multi-select of the channels the administrator created. Options come from the
 * channel table on every open (no hardcoded or fallback list), are identified by
 * their stable ids, and show each channel's current name and logo.
 */
function ChannelPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: readonly number[];
  onChange: (next: number[]) => void;
  disabled?: boolean;
}) {
  const [options, setOptions] = useState<ChannelOption[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/channels", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok || !Array.isArray(data)) throw new Error(data?.error || "Channels could not be loaded");
        setOptions(data as ChannelOption[]);
        setError("");
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setOptions([]);
        setError(caught instanceof Error ? caught.message : "Channels could not be loaded");
      });
    return () => controller.abort();
  }, []);

  // A channel deleted while this form was open must not stay selected and fail the save.
  useEffect(() => {
    if (!options) return;
    const known = new Set(options.map((option) => option.id));
    const kept = value.filter((id) => known.has(id));
    if (kept.length !== value.length) onChange(kept);
  }, [options, value, onChange]);

  const toggle = (id: number) => {
    const next = value.includes(id) ? value.filter((item) => item !== id) : [...value, id];
    onChange(next);
  };

  const loading = options === null;
  const list = options ?? [];

  return (
    <div className="platform-picker" role="group" aria-label="Movie channels">
      <div className="platform-picker-head">
        <span className="platform-picker-label">Channels</span>
        <span className="platform-picker-count">
          {value.length ? `${value.length} selected` : "None selected"}
        </span>
      </div>
      {error && <p role="alert" className="studio-login-error">{error}</p>}
      {loading ? (
        <p className="platform-picker-note">Loading channels…</p>
      ) : list.length === 0 ? (
        <p className="platform-picker-note">{NO_CHANNELS_MESSAGE}</p>
      ) : (
        <div className="platform-picker-grid">
          {list.map((channel) => {
            const selected = value.includes(channel.id);
            return (
              <button
                key={channel.id}
                type="button"
                className={`platform-pick ${selected ? "is-selected" : ""}`}
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => toggle(channel.id)}
              >
                <span className="platform-pick-logo">
                  <Artwork src={channel.logoUrl} alt="" className="platform-logo" kind="backdrop" sizes="34px" />
                </span>
                <span className="platform-pick-name">
                  {channel.name}
                  {!channel.enabled && <span className="channel-pick-disabled"> (disabled)</span>}
                </span>
                <span className="platform-pick-check" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m5 12 4 4L19 6" />
                  </svg>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {!loading && list.length > 0 && (
        <p className="platform-picker-note">Selected channels are shown as labels on this movie. Renames and logo changes update automatically.</p>
      )}
    </div>
  );
}

export default memo(ChannelPicker);
