#!/usr/bin/env node
/** Real HTTP + PostgreSQL checks. Creates only uniquely marked rows and cleans up.
 * BASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD are required; no credentials/DB defaults.
 */
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";

const base = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
if (!email || !password) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD for the test deployment.");
const marker = `channel-verification-${Date.now()}-${randomBytes(3).toString("hex")}`;
let cookie = "";
let checks = 0;
const categoryIds = new Set();
const channelIds = new Set();
const movieIds = new Set();
function check(value, label) { assert.ok(value, label); checks++; console.log(`  ✓ ${label}`); }
async function call(path, { method = "GET", body, auth = true, headers = {}, raw = false } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { ...(auth && cookie ? { Cookie: cookie } : {}), ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...headers },
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = response.headers.getSetCookie();
  if (setCookie.length) cookie = setCookie.map((value) => value.split(";")[0]).join("; ");
  const bytes = raw ? Buffer.from(await response.arrayBuffer()) : null;
  const data = raw ? null : await response.json().catch(() => null);
  return { response, data, bytes };
}
async function status(path, expected, options) {
  const result = await call(path, options);
  check(result.response.status === expected, `${options?.method || "GET"} ${path.replace(/\d+/g, ":id")} → ${expected}`);
  return result;
}
async function cleanup() {
  for (const id of movieIds) await call(`/api/movies/${id}`, { method: "DELETE" });
  for (const id of channelIds) await call(`/api/admin/channels/${id}`, { method: "DELETE" });
  for (const id of categoryIds) await call(`/api/categories/${id}`, { method: "DELETE" });
}
try {
  await status("/api/admin/channels", 401, { auth: false });
  await status("/api/categories", 401, { method: "POST", auth: false, body: { name: marker } });
  await status("/api/admin/channels/reorder", 401, { method: "PUT", auth: false, body: { ids: [] } });
  const login = await status("/api/admin/login", 200, { method: "POST", auth: false, body: { email, password } });
  check(Boolean(cookie), "login establishes a session");
  check(login.response.headers.getSetCookie().some((value) => /HttpOnly/i.test(value) && /SameSite=lax/i.test(value)), "session cookie is HttpOnly and SameSite");
  await status("/api/admin/login", 401, { method: "POST", auth: false, body: { email, password: `${password}-wrong` } });
  check(Boolean(cookie), "a failed login does not replace the valid test jar");

  const a = await status("/api/categories", 201, { method: "POST", body: { name: `${marker} A`, sortOrder: 2 } });
  const b = await status("/api/categories", 201, { method: "POST", body: { name: `${marker} B`, sortOrder: 1, enabled: false } });
  const categoryA = a.data.id, categoryB = b.data.id;
  categoryIds.add(categoryA); categoryIds.add(categoryB);
  check(a.data.slug.length > 0 && a.data.enabled === true, "category defaults and generated slug persist");
  await status("/api/categories", 400, { method: "POST", body: { name: a.data.name } });
  await status(`/api/categories/${categoryA}`, 400, { method: "PUT", body: { sortOrder: -1 } });
  await status(`/api/categories/${categoryA}`, 400, { method: "PUT", body: { enabled: "false" } });
  await status(`/api/categories/${categoryA}`, 400, { method: "PUT", body: { name: " " } });
  await status("/api/categories/2147483648", 400);
  const renamed = await status(`/api/categories/${categoryA}`, 200, { method: "PUT", body: { name: `${marker} renamed`, slug: `${marker}-renamed`, sortOrder: 3 } });
  check(renamed.data.slug === `${marker}-renamed`, "category rename/slug update persists");
  check((await call(`/api/categories/${categoryA}`)).data.name === renamed.data.name, "fresh category read sees the update");
  await status("/api/admin/categories/reorder", 400, { method: "PUT", body: { ids: [categoryA, categoryA] } });
  await status("/api/admin/categories/reorder", 400, { method: "PUT", body: { ids: [categoryA, 2147483647] } });
  // Include all existing categories so the reorder preserves unrelated records.
  const allCategories = (await call("/api/categories")).data;
  const order = [categoryB, categoryA, ...allCategories.filter((row) => ![categoryA, categoryB].includes(row.id)).map((row) => row.id)];
  await status("/api/admin/categories/reorder", 200, { method: "PUT", body: { ids: order } });
  const orderedCategories = (await call("/api/categories")).data;
  check(orderedCategories[0].id === categoryB && orderedCategories[1].id === categoryA, "category order survives a fresh list");

  // A channel is a platform label: a name is enough. Category and stream are optional.
  const created = await status("/api/admin/channels", 201, { method: "POST", body: { name: `${marker} label` } });
  const id = created.data.id; channelIds.add(id);
  check(created.data.logoUrl === null && created.data.categoryId === null && created.data.streamUrl === "", "a channel is created from its name alone");
  check(created.data.enabled === true, "a new channel label is enabled");
  const second = await status("/api/admin/channels", 201, { method: "POST", body: { name: `${marker} second` } });
  channelIds.add(second.data.id);
  check(second.data.sortOrder > created.data.sortOrder, "a new label is placed after the existing ones");
  for (const body of [{ name: "" }, { name: "   " }, { name: "x".repeat(201) }, {}]) {
    await status("/api/admin/channels", 400, { method: "POST", body });
  }
  await status("/api/admin/channels", 400, { method: "POST", body: { name: `${marker} bad`, categoryId: 2147483647 } });
  await status("/api/admin/channels", 400, { method: "POST", body: { name: `${marker} bad`, streamUrl: "javascript:alert(1)" } });
  await status("/api/admin/channels", 400, { method: "POST", body: { name: `${marker} bad`, streamUrl: "https://user:secret@example.invalid/a.m3u8" } });
  const renamedLabel = await status(`/api/admin/channels/${id}`, 200, { method: "PUT", body: { name: `${marker} renamed` } });
  check(renamedLabel.data.name === `${marker} renamed`, "channel rename persists");
  await status(`/api/admin/channels/${id}`, 400, { method: "PUT", body: { name: "" } });
  await status(`/api/admin/channels/${id}`, 200, { method: "PUT", body: { enabled: false } });
  check(!(await call("/api/channels")).data.some((row) => row.id === id), "a disabled channel is hidden from the public list");
  await status(`/api/admin/channels/${id}`, 200, { method: "PUT", body: { enabled: true } });
  check((await call("/api/channels")).data.some((row) => row.id === id), "an enabled channel is publicly listed");
  const allChannels = (await call("/api/admin/channels")).data;
  const channelOrder = [id, second.data.id, ...allChannels.filter((row) => ![id, second.data.id].includes(row.id)).map((row) => row.id)];
  await status("/api/admin/channels/reorder", 400, { method: "PUT", body: { ids: [id, 2147483647] } });
  await status("/api/admin/channels/reorder", 200, { method: "PUT", body: { ids: channelOrder } });
  check((await call("/api/admin/channels")).data.find((row) => row.id === id).sortOrder === 0, "channel reorder persists");

  // Movies carry their channels by stable id; names and logos are read live.
  const movie = await status("/api/movies", 201, { method: "POST", body: { title: `${marker} movie`, channelIds: [id, second.data.id] } });
  const movieId = movie.data.id; movieIds.add(movieId);
  const sortedIds = (rows) => rows.map((row) => row.id).sort((a, b) => a - b);
  check(JSON.stringify(sortedIds(movie.data.channels)) === JSON.stringify([id, second.data.id].sort((a, b) => a - b)), "a new movie saves its selected channels");
  check(movie.data.channels.find((row) => row.id === id).name === `${marker} renamed`, "a saved movie shows the channel's current name");
  check((await call(`/api/movies/${movieId}`)).data.channels.length === 2, "the movie detail endpoint returns the channels");
  check(((await call("/api/movies?limit=500")).data.find((row) => row.id === movieId) || {}).channels?.length === 2, "the catalogue list returns the channels");
  await status("/api/movies", 400, { method: "POST", body: { title: `${marker} stale`, channelIds: [2147483647] } });
  await status(`/api/movies/${movieId}`, 400, { method: "PUT", body: { channelIds: [id, 2147483647] } });
  check((await call(`/api/movies/${movieId}`)).data.channels.length === 2, "a rejected stale selection leaves the movie unchanged");
  await status("/api/movies", 400, { method: "POST", body: { title: `${marker} bad ids`, channelIds: ["abc"] } });
  await status(`/api/movies/${movieId}`, 200, { method: "PUT", body: { title: `${marker} movie edited` } });
  check((await call(`/api/movies/${movieId}`)).data.channels.length === 2, "a movie edit without channelIds keeps its channels");
  await status(`/api/admin/channels/${id}`, 200, { method: "PUT", body: { enabled: false } });
  const publicMovie = (await call(`/api/movies/${movieId}`, { auth: false })).data;
  check(publicMovie.channels.length === 1 && publicMovie.channels[0].id === second.data.id, "a disabled channel is hidden from the public movie");
  const studioMovie = (await call(`/api/movies/${movieId}`)).data;
  check(studioMovie.channels.length === 2, "the studio still sees a movie's disabled channel, so an edit cannot drop it");
  await status(`/api/admin/channels/${id}`, 200, { method: "PUT", body: { enabled: true } });
  await status(`/api/movies/${movieId}`, 200, { method: "PUT", body: { channelIds: [second.data.id] } });
  check((await call(`/api/movies/${movieId}`)).data.channels.map((row) => row.id).join() === String(second.data.id), "a movie's selection can be changed");
  await status(`/api/movies/${movieId}`, 200, { method: "PUT", body: { channelIds: [] } });
  check((await call(`/api/movies/${movieId}`)).data.channels.length === 0, "a movie's selection can be cleared");
  await status(`/api/movies/${movieId}`, 200, { method: "PUT", body: { channelIds: [id, second.data.id] } });
  await status(`/api/admin/channels/${second.data.id}`, 200, { method: "DELETE" }); channelIds.delete(second.data.id);
  const afterDelete = (await call(`/api/movies/${movieId}`)).data;
  check(afterDelete.channels.length === 1 && afterDelete.channels[0].id === id, "a deleted channel disappears from every movie, the movie is kept");
  check(afterDelete.title === `${marker} movie edited`, "deleting a channel keeps the movie and its other fields");
  await status(`/api/admin/channels/${id}`, 200, { method: "PUT", body: { name: `${marker} updated name` } });
  check((await call(`/api/movies/${movieId}`)).data.channels[0].name === `${marker} updated name`, "a channel rename shows on the movie without a re-save");
  await status(`/api/movies/${movieId}`, 200, { method: "DELETE" }); movieIds.delete(movieId);

  // Logo storage: upload, replace, serve, remove.
  const logoId = id;
  const png = await readFile(new URL("../public/icon-192.png", import.meta.url));
  const form = new FormData(); form.set("logo", new Blob([png], { type: "image/png" }), "logo.png");
  const uploaded = await status(`/api/admin/channels/${logoId}/logo`, 200, { method: "POST", body: form });
  check(uploaded.data.logoUrl?.includes(`/api/channels/${logoId}/logo?v=`), "logo upload returns a persisted versioned URL");
  const logo = await call(`/api/channels/${logoId}/logo`, { auth: false, raw: true });
  check(logo.response.status === 200 && logo.bytes.equals(png), "public logo bytes equal the uploaded file");
  const hash = createHash("sha256").update(png).digest("hex");
  check(logo.response.headers.get("etag") === `"${hash}"`, "logo ETag is the stored SHA-256");
  check(logo.response.headers.get("x-content-type-options") === "nosniff", "logo response prevents MIME sniffing");
  await status(`/api/channels/${logoId}/logo`, 304, { auth: false, headers: { "If-None-Match": `"${hash}"` }, raw: true });
  const replacement = await readFile(new URL("../public/icon-512.png", import.meta.url));
  const replace = new FormData(); replace.set("logo", new Blob([replacement], { type: "image/png" }), "replacement.png");
  await status(`/api/admin/channels/${logoId}/logo`, 200, { method: "POST", body: replace });
  check((await call(`/api/channels/${logoId}/logo`, { raw: true })).bytes.equals(replacement), "replacement overwrites the bytes");
  const invalid = new FormData(); invalid.set("logo", new Blob(["<svg onload='alert(1)'></svg>"], { type: "image/png" }), "fake.png");
  await status(`/api/admin/channels/${logoId}/logo`, 400, { method: "POST", body: invalid });
  const oversized = new FormData(); oversized.set("logo", new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: "image/png" }), "large.png");
  await status(`/api/admin/channels/${logoId}/logo`, 400, { method: "POST", body: oversized });
  await status(`/api/admin/channels/${logoId}/logo`, 200, { method: "DELETE" });
  check((await call(`/api/admin/channels/${logoId}`)).data.logoUrl === null, "logo removal persists");
  await status(`/api/channels/${logoId}/logo`, 404, { auth: false });
  await status(`/api/admin/channels/${logoId}`, 200, { method: "DELETE" }); channelIds.delete(logoId);
  await status(`/api/admin/channels/${logoId}`, 404);
  await status(`/api/admin/channels/${logoId}/logo`, 404, { method: "DELETE" });
  await status(`/api/categories/${categoryA}`, 200, { method: "DELETE" }); categoryIds.delete(categoryA);
  await status(`/api/categories/${categoryB}`, 200, { method: "DELETE" }); categoryIds.delete(categoryB);
  console.log(`\nchecks: ${checks}, failures: 0`);
} finally {
  await cleanup();
}
