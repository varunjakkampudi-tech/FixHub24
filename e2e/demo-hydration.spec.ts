import { test, expect } from "@playwright/test";

// Demo-fixture project only (fictional data, local loopback).
test("hydrates the local preview and completes a fixture reset without browser errors", async ({
  baseURL,
  page,
}) => {
  expect(baseURL, "Fixture mutation is local-only").toMatch(
    /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/,
  );
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.addInitScript(() => {
    // Stored English choice: these specs assert English copy; the
    // first-visit English default is covered in locale-booking-continuity.
    localStorage.setItem("fixhub24-locale", "en-IN");
  });
  const response = await page.goto("/demo");
  expect(response?.ok()).toBe(true);
  await expect(page.getByRole("heading", { name: "End-to-End Preview", exact: true })).toBeVisible();

  await page.getByLabel("Test scenario", { exact: true }).selectOption("expiry");
  await page.getByRole("button", { name: "Reset fixtures", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Reset fixtures", exact: true }).click();
  await expect(dialog).toBeHidden();
  const restoredScenario = await page.evaluate(() => {
    const saved = localStorage.getItem("fixhub24-fictional-demo-v1");
    return saved ? JSON.parse(saved).scenario : null;
  });
  expect(restoredScenario).toBe("expiry");

  expect(pageErrors, "Uncaught errors during preview startup or fixture reset").toEqual([]);
  expect(consoleErrors, "Console errors during preview startup or fixture reset").toEqual([]);
});
