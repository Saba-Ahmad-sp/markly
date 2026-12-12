import { expect, type Page, test } from "@playwright/test";

/** Random 11-char YouTube-style id so every test (and device project) uses fresh links. */
const vid = () =>
  Array.from(
    { length: 11 },
    () => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"[Math.floor(Math.random() * 64)],
  ).join("");
const uniq = () => Math.random().toString(36).slice(2, 7);

/** Fires the same event a real Ctrl V produces, with the given clipboard text. */
async function paste(page: Page, text: string) {
  await page.evaluate((t) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", t);
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

// On failure, print what the app told the user: the fastest way to see why.
test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus) {
    const toasts = await page
      .locator("[data-sonner-toast]")
      .allInnerTexts()
      .catch(() => []);
    console.log(`[${info.project.name}] ${info.title}: toasts = ${JSON.stringify(toasts)}`);
  }
});

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1000) < 768;

/** Creates a collection through the UI (sidebar on desktop, sheet on phone, rail sheet on tablet). */
async function createCollection(page: Page, name: string) {
  await page.goto("/");
  const width = page.viewportSize()?.width ?? 1366;
  if (width < 768) await page.getByRole("button", { name: /Switch collection/ }).click();
  else if (width < 1024) await page.getByRole("button", { name: "Show all collections" }).click();
  await page.getByRole("button", { name: "New collection" }).last().click();
  await page.getByRole("textbox", { name: "New collection name" }).fill(name);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/);
  // Wait for the new collection's own board (not the previous page's) before pasting.
  await expect(page.getByText(`${name} is empty`)).toBeVisible();
  return page.url();
}

const cards = (page: Page) => page.locator("article[data-link-id]");
/** A saved card for this YouTube id (any URL form), found without waiting for its preview. */
const cardFor = (page: Page, id: string) => page.locator(`article[data-link-id][data-url*="${id}"]`);

test("pasting a link inside a collection saves it there, with a thumbnail", async ({ page }) => {
  const id = vid();
  await createCollection(page, `Coding ${uniq()}`);
  await paste(page, `check this 👉 https://youtu.be/${id}?si=abc`);
  await expect(page.getByText(/^Saved to Coding/)).toBeVisible();
  const card = cards(page).filter({ hasText: `Sample video ${id}` });
  await expect(card).toBeVisible();
  await expect(card.locator("img")).toHaveAttribute("src", /\/api\/thumbs\/.+\.webp$/);
  await expect(card.getByText("12:34")).toBeVisible(); // duration badge
});

test("pasting several links shows a review sheet and saves them all", async ({ page }) => {
  await createCollection(page, `Recipes ${uniq()}`);
  const ids = [vid(), vid(), vid(), vid()];
  await paste(
    page,
    `From chat:\nhttps://www.youtube.com/watch?v=${ids[0]}\nhttps://youtu.be/${ids[1]}\nhttps://www.youtube.com/shorts/${ids[2]}\nyoutube.com/watch?v=${ids[3]}\nhttps://example.com/recipe-${uniq()}`,
  );
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Save 5 links to Recipes/)).toBeVisible();
  await dialog.getByRole("button", { name: "Save 5 links" }).click();
  await expect(page.getByText(/Saved 5 links to Recipes/)).toBeVisible();
  await expect(cards(page)).toHaveCount(5);
  // The Short gets a tall card
  const short = cardFor(page, ids[2] as string);
  await expect(short.locator("img")).toBeVisible();
  await expect(short).toBeVisible();
  const box = await short.boundingBox();
  expect(box && box.height > box.width).toBe(true);
});

test("a duplicate in another form jumps to the saved card and circles it", async ({ page }) => {
  const id = vid();
  const first = await createCollection(page, `Fitness ${uniq()}`);
  await paste(page, `https://youtu.be/${id}`);
  await expect(cardFor(page, id)).toBeVisible();

  await createCollection(page, `Other ${uniq()}`);
  await paste(page, `https://www.youtube.com/watch?v=${id}&feature=share`);
  await expect(page.getByText("Link already exists")).toBeVisible();
  await expect(page.getByText(/In Fitness/)).toBeVisible();
  await expect(page).toHaveURL(first);
  await expect(page.locator("svg.marker-ring")).toBeVisible();
  await expect(cardFor(page, id)).toBeInViewport();
});

test("Ctrl Shift V asks which collection to save into", async ({ page }) => {
  test.skip(isPhone(page), "keyboard shortcut is for keyboards");
  const target = `Design ${uniq()}`;
  await createCollection(page, target);
  await page.goto("/inbox");
  // Wait for the board itself, not the loading skeleton, before using its shortcuts.
  await expect(page.getByRole("heading", { name: "Inbox", level: 1 })).toBeVisible();
  await page.keyboard.down("Control");
  await page.keyboard.down("Shift");
  await page.keyboard.press("KeyV");
  await page.keyboard.up("Shift");
  await page.keyboard.up("Control");
  await paste(page, `https://youtu.be/${vid()}`);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Save to…")).toBeVisible();
  await dialog.getByRole("option", { name: new RegExp(target) }).click();
  await expect(page.getByText(new RegExp(`Saved to ${target}`))).toBeVisible();
});

