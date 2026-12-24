import type { Locator } from "@playwright/test"
import { expect, test, type Page } from "../fixtures/controlled-profile-scenario"

async function signIn(page: Page) {
  await page.goto("/login")
  await page.getByLabel("Email address").fill("clinic-staff@example.com")
  await page.getByLabel("Password").fill("clinic-dashboard-test")
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page).toHaveURL(/\/clinics\/controlled-clinic/)
  await expect(page.locator("[data-clinic-workspace]")).toHaveAttribute("aria-busy", "false")
  const mobileMenu = page.getByRole("button", { name: "Open navigation", exact: true })
  if (page.viewportSize()!.width < 768) {
    await expect(mobileMenu).toBeVisible()
    await mobileMenu.click()
    await expect(page.getByRole("dialog", { name: "Clinic navigation", exact: true })).toBeVisible()
  }
  const profile = page.getByRole("button", { name: "Clinic profile", exact: true })
  await expect(profile).toBeVisible()
  await profile.click()
}
async function switchClinic(page: Page) {
  const selector = page.getByRole("dialog", { name: "Edit doctor" }).getByLabel("Active clinic")
  await selector.selectOption("controlled-second-clinic")
}

async function fillRequiredDoctorFields(dialog: Locator, firstName: string, lastName: string) {
  await dialog.getByRole("textbox", { name: "First name" }).fill(firstName)
  await dialog.getByRole("textbox", { name: "Last name" }).fill(lastName)
  await dialog.getByRole("combobox", { name: "Gender" }).selectOption("female")
  const qualifications = dialog.getByRole("combobox", { name: "Qualifications" })
  await qualifications.fill("MD")
  await qualifications.press("Enter")
  await dialog.getByRole("combobox", { name: "Languages" }).fill("Eng")
  await dialog.getByRole("option", { name: "English" }).click()
}

test("staff assign an offer to an inactive doctor and see the saved team after reload", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "clinic_dashboard_controlled_clinics", value: "many", url: baseURL! }])
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page)
  await page.getByRole("button", { name: "Switch clinic location", exact: false }).click()
  await page.getByRole("menuitem", { name: "Second Controlled Clinic", exact: true }).click()
  await expect(page.getByRole("button", { name: "Edit Noah Bennett" })).toBeVisible()
  await page.getByRole("button", { name: "Add doctor" }).click()
  const dialog = page.getByRole("dialog", { name: "Add doctor" })
  const addOffer = dialog.getByRole("button", { name: "Add treatment offer" })
  await expect(addOffer).toBeVisible()
  const active = dialog.getByRole("switch", { name: "Published profile" })
  await expect(active).not.toBeChecked()
  await fillRequiredDoctorFields(dialog, "Mina", "Ellis")
  await active.click()
  await dialog.getByRole("button", { name: "Add doctor" }).press("Enter")
  await expect(active).toBeFocused()
  await expect(active).toHaveAttribute("aria-invalid", "true")
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await expect
      .poll(() => page.locator("html").evaluate((root) => root.classList.contains("dark")))
      .toBe(colorScheme === "dark")
    await active.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `output/playwright/doctor-assignments/activation-${colorScheme}.png` })
  }
  await active.click()
  await addOffer.press("Enter")
  const offer = dialog.getByRole("combobox", { name: "Treatment offer 1" })
  const level = dialog.getByRole("combobox", { name: "Treatment specialization 1" })
  await offer.selectOption("controlled-second-clinic-offering-1")
  await expect(level).toHaveValue("")
  await dialog.getByRole("button", { name: "Add doctor" }).press("Enter")
  await expect(level).toBeFocused()
  await level.selectOption("specialist")
  for (const width of [320, 375, 640, 768, 1024, 1280]) {
    const colorScheme = width === 320 || width === 640 || width === 1280 ? "dark" : "light"
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width, height: width === 640 ? 390 : 812 })
    await expect
      .poll(() => page.locator("html").evaluate((root) => root.classList.contains("dark")))
      .toBe(colorScheme === "dark")
    await level.scrollIntoViewIfNeeded()
    await expect(level).toBeInViewport()
    expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
    await page.screenshot({ path: `output/playwright/doctor-assignments/select-${width}-${colorScheme}.png` })
  }
  await dialog.getByRole("button", { name: "Add doctor" }).press("Enter")
  await expect(dialog).toBeHidden()
  await page.reload()
  await page.getByRole("button", { name: "Edit Mina Ellis" }).click()
  const saved = page.getByRole("dialog", { name: "Edit doctor" })
  await expect(saved.getByRole("switch", { name: "Published profile" })).not.toBeChecked()
  const treatments = saved.getByRole("list", { name: "Assigned treatments" })
  await expect(
    treatments.getByRole("listitem").filter({ hasText: "Available controlled treatment" }),
  ).toHaveCount(1)
  await treatments.scrollIntoViewIfNeeded()
  await page.screenshot({ path: "output/playwright/doctor-assignments/assigned-1280-dark.png" })
  await saved.getByRole("button", { name: "Cancel" }).click()
  await page.getByRole("button", { name: "Edit Available controlled treatment", exact: true }).click()
  const treatmentEditor = page.getByRole("dialog", { name: "Edit treatment" })
  await treatmentEditor.getByText("Assigned doctors", { exact: true }).click()
  const team = treatmentEditor.getByRole("list", { name: "Assigned doctors" })
  await expect(team.getByRole("listitem").filter({ hasText: "Mina Ellis" })).toHaveCount(1)
  await team.scrollIntoViewIfNeeded()
  await page.screenshot({ path: "output/playwright/doctor-assignments/team-1280-dark.png" })
  await page.setViewportSize({ width: 320, height: 812 })
  await page.emulateMedia({ colorScheme: "light" })
  await expect(page.locator("html")).not.toHaveClass(/dark/)
  await team.scrollIntoViewIfNeeded()
  await expect(team).toBeInViewport()
  expect(await team.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: "output/playwright/doctor-assignments/team-320-light.png" })
  expect(errors).toEqual([])
})

