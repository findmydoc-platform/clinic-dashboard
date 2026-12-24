import type { Locator } from "@playwright/test"
import { expect, test, type Page } from "../fixtures/controlled-profile-scenario"

async function signIn(page: Page) {
  await page.goto("/login")
  await page.getByLabel("Email address").fill("clinic-staff@example.com")
  await page.getByLabel("Password").fill("clinic-dashboard-test")
  await Promise.all([
    page.waitForURL(/\/clinics\/controlled-clinic\?section=dashboard$/),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
  ])
  const navigation = page.getByRole("button", { name: "Open navigation", exact: true })
  if (await navigation.isVisible()) await navigation.click()
  await page.getByRole("button", { name: "Clinic profile", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Treatments and prices", exact: true })).toBeVisible()
}
async function switchClinic(page: Page, name: string) {
  await page.getByRole("button", { name: /Switch clinic location/ }).click()
  await page.getByRole("menuitem", { name, exact: true }).click()
}
async function screenshot(page: Page, name: string) {
  await page.evaluate(async () => {
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    )
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: `output/playwright/232/${name}.png`, fullPage: false })
}
async function expectVisibleInputBorder(input: Locator) {
  const contrast = await input.evaluate((element) => {
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d")!
    const style = getComputedStyle(element)
    function luminance(color: string) {
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      const rgb = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map((value) => {
        const channel = value / 255
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
      })
      return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722
    }
    const border = luminance(style.borderTopColor)
    const background = luminance(style.backgroundColor)
    return (Math.max(border, background) + 0.05) / (Math.min(border, background) + 0.05)
  })
  expect(contrast).toBeGreaterThanOrEqual(3)
}
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "clinic_dashboard_controlled_clinics", value: "many", url: baseURL! }])
})

test("keeps the focused price and its validation message visible in a short offer dialog", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.setViewportSize({ width: 320, height: 500 })
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" })
  await signIn(page)
  await page.getByRole("button", { name: "Edit Controlled treatment", exact: true }).click()
  const editor = page.getByRole("dialog", { name: "Edit treatment", exact: true })
  const price = editor.getByRole("spinbutton", { name: "Price estimate (EUR)" })
  await editor.getByRole("button", { name: "Close", exact: true }).focus()
  for (let step = 0; step < 4; step++) {
    await page.keyboard.press("Tab")
    if (await price.evaluate((control) => control === control.ownerDocument.activeElement)) break
  }
  await expect(price).toBeFocused()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.insertText("2.555")
  await expect(price).toHaveValue("2.555")
  await expect(price).toHaveAttribute("aria-invalid", "true")
  await expect(price).toBeFocused()
  await expect(price).toBeInViewport({ ratio: 1 })
  await expect(editor.getByRole("alert")).toBeInViewport({ ratio: 1 })
  await screenshot(page, "offer-price-validation-320-light")
  expect(errors).toEqual([])
})

