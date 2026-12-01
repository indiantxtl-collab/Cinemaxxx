import { and, asc, eq, isNull, or } from "drizzle-orm";
import { categories, channelLogos, channels } from "@/db/schema";
import { normalizeChannel } from "@/db/rows";
import { withDb } from "@/db/with-db";

/**
 * Channels carry no category of their own any more, so every channel row is
 * read through a left join. A legacy channel that still points at a disabled
 * category keeps its previous public behaviour and stays hidden.
 */
export const channelSelection = {
  channel: channels,
  categoryName: categories.name,
  categorySlug: categories.slug,
  logoUpdatedAt: channelLogos.updatedAt,
};

/** The studio sees disabled records; the public catalogue never does. */
export async function listChannels(admin: boolean, categoryId?: number) {
  const rows = await withDb((db) => {
    const query = db.select(channelSelection).from(channels)
      .leftJoin(categories, eq(channels.categoryId, categories.id))
      .leftJoin(channelLogos, eq(channels.id, channelLogos.channelId));
    const publicOnly = and(eq(channels.enabled, true), or(isNull(channels.categoryId), eq(categories.enabled, true)));
    const condition = categoryId !== undefined
      ? and(eq(channels.categoryId, categoryId), admin ? undefined : publicOnly)
      : admin ? undefined : publicOnly;
    const filtered = condition ? query.where(condition) : query;
    return filtered.orderBy(asc(channels.sortOrder), asc(channels.id));
  });
  return rows.map((row) => normalizeChannel(row));
}
