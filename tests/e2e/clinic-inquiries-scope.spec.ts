import { expect, test, type Page, type Route } from "@playwright/test"

async function signIn(page: Page) {
  await page.goto("/login")
  await page.getByLabel("Email address").fill("clinic-staff@example.com")
  await page.getByLabel("Password").fill("clinic-dashboard-test")
  await Promise.all([
    page.waitForURL(/\/clinics\/controlled-clinic\?section=dashboard$/),
    page.getByRole("button", { name: "Sign in" }).click(),
  ])
  await page.waitForLoadState("networkidle")
  await page.getByRole("button", { name: "Inquiries", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Inquiries", exact: true })).toBeVisible()
}
async function switchTo(page: Page, name: string) {
  await page.getByRole("button", { name: /Switch clinic location/ }).click()
  await page.getByRole("menuitem", { name: new RegExp(name) }).click()
}

test("retains draft decisions and isolates inquiry commands, attachments and delayed details", async ({
  page,
  context,
  baseURL,
}) => {
  const runtimeErrors: string[] = []
  page.on("pageerror", (error) => runtimeErrors.push(error.message))
  await context.addCookies([{ name: "clinic_dashboard_controlled_clinics", value: "many", url: baseURL! }])
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page)
  await page.getByRole("button", { name: /Lukas Weber/ }).click()
  const detail = page.getByRole("region", { name: "Inquiry from Lukas Weber" })
  await expect(detail).toBeVisible()
  const reply = detail.getByRole("textbox", { name: "Reply to patient" })
  await reply.fill("Original clinic unsent reply.")
  await switchTo(page, "Second Controlled Clinic")
  const departure = page.getByRole("alertdialog")
  await expect(departure).toBeVisible()
  await expect(departure).toHaveCSS("opacity", "1")
  await expect(departure).toHaveCSS("background-color", "rgb(255, 255, 255)")
  await page.screenshot({
    path: "output/playwright/235-inquiry-departure-light.png",
    fullPage: true,
    animations: "disabled",
  })
  await departure.getByRole("button", { name: "Keep editing" }).click()
  await expect(reply).toHaveValue("Original clinic unsent reply.")
  await expect(page).toHaveURL(/\/clinics\/controlled-clinic/)
  await detail.getByLabel("Choose reply attachment").setInputFiles({
    buffer: Buffer.from("synthetic inquiry attachment"),
    mimeType: "application/pdf",
    name: "clinic-scope.pdf",
  })
  await expect(detail.getByText("Uploading clinic-scope.pdf.")).not.toBeVisible()
  await expect(detail.getByText("clinic-scope.pdf", { exact: true })).toBeVisible()
  await reply.fill("Scoped reply persisted in the original clinic.")
  await detail.getByRole("button", { name: "Send reply" }).click()
  await expect(detail.getByText("Scoped reply persisted in the original clinic.")).toBeVisible()
  await detail.getByRole("button", { name: "Internal note", exact: true }).click()
  await detail.getByRole("textbox", { name: "Internal note" }).fill("Scoped internal note.")
  await detail.getByRole("button", { name: "Add note" }).click()
  await expect(detail.getByText("Scoped internal note.")).toBeVisible()
  await detail.getByRole("button", { name: "More actions" }).click()
  await page.getByRole("menuitem", { name: "Close conversation", exact: true }).click()
  const closeDialog = page.getByRole("dialog", { name: "Close conversation?", exact: true })
  await closeDialog.getByRole("textbox", { name: "Close reason" }).fill("Completed in the original clinic.")
  await closeDialog.getByRole("button", { name: "Close conversation", exact: true }).click()
  await expect(detail.getByText("Conversation closed", { exact: true })).toBeVisible()
  await detail.getByRole("button", { name: "More actions" }).click()
  await page.getByRole("menuitem", { name: "Reopen conversation", exact: true }).click()
  await expect(detail.getByText("Conversation open", { exact: true })).toBeVisible()
  await detail.getByRole("button", { name: "Reply to patient", exact: true }).click()
  await reply.fill("Discard before switching.")
  await switchTo(page, "Second Controlled Clinic")
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: /Discard/ })
    .click()
  await expect(page).toHaveURL(/\/clinics\/controlled-second-clinic\?section=messages/)
  await expect(page.getByRole("button", { name: /Second clinic Lukas Weber/ })).toBeVisible()
  await expect(page.getByText("Scoped internal note.")).toHaveCount(0)
  const first = await page.request.get("/api/dashboard/clinics/controlled-clinic/inquiries")
  const second = await page.request.get("/api/dashboard/clinics/controlled-second-clinic/inquiries")
  const firstQueue = await first.json()
  const secondQueue = await second.json()
  expect(firstQueue.inquiries[0].id).not.toBe(secondQueue.inquiries[0].id)
  expect((await page.request.get("/api/dashboard/clinics/foreign-clinic/inquiries")).status()).toBe(403)
  expect(
    (
      await page.request.get(
        "/api/dashboard/clinics/controlled-second-clinic/inquiries/detail?inquiryId=inquiry-lukas-weber",
      )
    ).status(),
  ).toBe(404)
  await page.getByRole("button", { name: /Second clinic Lukas Weber/ }).click()
  const secondDetail = page.getByRole("region", { name: "Inquiry from Second clinic Lukas Weber" })
  await expect(secondDetail).toBeVisible()
  for (const width of [320, 375, 640, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(secondDetail).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.screenshot({ path: `output/playwright/235-inquiry-${width}-light.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 375, height: 540 })
  await secondDetail.getByRole("textbox", { name: "Reply to patient" }).focus()
  await expect(secondDetail.getByRole("textbox", { name: "Reply to patient" })).toBeFocused()
  await page.screenshot({ path: "output/playwright/235-inquiry-short-height-keyboard.png", fullPage: true })
  await page.getByRole("button", { name: /Open account menu/ }).click()
  await page.getByRole("menuitemcheckbox", { name: "Dark mode" }).click()
  await page.keyboard.press("Escape")
  await page.screenshot({ path: "output/playwright/235-inquiry-dark.png", fullPage: true })
  expect(runtimeErrors).toEqual([])
})

test("rejects a late detail from the previous clinic", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "clinic_dashboard_controlled_clinics", value: "many", url: baseURL! }])
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page)
  const originalDocument = await page.evaluateHandle(() => document)
  let receive!: (route: Route) => void
  const intercepted = new Promise<Route>((resolve) => {
    receive = resolve
  })
  await page.route("**/api/dashboard/clinics/controlled-clinic/inquiries/detail?**", receive, { times: 1 })
  await page.getByRole("button", { name: /Lukas Weber/ }).click()
  const route = await intercepted
  const request = route.request()
  const finished = Promise.race([
    page.waitForEvent("requestfinished", (finished) => finished === request).then(() => "delivered"),
    page.waitForEvent("requestfailed", (failed) => failed === request).then(() => "failed"),
  ])
  const response = await route.fetch()
  expect(response.status()).toBe(200)
  await switchTo(page, "Second Controlled Clinic")
  await expect(page).toHaveURL(/\/clinics\/controlled-second-clinic\?section=messages$/)
  expect(await originalDocument.evaluate((original) => original === document)).toBe(true)
  await page.getByRole("button", { name: /Second clinic Lukas Weber/ }).click()
  const secondDetail = page.getByRole("region", { name: "Inquiry from Second clinic Lukas Weber" })
  const previousDetailName = "Inquiry from Lukas Weber"
  const previousDetail = page.getByRole("region", { name: previousDetailName, exact: true })
  await expect(secondDetail).toBeVisible()
  await expect(previousDetail).toHaveCount(0)

  const observation = await page.evaluateHandle(
    ({ detailName, requestUrl }) => {
      const selector = `section[aria-label="${detailName}"]`
      const containsPreviousDetail = (node: Node) =>
        node instanceof Element && (node.matches(selector) || node.querySelector(selector) !== null)
      let previousDetailAppeared = false
      const observer = new MutationObserver((records) => {
        previousDetailAppeared ||= records.some(
          (record) =>
            record.oldValue === detailName ||
            containsPreviousDetail(record.target) ||
            Array.from(record.addedNodes).some(containsPreviousDetail) ||
            Array.from(record.removedNodes).some(containsPreviousDetail),
        )
      })
      observer.observe(document.body, {
        attributeFilter: ["aria-label"],
        attributeOldValue: true,
        childList: true,
        subtree: true,
      })
      const readJson = Response.prototype.json
      const processed = new Promise<void>((resolve) => {
        Response.prototype.json = function () {
          const result = readJson.call(this)
          if (this.url === requestUrl) {
            Response.prototype.json = readJson
            void result.then(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
          }
          return result
        }
      })
      return {
        async finish() {
          await processed
          observer.disconnect()
          return previousDetailAppeared
        },
      }
    },
    { detailName: previousDetailName, requestUrl: request.url() },
  )
  const [, outcome] = await Promise.all([route.fulfill({ response }), finished])
  expect(outcome).toBe("delivered")
  expect(await observation.evaluate((observation) => observation.finish())).toBe(false)
  expect(await originalDocument.evaluate((original) => original === document)).toBe(true)
  await expect(secondDetail).toBeVisible()
  await expect(previousDetail).toHaveCount(0)
  await page.screenshot({
    path: "output/playwright/235-inquiry-late-detail.png",
    fullPage: true,
    animations: "disabled",
  })
})