test("saves a clinic offer with a zero estimate, ordered details and independent catalogue text", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  const edit = page.getByRole("button", { name: "Edit Controlled treatment", exact: true })
  await edit.click()
  const editor = page.getByRole("dialog", { name: "Edit treatment", exact: true })
  const price = editor.getByRole("spinbutton", { name: "Price estimate (EUR)" })
  const save = editor.getByRole("button", { name: "Save changes" })
  const details = {
    "Offer summary": "Our two-visit assessment",
    Duration: "Two appointments over three days",
    "Care coordination": "An English-speaking coordinator",
    Aftercare: "Follow-up call after one week",
    Exclusions: "Travel and accommodation",
  }
  await price.clear()
  await expect(price).toHaveAttribute("aria-invalid", "true")
  await expect(save).toBeDisabled()
  await price.fill("0")
  const overview = editor.getByText("Overview and services", { exact: true })
  const process = editor.getByText("Process and care", { exact: true })
  await overview.click()
  await editor.getByRole("button", { name: "Add service" }).click()
  await editor.getByRole("textbox", { name: "Service 1" }).fill("Initial consultation")
  await editor.getByRole("button", { name: "Add service" }).click()
  await editor.getByRole("textbox", { name: "Service 2" }).fill("Draft entry")
  await editor.getByRole("button", { name: "Remove service 2" }).click()
  await expect(editor.getByRole("textbox", { name: "Service 1" })).toBeFocused()
  await editor.getByRole("button", { name: "Add service" }).click()
  await editor.getByRole("textbox", { name: "Service 2" }).fill("Written plan")
  await process.click()
  await editor.getByRole("button", { name: "Add step" }).click()
  await editor.getByRole("textbox", { name: "Step 1" }).fill("Send your reports")
  await editor.getByRole("button", { name: "Add step" }).click()
  await editor.getByRole("textbox", { name: "Step 2" }).fill("Meet the specialist")
  for (const [name, value] of Object.entries(details)) {
    await editor.getByRole("textbox", { name, exact: true }).fill(value)
  }
  await overview.click()
  await editor.getByRole("textbox", { name: "Step 1" }).scrollIntoViewIfNeeded()
  await screenshot(page, "offer-details-mobile-light")
  await save.click()
  await expect(editor).toBeHidden()
  await page.reload()
  await page.getByRole("button", { name: "Open navigation", exact: true }).click()
  await page.getByRole("button", { name: "Clinic profile", exact: true }).click()
  await edit.click()
  await expect(price).toHaveValue("0")
  await expect(editor.getByRole("checkbox", { name: "Offer active" })).toBeChecked()
  await editor.getByText("Catalogue description", { exact: true }).click()
  await expect(
    editor.getByText("A central treatment description used for controlled integration tests."),
  ).toBeVisible()
  await editor.getByText("Catalogue description", { exact: true }).click()
  await overview.click()
  await process.click()
  await expect(editor.getByRole("textbox", { name: "Service 1" })).toHaveValue("Initial consultation")
  await expect(editor.getByRole("textbox", { name: "Service 2" })).toHaveValue("Written plan")
  await expect(editor.getByRole("textbox", { name: "Step 1" })).toHaveValue("Send your reports")
  await expect(editor.getByRole("textbox", { name: "Step 2" })).toHaveValue("Meet the specialist")
  for (const [name, value] of Object.entries(details)) {
    await expect(editor.getByRole("textbox", { name, exact: true })).toHaveValue(value)
  }
  const summary = editor.getByRole("textbox", { name: "Offer summary" })
  await page.setViewportSize({ width: 1280, height: 900 })
  await process.click()
  await screenshot(page, "offer-details-desktop-light")
  await summary.clear()
  await save.click()
  await expect(editor).toBeHidden()
  await edit.click()
  await overview.click()
  await process.click()
  await expect(summary).toHaveValue("")
  await expect(editor.getByRole("textbox", { name: "Aftercare" })).toHaveValue(details.Aftercare)
  expect(errors).toEqual([])
})

test("jumps to the invalid list entry in a closed group on desktop and a short mobile screen", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page)
  await page.getByRole("button", { name: "Edit Controlled treatment", exact: true }).click()
  const editor = page.getByRole("dialog", { name: "Edit treatment", exact: true })
  const overview = editor.getByText("Overview and services", { exact: true })
  const add = editor.getByRole("button", { name: "Add service" })
  const save = editor.getByRole("button", { name: "Save changes" })
  await overview.click()
  const existingServices = await editor.getByRole("textbox", { name: /^Service \d+$/ }).count()
  await add.click()
  await add.click()
  const empty = editor.getByRole("textbox", { name: `Service ${existingServices + 1}` })
  const invalid = editor.getByRole("textbox", { name: `Service ${existingServices + 2}` })
  const validation = editor.getByRole("alert").filter({ hasText: "Shorten this entry" })
  const jump = editor.getByRole("button", { name: "Go to first error (1 field)" })
  const longText =
    "Protect the gums during the whitening treatment and review the aftercare instructions. ".repeat(3)
  await invalid.fill(longText)
  await expect(invalid).toHaveValue(longText)
  await expect(empty).toHaveValue("")
  await expect(empty).not.toHaveAttribute("aria-invalid", "true")
  await expectVisibleInputBorder(empty)
  await expect(save).toBeDisabled()

  await overview.click()
  await expect(invalid).toBeHidden()
  await jump.press("Enter")
  await expect(invalid).toBeFocused()
  await expect(invalid).toBeInViewport({ ratio: 1 })
  await expect(validation).toBeInViewport({ ratio: 1 })
  await screenshot(page, "offer-entry-error-desktop-light")

  await page.setViewportSize({ width: 320, height: 500 })
  await overview.click()
  await jump.click()
  await expect(invalid).toBeFocused()
  await expect(invalid).toBeInViewport({ ratio: 1 })
  await expect(validation).toBeInViewport({ ratio: 1 })
  await expect(save).toBeInViewport({ ratio: 1 })
  await screenshot(page, "offer-entry-error-320-light")

  await page.setViewportSize({ width: 320, height: 256 })
  await overview.click()
  await jump.click()
  await expect(invalid).toBeFocused()
  await expect(invalid).toBeInViewport({ ratio: 1 })
  await expect(validation).toBeInViewport({ ratio: 1 })
  await expect(save).toBeInViewport({ ratio: 1 })
  await screenshot(page, "offer-entry-error-320-compact-light")

  await invalid.fill("Protect the gums during whitening")
  await expect(save).toBeEnabled()
  await expect(jump).toBeHidden()
  expect(errors).toEqual([])
})