test("doctor assignment validation keeps the focused field and its error in view below a saved specialty", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "clinic_dashboard_controlled_clinics", value: "many", url: baseURL! }])
  await page.emulateMedia({ colorScheme: "light" })
  await page.setViewportSize({ width: 768, height: 1024 })
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await signIn(page)
  await page.getByRole("button", { name: "Add doctor" }).click()
  const createDialog = page.getByRole("dialog", { name: "Add doctor" })
  await fillRequiredDoctorFields(createDialog, "Clara", "Levin")
  await createDialog.getByRole("button", { name: "Add specialty" }).click()
  await createDialog.getByRole("combobox", { name: "Specialty 1" }).selectOption("specialty-cardiology")
  await createDialog.getByRole("combobox", { name: "Specialization level 1" }).selectOption("specialist")
  await createDialog.getByRole("button", { name: "Add doctor" }).press("Enter")
  await expect(createDialog).toBeHidden()
  await page.getByRole("button", { name: "Edit Clara Levin" }).click()
  const dialog = page.getByRole("dialog", { name: "Edit doctor" })
  const assignments = dialog.getByRole("group", { name: "Treatment offers" })
  await page.keyboard.press("Tab")
  await page.keyboard.press("Shift+Tab")
  await assignments.evaluate((element) => element.scrollIntoView({ block: "center" }))
  await assignments.getByRole("button", { name: "Add treatment offer" }).press("Enter")
  await assignments.getByRole("combobox", { name: "Treatment offer 1" }).selectOption("controlled-offering-1")
  const level = assignments.getByRole("combobox", { name: /^Treatment specialization 1/u })
  await dialog.getByRole("button", { name: "Save doctor" }).press("Enter")
  await expect(level).toBeFocused()
  await expect(level).toHaveAttribute("aria-invalid", "true")
  await expect(level).toBeInViewport({ ratio: 1 })
  await expect(assignments.getByRole("alert")).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: "output/playwright/doctor-assignments/validation-768-light.png" })
  expect(errors).toEqual([])
})

