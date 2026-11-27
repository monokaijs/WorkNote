import { test, expect } from "@playwright/test";

async function pasteMarkdown(page, markdown) {
  const editor = page.getByRole("textbox", { name: "Markdown editor" });
  await editor.focus();
  await editor.press("ControlOrMeta+a");
  await editor.evaluate((element, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    element.dispatchEvent(
      new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData,
      }),
    );
  }, markdown);
}
async function newNote(page, name) {
  await page
    .getByRole("button", { name: "New note", exact: true })
    .first()
    .click();
  await page.getByLabel("Note name").fill(name);
  await page.getByRole("button", { name: "Create note" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
test("Markdown renders and edits on the same page and survives an offline reload", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "A place for your thoughts" }),
  ).toBeVisible();
  await expect(page.locator("footer")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /^(Read|Write)$/ }),
  ).toHaveCount(0);
  await newNote(page, "Field notes");
  await pasteMarkdown(
    page,
    "# Field notes\n\n| Place | Date |\n|---|---|\n| Hue | Tuesday |\n\n- [ ] Draft",
  );
  await expect(page.getByRole("cell", { name: "Hue" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Task complete" }).check();
  expect(await page.evaluate(() => window.workspaceBeforeClose())).toBe(true);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("cell", { name: "Hue" })).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "Task complete" }),
  ).toBeChecked();
  await page.getByRole("cell", { name: "Hue" }).getByText("Hue").dblclick();
  await page.keyboard.type("Hue City");
  await expect(page.getByRole("cell", { name: "Hue City" })).toBeVisible();
});
test("selected folder saves formatted Markdown in place and protects external edits", async ({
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
  await newNote(page, "Sketch");
  await pasteMarkdown(page, "# First draft");
  expect(await page.evaluate(() => window.workspaceBeforeClose())).toBe(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "First draft" }),
  ).toBeVisible();
  const onDisk = await page.evaluate(async () => {
    const file = await (
      await window.showDirectoryPicker()
    ).getFileHandle("Sketch.md");
    const content = await (await file.getFile()).text();
    const writer = await file.createWritable();
    await writer.write("External edit");
    await writer.close();
    return content;
  });
  expect(onDisk.trim()).toBe("# First draft");
  await pasteMarkdown(page, "Unsaved draft");
  expect(await page.evaluate(() => window.workspaceBeforeClose())).toBe(false);
  await expect(page.getByRole("alert")).toContainText("changed elsewhere");
});
test("typing a Markdown shortcut immediately creates a formatted heading", async ({
  page,
}) => {
  await page.goto("/");
  await newNote(page, "Live editing");
  const editor = page.getByRole("textbox", { name: "Markdown editor" });
  await editor.focus();
  await editor.press("ControlOrMeta+End");
  await editor.press("Enter");
  await editor.pressSequentially("## A new heading");
  await expect(
    editor.getByRole("heading", { level: 2, name: "A new heading" }),
  ).toBeVisible();
});