test("edits and assigns treatments in the original selected clinic through a guarded native modal switch", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  await page.setViewportSize({ width: 390, height: 844 })
  await signIn(page)
  await screenshot(page, "232-treatments-mobile-light")
  await page.getByRole("button", { name: "Edit Controlled treatment", exact: true }).click()
  const editor = page.getByRole("dialog", { name: "Edit treatment", exact: true })
  const price = editor.getByRole("spinbutton", { name: "Price estimate (EUR)", exact: true })
  await page.setViewportSize({ width: 320, height: 568 })
  await expect(editor.getByRole("button", { name: "Save changes", exact: true })).toBeVisible()
  await screenshot(page, "232-treatment-320-short-light")
  await page.setViewportSize({ width: 390, height: 844 })
  const savedPrice = Number(await price.inputValue()) === 310 ? 312 : 310
  await price.fill(String(savedPrice))
  await price.press("Tab")
  await screenshot(page, "232-treatment-keyboard-light")
  await editor.getByRole("combobox", { name: "Active clinic while editing treatments" }).focus()
  await editor
    .getByRole("combobox", { name: "Active clinic while editing treatments" })
    .selectOption("controlled-second-clinic")
  const leave = page.getByRole("alertdialog", { name: "Leave treatment editing?", exact: true })
  await expect(leave).toBeVisible()
  await screenshot(page, "232-treatment-departure-light")
  await leave.getByRole("button", { name: "Keep editing", exact: true }).click()
  await expect(price).toHaveValue(String(savedPrice))
  await expect(editor.getByRole("combobox", { name: "Active clinic while editing treatments" })).toBeFocused()
  await expect(page).toHaveURL(/\/clinics\/controlled-clinic/)
  await editor.getByRole("checkbox", { name: "Offer active", exact: true }).uncheck()
  await expect(editor.getByRole("checkbox", { name: "Inactive after saving", exact: true })).toBeVisible()
  await expect(editor.getByRole("button", { name: "Save changes" })).toBeDisabled()
  await expect(editor.getByRole("alert")).toContainText("save your edits")
  await editor.getByRole("checkbox", { name: "Inactive after saving", exact: true }).check()
  await editor
    .getByRole("combobox", { name: "Active clinic while editing treatments" })
    .selectOption("controlled-second-clinic")
  await page
    .getByRole("alertdialog", { name: "Leave treatment editing?" })
    .getByRole("button", { name: "Save and continue", exact: true })
    .click()
  await expect(page).toHaveURL(/\/clinics\/controlled-second-clinic\?section=profile$/)
  const storedOriginal = await (
    await page.request.get("/api/dashboard/clinics/controlled-clinic/clinic-treatments")
  ).json()
  expect(storedOriginal.offerings[0]).toMatchObject({ price: savedPrice, active: true })
  await expect(
    page.getByRole("button", { name: "Edit Available controlled treatment", exact: true }),
  ).toBeVisible()
  await expect(page.getByText("€475.00", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "New treatment", exact: true }).click()
  const create = page.getByRole("dialog", { name: "Add treatment", exact: true })
  await create
    .getByRole("combobox", { name: "Treatment", exact: true })
    .selectOption("controlled-treatment-1")
  await create.getByRole("spinbutton", { name: "Price estimate (EUR)", exact: true }).fill("600")
  await create.getByRole("button", { name: "Add treatment", exact: true }).click()
  await expect(create).toBeHidden()
  await switchClinic(page, "Controlled Clinic")
  await expect(page.getByText(`€${savedPrice}.00`, { exact: true })).toBeVisible()
  await expect(
    page
      .getByRole("button", { name: "Edit Controlled treatment", exact: true })
      .locator("..")
      .getByText("Active", { exact: true }),
  ).toBeVisible()
  await page.getByRole("button", { name: /Open account menu/ }).click()
  await page.getByRole("menuitemcheckbox", { name: "Dark mode" }).click()
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Edit Controlled treatment", exact: true }).click()
  await editor.getByText("Overview and services", { exact: true }).click()
  await editor.getByRole("button", { name: "Add service" }).click()
  const newService = editor.getByRole("textbox", { name: "Service 1", exact: true })
  await expect(newService).toHaveValue("")
  await expectVisibleInputBorder(newService)
  await screenshot(page, "232-treatment-editor-dark")
  await page
    .getByRole("dialog", { name: "Edit treatment" })
    .getByRole("spinbutton", { name: "Price estimate (EUR)" })
    .fill(String(savedPrice + 1))
  await page.keyboard.press("Escape")
  await expect(page.getByRole("alertdialog", { name: "Leave treatment editing?" })).toBeVisible()
  await screenshot(page, "232-treatment-departure-dark")
  await page.getByRole("button", { name: "Discard and continue", exact: true }).click()
  await expect(page.getByRole("dialog", { name: "Edit treatment" })).toBeHidden()
  const a = await (
    await page.request.get("/api/dashboard/clinics/controlled-clinic/clinic-treatments")
  ).json()
  const b = await (
    await page.request.get("/api/dashboard/clinics/controlled-second-clinic/clinic-treatments")
  ).json()
  expect(a.offerings[0]).toMatchObject({ price: savedPrice, active: true })
  expect(b.offerings).toHaveLength(2)
  expect(b.offerings.find((item: { price: number }) => item.price === 600)).toMatchObject({ active: false })
  expect((await page.request.get("/api/dashboard/clinics/foreign-clinic/clinic-treatments")).status()).toBe(
    403,
  )
  expect((await page.request.get("/api/dashboard/clinic-treatments")).status()).toBe(404)
  expect(errors).toEqual([])
})

