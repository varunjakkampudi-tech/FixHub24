import { expect, test } from "@playwright/test";

test("preview analytics uses booked preview quotes and does not infer real revenue", async ({
  baseURL,
  page,
}) => {
  expect(baseURL, "The fictional preview must be served on loopback").toMatch(
    /^http:\/\/(127\.0\.0\.1|localhost):\d+\/?$/,
  );
  await page.addInitScript(() => {
    // Stored English choice for the English assertions below; the spec
    // switches to Telugu explicitly at the end.
    if (!localStorage.getItem("fixhub24-locale"))
      localStorage.setItem("fixhub24-locale", "en-IN");
  });
  await page.goto("/demo");
  await page.getByRole("link", { name: /Admin \(Me\)/ }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await page.evaluate(() => {
    const key = "fixhub24-fictional-demo-v1";
    const state = JSON.parse(localStorage.getItem(key) ?? "null");
    const complete = state.bookings.find(
      (booking: { status: string }) => booking.status === "complete",
    );
    const cancelled = state.bookings.find(
      (booking: { status: string }) => booking.status === "cancelled",
    );
    const draft = state.bookings.find((booking: { status: string }) => booking.status === "draft");
    state.bookings = [
      { ...complete, approvedQuote: { ...complete.approvedQuote, total: 987 } },
      { ...complete, id: "PREVIEW-NO-QUOTE", approvedQuote: null },
      { ...cancelled, approvedQuote: { ...complete.approvedQuote, total: 99999 } },
      { ...draft, approvedQuote: { ...complete.approvedQuote, total: 88888 } },
    ];
    // A subsequent catalogue rate change must not reprice the completed record.
    state.policy[complete.category].visit = 150000;
    localStorage.setItem(key, JSON.stringify(state));
  });

  await page.goto("/admin/analytics");
  await expect(page.getByRole("heading", { name: "Local preview analytics" })).toBeVisible();
  await expect(page.getByText("987.00", { exact: false })).toBeVisible();
  await expect(page.getByText("1 of 2 completed records have an approved quote")).toBeVisible();
  await expect(page.getByText("50%", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/Live Engine Active|Customer Satisfaction|99\.98%|18\.4%/),
  ).toHaveCount(0);

  await page.evaluate(() => {
    const key = "fixhub24-fictional-demo-v1";
    const state = JSON.parse(localStorage.getItem(key) ?? "null");
    localStorage.setItem(key, JSON.stringify({ ...state, bookings: [] }));
  });
  await page.reload();
  await expect(page.getByText("No preview bookings yet.")).toBeVisible();
  await expect(page.getByText("100%", { exact: true })).toHaveCount(0);
  await expect(page.getByText("987.00", { exact: false })).toHaveCount(0);

  await page.evaluate(() => {
    localStorage.setItem("fixhub24-fictional-demo-v1", "{invalid-json");
    localStorage.setItem("fixhub24-locale", "te-IN");
    localStorage.setItem("fixhub24-demo-language-sample-admin", "te-IN");
  });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  await expect(page.getByRole("heading", { name: "స్థానిక ప్రివ్యూ గణాంకాలు" })).toBeVisible();
  await expect(page.getByText("12 ప్రివ్యూ బుకింగ్‌లలో 1 పూర్తయ్యాయి")).toBeVisible();
});