test("doctor edits and protected switching stay bound to the selected clinic", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "clinic_dashboard_controlled_clinics", value: "many", url: baseURL! }])
  const runtimeErrors: string[] = []
  page.on("pageerror", (error) => runtimeErrors.push(error.message))
  await page.setViewportSize({ width: 375, height: 812 })
  await signIn(page)
  await page.getByRole("button", { name: "Edit Amelia Carter" }).click()
  const dialog = page.getByRole("dialog", { name: "Edit doctor" })
  await dialog.getByRole("textbox", { name: "Biography" }).fill("Changed in the first clinic only.")
  const saved = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname ===
        "/api/dashboard/clinics/controlled-clinic/doctors/controlled-doctor-1" &&
      response.request().method() === "PATCH",
  )
  await dialog.getByRole("button", { name: "Save doctor", exact: true }).click()
  expect((await saved).status()).toBe(200)
  await expect(dialog).not.toBeVisible()
  await page.getByRole("button", { name: "Edit Amelia Carter" }).click()
  await dialog.getByRole("textbox", { name: "First name" }).fill("Private unfinished doctor")
  await switchClinic(page)
  await expect(dialog.getByText("Discard the unsaved changes?")).toBeVisible()
  await page.screenshot({ path: "output/playwright/group-access/234/doctor-switch-confirmation-375.png" })
  await dialog.getByRole("button", { name: "Keep editing" }).focus()
  await page.keyboard.press("Enter")
  await expect(dialog.getByRole("textbox", { name: "First name" })).toHaveValue("Private unfinished doctor")
  await expect(page).toHaveURL(/\/clinics\/controlled-clinic/)
  await page.route("**/api/dashboard/clinics/controlled-clinic/doctors/controlled-doctor-1", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ code: "DOCTOR_SERVICE_UNAVAILABLE" }),
    }),
  )
  await switchClinic(page)
  await dialog.getByRole("button", { name: "Save and continue" }).click()
  await expect(dialog.getByText(/could not be saved/)).toBeVisible()
  await expect(dialog.getByRole("textbox", { name: "First name" })).toHaveValue("Private unfinished doctor")
  await expect(page).toHaveURL(/\/clinics\/controlled-clinic/)
  await page.screenshot({ path: "output/playwright/group-access/234/doctor-save-failure-375.png" })
  await dialog.getByRole("button", { name: "Discard changes" }).focus()
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/clinics\/controlled-second-clinic\?section=profile$/)
  await expect(page.getByText("Noah Bennett", { exact: true })).toBeVisible()
  await expect(page.getByText("Amelia Carter", { exact: true })).toHaveCount(0)
  await expect(page.getByText("Private unfinished doctor", { exact: true })).toHaveCount(0)
  for (const width of [320, 375, 640, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    const overflow = await page.evaluate(() => {
      const elements = [...document.querySelectorAll("body *")]
        .map((element) => {
          const rect = element.getBoundingClientRect()
          return {
            tag: element.tagName.toLowerCase(),
            name: element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 40),
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            scrollWidth: element.scrollWidth,
          }
        })
        .filter((element) => element.left < -1 || element.right > innerWidth + 1)
        .slice(0, 8)
      return { pageWidth: document.documentElement.scrollWidth, elements }
    })
    expect(
      overflow.pageWidth,
      `document overflows at ${width}px: ${JSON.stringify(overflow.elements)}`,
    ).toBeLessThanOrEqual(width)
    await page.screenshot({ path: `output/playwright/group-access/234/doctor-directory-${width}.png` })
  }
  await page.getByRole("button", { name: "Edit Noah Bennett" }).click()
  await page.setViewportSize({ width: 375, height: 450 })
  await expect(page.getByRole("button", { name: "Save doctor", exact: true })).toBeVisible()
  await page.screenshot({ path: "output/playwright/group-access/234/doctor-editor-short-height.png" })
  await page.emulateMedia({ colorScheme: "dark" })
  await expect(page.locator("html")).toHaveClass(/dark/)
  await page.screenshot({ path: "output/playwright/group-access/234/doctor-editor-dark-375.png" })
  await dialog
    .getByRole("textbox", { name: "Biography" })
    .fill("Saved in the second clinic before switching.")
  await dialog.getByLabel("Active clinic").selectOption("controlled-clinic")
  const savedBeforeSwitch = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname ===
        "/api/dashboard/clinics/controlled-second-clinic/doctors/controlled-second-clinic-controlled-doctor-1" &&
      response.request().method() === "PATCH",
  )
  await dialog.getByRole("button", { name: "Save and continue" }).focus()
  await page.keyboard.press("Enter")
  expect((await savedBeforeSwitch).status()).toBe(200)
  await expect(page).toHaveURL(/\/clinics\/controlled-clinic\?section=profile$/)
  await expect(page.getByText("Noah Bennett", { exact: true })).toHaveCount(0)
  await page.screenshot({ path: "output/playwright/group-access/234/doctor-save-and-switch-complete.png" })
  expect(runtimeErrors).toEqual([])
})

test("doctor BFF rejects a foreign clinic and mismatched doctor under another eligible clinic", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "clinic_dashboard_controlled_clinics", value: "many", url: baseURL! }])
  await signIn(page)
  const result = await page.evaluate(async () => {
    const csrf = document.cookie
      .split("; ")
      .find((value) => value.startsWith("clinic_dashboard_csrf="))
      ?.split("=")[1]
    const outcomes = []
    for (const clinic of ["foreign-clinic", "controlled-second-clinic"]) {
      const response = await fetch(`/api/dashboard/clinics/${clinic}/doctors/controlled-doctor-1`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-csrf-token": decodeURIComponent(csrf ?? "") },
        body: JSON.stringify({ biography: "Rejected mismatch" }),
      })
      outcomes.push({ status: response.status, cache: response.headers.get("cache-control") })
    }
    return outcomes
  })
  expect(result).toEqual([
    { status: 403, cache: "private, no-store" },
    { status: 404, cache: "private, no-store" },
  ])
})

