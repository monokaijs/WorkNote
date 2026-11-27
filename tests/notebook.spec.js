import { test, expect } from "@playwright/test";

test("edited Markdown and the application shell survive an offline reload", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "A place for your thoughts" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "New note", exact: true }).click();
  await page.getByLabel("Note name").fill("Field notes");
  await page.getByRole("button", { name: "Create note" }).click();
  await page
    .getByRole("textbox", { name: "Markdown editor" })
    .fill(
      "# Field notes\n\n| Place | Date |\n|---|---|\n| Hue | Tuesday |\n\n- [x] Done",
    );
  expect(await page.evaluate(() => window.workspaceBeforeClose())).toBe(true);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("cell", { name: "Hue" })).toBeVisible();
  await expect(page.locator("article input:checked")).toHaveCount(1);
});

test("selected folder saves Markdown in place and protects external edits", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle("Writing", {
        create: true,
      });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Choose folder…" }).click();
  await expect(page.getByText("No notes in this folder.")).toBeVisible();
  await page
    .getByRole("button", { name: "New note", exact: true })
    .first()
    .click();
  await page.getByLabel("Note name").fill("Sketch");
  await page.getByRole("button", { name: "Create note" }).click();
  const editor = page.getByRole("textbox", { name: "Markdown editor" });
  await editor.fill("# First draft");
  expect(await page.evaluate(() => window.workspaceBeforeClose())).toBe(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "First draft" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Write", exact: true }).click();
  const onDisk = await page.evaluate(async () => {
    const dir = await window.showDirectoryPicker();
    const file = await dir.getFileHandle("Sketch.md");
    const content = await (await file.getFile()).text();
    const writer = await file.createWritable();
    await writer.write("External edit");
    await writer.close();
    return content;
  });
  expect(onDisk).toBe("# First draft");
  await editor.fill("Unsaved draft");
  expect(await page.evaluate(() => window.workspaceBeforeClose())).toBe(false);
  await expect(page.getByRole("alert")).toContainText("changed elsewhere");
});