test("selecting cards and copying puts their links on the clipboard", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await createCollection(page, `Copy ${uniq()}`);
  const ids = [vid(), vid(), vid()];
  await paste(page, ids.map((i) => `https://youtu.be/${i}`).join("\n"));
  await page.getByRole("dialog").getByRole("button", { name: "Save 3 links" }).click();
  await expect(cards(page)).toHaveCount(3);
  // Start selecting from the card menu (works on touch and mouse), then tick the others.
  const all = await cards(page).all();
  await all[0]?.getByRole("button", { name: /More actions/ }).click();
  await page.getByRole("menuitem", { name: "Select" }).click();
  for (const card of all.slice(1)) await card.getByRole("checkbox").click();
  const toolbar = page.getByRole("toolbar", { name: "Selected links" });
  await expect(toolbar.getByText("3 selected")).toBeVisible();
  await toolbar.getByRole("button", { name: /Copy links/ }).click();
  await expect(page.getByText("Copied 3 links")).toBeVisible();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  for (const i of ids) expect(clip).toContain(i);
  expect(clip.split("\n")).toHaveLength(3);
});

test("delete a link asks first, cancel keeps it, then undo brings it back", async ({ page }) => {
  const id = vid();
  await createCollection(page, `Undo ${uniq()}`);
  await paste(page, `https://youtu.be/${id}`);
  const card = cardFor(page, id);
  await expect(card).toBeVisible();
  // Cancel: nothing is deleted.
  await card.getByRole("button", { name: /More actions/ }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByRole("dialog", { name: "Delete this link?" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(card).toBeVisible();
  // Confirm: deleted, with undo.
  await card.getByRole("button", { name: /More actions/ }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete link" }).click();
  await expect(page.getByText("Deleted 1 link")).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
  await page
    .locator("[data-sonner-toast]")
    .filter({ hasText: "Deleted 1 link" })
    .getByRole("button", { name: "Undo" })
    .click();
  await expect(page.getByText("Restored 1 link")).toBeVisible();
  await expect(cardFor(page, id)).toBeVisible();
});

test("deleting a collection moves its links to Inbox", async ({ page }) => {
  const id = vid();
  const name = `Temp ${uniq()}`;
  await createCollection(page, name);
  await paste(page, `https://youtu.be/${id}`);
  await expect(cardFor(page, id)).toBeVisible();
  const width = page.viewportSize()?.width ?? 1366;
  if (width < 768) await page.getByRole("button", { name: /Switch collection/ }).click();
  else if (width < 1024) await page.getByRole("button", { name: "Show all collections" }).click();
  await page
    .getByRole("button", { name: `Options for ${name}` })
    .last()
    .click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete collection" }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(cardFor(page, id)).toBeVisible();
});

test("Search or jump opens and jumps to a page", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("ControlOrMeta+k");
  const box = page.getByPlaceholder("Search, jump to a collection, or paste a link");
  await expect(box).toBeVisible();
  await box.fill("inbox");
  await page.getByRole("option", { name: "Inbox" }).click();
  await expect(page).toHaveURL(/\/inbox$/);
});

test("Back closes an open popup instead of leaving the page", async ({ page }) => {
  await page.goto("/");
  await page.goto("/inbox");
  await expect(page.getByRole("heading", { name: "Inbox", level: 1 })).toBeVisible();
  // Search (top bar on phones, Ctrl K elsewhere)
  if (isPhone(page)) await page.getByRole("button", { name: "Search or jump" }).first().click();
  else await page.keyboard.press("ControlOrMeta+k");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close" })).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/inbox$/);
  // Phone collection sheet behaves the same
  if (isPhone(page)) {
    await page.getByRole("button", { name: /Switch collection/ }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(page).toHaveURL(/\/inbox$/);
  }
  // A real Back after that leaves the page as usual
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
});

test("tapping a collection in the collections sheet opens it, and Back returns", async ({ page }) => {
  const width = page.viewportSize()?.width ?? 1366;
  test.skip(width >= 1024, "laptops and desktops use the sidebar, not a sheet");
  const name = `Tap ${uniq()}`;
  await createCollection(page, name);
  await page.goto("/inbox");
  await expect(page.getByRole("heading", { name: "Inbox", level: 1 })).toBeAttached();
  await page.getByRole("button", { name: width < 768 ? /Switch collection/ : "Show all collections" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("link", { name: new RegExp(name) }).click();
  await expect(page).toHaveURL(/\/c\/[0-9a-f-]{36}$/);
  await expect(sheet).toBeHidden();
  await page.goBack();
  await expect(page).toHaveURL(/\/inbox$/);
});

test("the Account page opens from the address bar and says accounts are off in local mode", async ({ page }) => {
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
  await expect(page.getByText("no account to manage")).toBeVisible();
});

test("the login page shows the illustrated light table on large screens", async ({ page }) => {
  await page.goto("/login");
  const wide = (page.viewportSize()?.width ?? 0) >= 1024;
  await expect(page.getByText("Already saved. It's right here.")).toBeVisible({ visible: wide });
});

test("the layout fits the screen with the right navigation for the device", async ({ page }) => {
  await page.goto("/");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const width = page.viewportSize()?.width ?? 1366;
  if (width < 768) {
    await expect(page.getByRole("button", { name: /Switch collection/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Paste", exact: true })).toBeVisible();
  } else if (width < 1024) {
    await expect(page.getByRole("button", { name: "Show all collections" })).toBeVisible();
  } else {
    await expect(page.getByRole("link", { name: /Markly/ }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Search or jump/ })).toBeVisible();
  }
  // Touch screens always show card actions; every touch target is at least 44px
  if (await page.evaluate(() => matchMedia("(pointer: coarse)").matches)) {
    const small = await page.evaluate(
      () =>
        [...document.querySelectorAll("main button, header button")]
          .filter((b) => (b as HTMLElement).offsetParent)
          .map((b) => b.getBoundingClientRect())
          .filter((r) => r.width < 43 || r.height < 43).length,
    );
    expect(small).toBe(0);
  }
});