test("staff must assign a replacement before unlinking the last active pair", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "clinic_dashboard_controlled_clinics", value: "many", url: baseURL! }])
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.setViewportSize({ width: 320, height: 500 })
  await signIn(page)
  await page.getByRole("button", { name: "Switch clinic location", exact: false }).click()
  await page.getByRole("menuitem", { name: "Second Controlled Clinic", exact: true }).click()
  await page.getByRole("button", { name: "Edit Noah Bennett" }).click()
  const unlink = page.getByRole("button", { name: "Unlink Available controlled treatment", exact: true })
  await expect(unlink).toBeVisible()
  const result = page.waitForResponse((response) => response.url().endsWith("/doctor-treatments/change"))
  await unlink.press("Enter")
  const response = await result
  expect(response.status()).toBe(409)
  expect(response.headers()["cache-control"]).toContain("no-store")
  const block = page.getByRole("alertdialog", { name: "Replacement required" })
  await expect(block.getByText(/assign.*active doctor/i)).toBeVisible()
  await expect(block.getByRole("button", { name: "Back to editing" })).toBeFocused()
  await page.screenshot({ path: "output/playwright/pairs/last-pair.png" })
  await page.keyboard.press("Escape")
  await expect(unlink).toBeFocused()
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Edit Available controlled treatment", exact: true }).click()
  const offer = page.getByRole("dialog", { name: "Edit treatment" })
  const active = offer.getByRole("checkbox", { name: "Offer active" })
  await active.uncheck()
  await offer.getByRole("button", { name: "Save changes" }).press("Enter")
  await expect(block).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(active).toBeChecked()
  await expect(active).toBeFocused()
  expect(errors).toEqual([])
})

test("staff review and cancel before confirming an unlink, then see the updated doctor and team", async ({
  page,
}, testInfo) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.setViewportSize({ width: 320, height: 500 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await signIn(page)
  await page.getByRole("button", { name: "Add doctor" }).click()
  const create = page.getByRole("dialog", { name: "Add doctor" })
  const lastName = testInfo.retry ? "Wilder" : "Hart"
  await fillRequiredDoctorFields(create, "Pia", lastName)
  await create.getByRole("button", { name: "Add treatment offer" }).click()
  await create.getByRole("combobox", { name: "Treatment offer 1" }).selectOption("controlled-offering-1")
  await create.getByRole("combobox", { name: /^Treatment specialization 1/ }).selectOption("specialist")
  await create.getByRole("switch", { name: "Published profile" }).click()
  await create.getByRole("button", { name: "Add doctor" }).click()
  const name = `Pia ${lastName}`
  const edit = page.getByRole("button", { name: `Edit ${name}` })
  await edit.click()
  const unlink = page.getByRole("button", { name: "Unlink Controlled treatment", exact: true })
  const review = page.getByRole("alertdialog", { name: "Review deactivations" })
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    await expect
      .poll(() => page.locator("html").evaluate((html) => html.classList.contains("dark")))
      .toBe(colorScheme === "dark")
    await unlink.press("Enter")
    await expect(review.getByRole("listitem")).toContainText(name)
    await expect(review.getByRole("button", { name: "Cancel" })).toBeFocused()
    await expect(review.getByRole("button", { name: "Confirm changes" })).toBeInViewport({ ratio: 1 })
    expect(await review.evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth)).toBe(0)
    await page.screenshot({ path: `output/playwright/pairs/preview-320-${colorScheme}.png` })
    if (colorScheme === "light") {
      await page.keyboard.press("Escape")
      await expect(unlink).toBeFocused()
    }
  }
  await page.keyboard.press("Tab")
  await expect(review.getByRole("button", { name: "Confirm changes" })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(review).toBeHidden()
  await expect(edit.locator("..").getByText("Inactive", { exact: true })).toBeVisible()
  await expect(
    page
      .getByRole("button", { name: "Edit Amelia Carter" })
      .locator("..")
      .getByText("Active", { exact: true }),
  ).toBeVisible()
  await page.getByRole("button", { name: "Edit Controlled treatment", exact: true }).click()
  const offer = page.getByRole("dialog", { name: "Edit treatment" })
  await offer.getByText("Assigned doctors", { exact: true }).click()
  const team = offer.getByRole("list", { name: "Assigned doctors" })
  await expect(team).not.toContainText(name)
  await expect(team).toContainText("Amelia Carter")
  expect(errors).toEqual([])
})
