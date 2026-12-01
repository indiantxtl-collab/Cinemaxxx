import { PLATFORM_TAG_PREFIX } from "@/lib/platforms";

/** A channel as the studio and the catalogue receive it on a movie. */
export interface MovieChannel {
  id: number;
  name: string;
  logoUrl: string | null;
  enabled: boolean;
}

/**
 * The `category` value to save for a movie. Channel selection is stored in the
 * channel links, so the studio no longer writes `platform-*` tags. Tags saved
 * by earlier builds are carried over untouched, so no existing association is
 * erased by an unrelated edit.
 */
export function categoryWithLegacyTags(category: string, previous: string | null | undefined): string {
  const tokens = category.split(",").map((token) => token.trim()).filter(Boolean);
  for (const token of (previous ?? "").split(",").map((item) => item.trim())) {
    if (token.startsWith(PLATFORM_TAG_PREFIX) && !tokens.includes(token)) tokens.push(token);
  }
  return tokens.length ? tokens.join(",") : "trending";
}