test("retains failed treatment saves and captures the actual draft before source access-loss recovery", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await signIn(page)
  await page.getByRole("button", { name: "Edit Controlled treatment", exact: true }).click()
  const editor = page.getByRole("dialog", { name: "Edit treatment", exact: true })
  const price = editor.getByRole("spinbutton", { name: "Price estimate (EUR)", exact: true })
  await price.fill("329")
  const endpoint = "**/api/dashboard/clinics/controlled-clinic/clinic-treatments?offeringId=*"
  await page.route(endpoint, (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ code: "CLINIC_TREATMENT_SERVICE_UNAVAILABLE" }),
    }),
  )
  await editor
    .getByRole("combobox", { name: "Active clinic while editing treatments" })
    .selectOption("controlled-second-clinic")
  const leave = page.getByRole("alertdialog", { name: "Leave treatment editing?" })
  await leave.getByRole("button", { name: "Save and continue", exact: true }).click()
  await expect(leave.getByRole("alert")).toContainText("could not be saved")
  await expect(page).toHaveURL(/\/clinics\/controlled-clinic/)
  await leave.getByRole("button", { name: "Keep editing", exact: true }).click()
  await expect(price).toHaveValue("329")
  await page.unroute(endpoint)
  await page.route(endpoint, (route) =>
    route.fulfill({
      status: 403,
      contentType: "application/json",
      body: JSON.stringify({ code: "CLINIC_TREATMENT_ACCESS_DENIED" }),
    }),
  )
  await editor.getByRole("button", { name: "Save changes", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Clinic access has changed" })).toBeVisible()
  await expect(
    page.getByText("Your unfinished work is protected privately until you explicitly discard it."),
  ).toBeVisible()
  await expect(editor).toHaveCount(0)
  await screenshot(page, "232-treatment-access-loss-light")
  await page.getByRole("button", { name: "Open Second Controlled Clinic", exact: true }).click()
  const discard = page.getByRole("alertdialog", { name: "Discard unfinished clinic work?" })
  await discard.getByRole("button", { name: "Stay restricted", exact: true }).click()
  await expect(
    page.getByText("Your unfinished work is protected privately until you explicitly discard it."),
  ).toBeVisible()
  await page.getByRole("button", { name: "Open Second Controlled Clinic", exact: true }).click()
  await page
    .getByRole("alertdialog", { name: "Discard unfinished clinic work?" })
    .getByRole("button", { name: "Discard and open clinic", exact: true })
    .click()
  await expect(page).toHaveURL(/\/clinics\/controlled-second-clinic/)
  await expect(page.getByText("€475.00", { exact: true })).toBeVisible()
  await expect(page.getByRole("dialog", { name: "Edit treatment" })).toHaveCount(0)
})
