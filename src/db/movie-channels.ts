import { and, asc, eq, inArray } from "drizzle-orm";
import { channelLogos, channels, movieChannels } from "@/db/schema";
import { channelLogoUrl, type MovieChannelRow } from "@/db/rows";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

/** A database handle or an open transaction: both expose the same query builders. */
export type Queryable = Pick<NodePgDatabase, "select" | "insert" | "delete">;

export const CHANNEL_CHOICE_MESSAGE =
  "One or more selected channels no longer exist. Refresh the channel list and choose again.";

/**
 * The channels each movie is on, keyed by movie id. Public readers see enabled
 * channels only; the studio (includeDisabled) also sees disabled ones so an
 * edit never silently drops a link. Names and logos are read live from the
 * channel row, so renames and logo changes show everywhere at once.
 */
export async function channelLabelsForMovies(
  db: Queryable,
  movieIds: readonly number[],
  includeDisabled: boolean,
): Promise<Map<number, MovieChannelRow[]>> {
  const labels = new Map<number, MovieChannelRow[]>();
  if (!movieIds.length) return labels;
  const rows = await db
    .select({
      movieId: movieChannels.movieId,
      id: channels.id,
      name: channels.name,
      enabled: channels.enabled,
      logoUpdatedAt: channelLogos.updatedAt,
    })
    .from(movieChannels)
    .innerJoin(channels, eq(movieChannels.channelId, channels.id))
    .leftJoin(channelLogos, eq(channels.id, channelLogos.channelId))
    .where(and(inArray(movieChannels.movieId, [...movieIds]), includeDisabled ? undefined : eq(channels.enabled, true)))
    .orderBy(asc(channels.sortOrder), asc(channels.id));
  for (const row of rows) {
    const list = labels.get(row.movieId) ?? [];
    list.push({ id: row.id, name: row.name, enabled: row.enabled, logoUrl: channelLogoUrl(row.id, row.logoUpdatedAt) });
    labels.set(row.movieId, list);
  }
  return labels;
}

/** Ids from the list that do not name an existing channel (a deleted label, a stale picker). */
export async function missingChannelIds(db: Queryable, ids: readonly number[]): Promise<number[]> {
  if (!ids.length) return [];
  const found = await db.select({ id: channels.id }).from(channels).where(inArray(channels.id, [...ids]));
  const known = new Set(found.map((row) => row.id));
  return ids.filter((id) => !known.has(id));
}

/** Replaces a movie's channel links. Other movie fields and the legacy category tags are untouched. */
export async function replaceMovieChannels(tx: Queryable, movieId: number, channelIds: readonly number[]) {
  await tx.delete(movieChannels).where(eq(movieChannels.movieId, movieId));
  if (channelIds.length) {
    await tx.insert(movieChannels).values(channelIds.map((channelId) => ({ movieId, channelId })));
  }
}
