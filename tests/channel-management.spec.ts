import { test, expect, type APIRequestContext } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { preparePage, expectNoOverflow, testAdminCredentials } from "./helpers";

// A channel is a movie platform label: its form has only a name and a logo.
// The movie form lists only admin-created channels, and a saved selection is
// shown on the customer movie page with the channel's current name and logo.
test("channel labels: name + logo, movie selection, customer association, rename, logo replace, delete", async ({ page }, info) => {
  test.setTimeout(180_000);
  const request = page.request; // Share the browser session, not a separate API cookie jar.
  await preparePage(page);
  const suffix = `${Date.now()}-${info.project.name}`;
  const name = `Browser channel ${suffix}`;
  const movieTitle = `Browser title ${suffix}`;
  const channelIds: number[] = [];
  const movieIds: number[] = [];
  const login = await request.post("/api/admin/login", { data: testAdminCredentials() });
  expect(login.ok()).toBeTruthy();
  try {
    await page.goto("/gate-keeper/dashboard", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "channels", exact: true }).click();
    await page.getByRole("button", { name: "+ Add", exact: true }).click();

    // Only the two inputs the product allows.
    await expect(page.getByLabel("Channel Name", { exact: true })).toBeVisible();
    await expect(page.getByText("Channel Logo Upload", { exact: true })).toBeVisible();
    for (const removed of ["Stream URL", "Category", "Description", "Sort order"]) {
      await expect(page.getByLabel(removed, { exact: true })).toHaveCount(0);
    }

    await page.getByLabel("Channel Name", { exact: true }).fill(name);
    const bytes = await readFile("public/icon-192.png");
    await page.locator("#channel-logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: bytes });
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: `Edit ${name}`, exact: true })).toBeVisible();

    const channels = await (await request.get("/api/admin/channels")).json();
    const channel = channels.find((row: { name: string }) => row.name === name);
    expect(channel).toBeTruthy();
    channelIds.push(channel.id);
    expect(channel.logoUrl).toBeTruthy();
    expect((await (await request.get(channel.logoUrl)).body()).equals(bytes)).toBeTruthy();
    await expectNoOverflow(page);

    // The movie form offers this channel by its real name and logo, and nothing hardcoded.
    await page.getByRole("button", { name: "movies", exact: true }).click();
    await page.getByRole("button", { name: "+ Add", exact: true }).click();
    const picker = page.getByRole("group", { name: "Movie channels" });
    await expect(picker.getByRole("button", { name })).toBeVisible();
    await expect(picker.getByText("Netflix", { exact: true })).toHaveCount(0);
    await expect(picker.getByText("Prime Video", { exact: true })).toHaveCount(0);
    await page.getByText("Title", { exact: true }).locator("xpath=..").locator("input").fill(movieTitle);
    await picker.getByRole("button", { name }).click();
    await expect(picker.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText(movieTitle, { exact: true })).toBeVisible();
    const movies = await (await request.get("/api/movies?limit=500&includeUnavailable=true")).json();
    const movie = movies.find((row: { title: string }) => row.title === movieTitle);
    expect(movie).toBeTruthy();
    movieIds.push(movie.id);
    expect(movie.channels.map((row: { id: number }) => row.id)).toContain(channel.id);

    // The customer app shows the association on the movie page.
    await page.goto(`/movie/${movie.id}`, { waitUntil: "domcontentloaded" });
    const availability = page.getByLabel("Available on", { exact: true });
    await expect(availability).toContainText(name);
    await expectNoOverflow(page);

    // Rename and logo replacement reach the movie page without re-saving the movie.
    await page.goto("/gate-keeper/dashboard", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "channels", exact: true }).click();
    await page.getByRole("button", { name: `Edit ${name}`, exact: true }).click();
    await page.getByLabel("Channel Name", { exact: true }).fill(`${name} renamed`);
    await page.locator("#channel-logo").setInputFiles({ name: "logo2.png", mimeType: "image/png", buffer: await readFile("public/icon-512.png") });
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: `Edit ${name} renamed`, exact: true })).toBeVisible();
    await page.goto(`/movie/${movie.id}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByLabel("Available on", { exact: true })).toContainText(`${name} renamed`);

    // Delete removes the channel from the picker and from the movie page; the movie stays.
    await page.goto("/gate-keeper/dashboard", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "channels", exact: true }).click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: `Delete ${name} renamed`, exact: true }).click();
    await expect(page.getByRole("button", { name: `Edit ${name} renamed`, exact: true })).toHaveCount(0);
    channelIds.length = 0;
    await page.goto(`/movie/${movie.id}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByLabel("Available on", { exact: true })).toHaveCount(0);
    expect((await (await request.get(`/api/movies/${movie.id}`)).json()).title).toBe(movieTitle);
  } finally {
    await cleanup(request, movieIds, channelIds);
  }
});

async function cleanup(request: APIRequestContext, movies: number[], channels: number[]) {
  for (const id of movies) await request.delete(`/api/movies/${id}`);
  for (const id of channels) await request.delete(`/api/admin/channels/${id}`);
}
