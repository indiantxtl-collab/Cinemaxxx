import { NextRequest, NextResponse } from "next/server";
import { movies } from "@/db/schema";
import { describeDbError, withDb } from "@/db/with-db";
import { channelIdsInput, moviePatch, normalizeMovie, ValidationError } from "@/db/rows";
import { channelLabelsForMovies, CHANNEL_CHOICE_MESSAGE, missingChannelIds, replaceMovieChannels } from "@/db/movie-channels";
import { badRequest, isAdmin, notFound, parseId, readJson, unauthorized } from "@/lib/api";
import { eq } from "drizzle-orm";
import { publicMovie } from "@/lib/movies";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    void _req;
    const { id: rawId } = await params;
    const id = parseId(rawId);
    if (id === null) return badRequest("Invalid id");

    const result = await withDb((db) => db.select().from(movies).where(eq(movies.id, id)));
    if (!result.length) return notFound("Movie not found");

    const row = result[0] as Record<string, unknown>;
    const admin = await isAdmin(_req);
    const labels = await withDb((db) => channelLabelsForMovies(db, [id], admin));
    return NextResponse.json({ ...publicMovie(row), channels: labels.get(id) ?? [] }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api/movies/:id] GET failed:", e);
    return NextResponse.json({ error: describeDbError(e).message }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdmin(req))) return unauthorized();

    const { id: rawId } = await params;
    const id = parseId(rawId);
    if (id === null) return badRequest("Invalid id");

    const body = await readJson(req);
    if (!body) return badRequest("Invalid JSON body");

    // Channel links are optional in an edit: a body without them leaves the links alone.
    let channelIds: number[] | undefined;
    let patch: ReturnType<typeof moviePatch> | null = null;
    try {
      channelIds = channelIdsInput(body);
      const hasFields = Object.keys(body).some((key) => key !== "channelIds");
      if (hasFields) patch = moviePatch(body);
      else if (channelIds === undefined) return badRequest("No fields to update");
    } catch (error) {
      if (error instanceof ValidationError) return badRequest(error.message);
      throw error;
    }

    const outcome = await withDb((db) => db.transaction(async (tx) => {
      const [existing] = await tx.select({ id: movies.id }).from(movies).where(eq(movies.id, id)).limit(1);
      if (!existing) return { status: "missing" as const };
      if (channelIds?.length && (await missingChannelIds(tx, channelIds)).length) return { status: "stale" as const };
      const [row] = patch
        ? await tx.update(movies).set(patch).where(eq(movies.id, id)).returning()
        : await tx.select().from(movies).where(eq(movies.id, id));
      if (channelIds !== undefined) await replaceMovieChannels(tx, id, channelIds);
      return { status: "ok" as const, row };
    }));
    if (outcome.status === "missing") return notFound("Movie not found");
    if (outcome.status === "stale") return badRequest(CHANNEL_CHOICE_MESSAGE);

    const labels = await withDb((db) => channelLabelsForMovies(db, [id], true));
    return NextResponse.json(
      { ...normalizeMovie(outcome.row as Record<string, unknown>), channels: labels.get(id) ?? [] },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    console.error("[api/movies/:id] PUT failed:", e);
    return NextResponse.json({ error: describeDbError(e).message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdmin(req))) return unauthorized();

    const { id: rawId } = await params;
    const id = parseId(rawId);
    if (id === null) return badRequest("Invalid id");

    const removed = await withDb((db) => db.delete(movies).where(eq(movies.id, id)).returning({ id: movies.id }));
    if (!removed.length) return notFound("Movie not found");

    return NextResponse.json({ success: true, id }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api/movies/:id] DELETE failed:", e);
    return NextResponse.json({ error: describeDbError(e).message }, { status: 500 });
  }
}
