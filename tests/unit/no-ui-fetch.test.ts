import { ESLint } from "eslint"
import { describe, expect, it } from "vitest"

const rule = "findmydoc/no-ui-fetch"
const eslint = new ESLint({ ruleFilter: ({ ruleId }) => ruleId === rule })

async function lint(code: string, filePath = "src/features/clinic-dashboard/workspace/Workspace.tsx") {
  const [result] = await eslint.lintText(code, { filePath })
  return result.messages
}

describe(rule, () => {
  it.each([
    "fetch(url)",
    "window.fetch(url)",
    'globalThis?.["fetch"]?.(url)',
    'const key = "fetch"; self[key](url)',
    "const request = fetch; const send = request; send(url)",
    "type send = unknown; const send = fetch; send(url)",
    'import type { window } from "types"; window.fetch(url)',
    "const browser = globalThis; const { fetch: send } = browser; send(url)",
    'const { "fetch": send } = window; send(url)',
    'const key = "fetch"; let send; ({ [key]: send } = window); send(url)',
    "let send; send = globalThis.fetch; send(url)",
    "const { window: { fetch: send } } = globalThis; send(url)",
    "const { fetch: send = adapter } = globalThis; send(url)",
    "let send; ({ fetch: send = adapter } = globalThis); send(url)",
    "const { window: { fetch: send } = adapter } = globalThis; send(url)",
    "(fetch as typeof fetch)(url)",
    "const send = window.fetch.bind(window); send(url)",
    "fetch.call(window, url)",
  ])("rejects a UI network call in %s", async (code) => {
    expect(await lint(code)).toMatchObject([{ ruleId: rule, severity: 2 }])
  })

  it.each([
    "function load(fetch: Loader) { return fetch(url) }",
    "function load(fetch: Loader) { { type fetch = string; fetch(url) } }",
    "function load(window: Adapter) { { interface window {} window.fetch(url) } }",
    "function load(window: Adapter) { return window.fetch(url) }",
    'import { fetch } from "library"; fetch(url)',
    "client.fetch(url)",
    "const { fetch: send } = adapter; send(url)",
    "const { fetch: send = fallback } = adapter; send(url)",
    "const { adapter: { fetch: send } } = globalThis; send(url)",
    "const request = fetch; function load(request: Loader) { return request(url) }",
    "sendWithAdapter(url, fetch); const send = globalThis.fetch; sendWithAdapter(url, send)",
    "const load = (send: typeof fetch = fetch) => send(url)",
    "let send = fetch; send = adapter; send(url)",
    "const send = fetch.bind(window); sendWithAdapter(url, send)",
  ])("allows unrelated calls or dependency injection in %s", async (code) => {
    expect(await lint(code)).toEqual([])
  })

  it.each([
    "src/components/ui/dialog.tsx",
    "src/features/clinic-dashboard/messages/hooks/useMessage.ts",
    "src/features/clinic-dashboard/workspace/useRecovery.ts",
    "src/lib/use-editor-protection.ts",
    "src/lib/usePresentation.tsx",
    "src/lib/use-widget.jsx",
    "src/providers/ThemeProvider.tsx",
    "src/app/clinics/Client.tsx",
  ])("enforces the rule in %s", async (filePath) => {
    expect(await lint('"use client"; fetch(url)', filePath)).toMatchObject([{ ruleId: rule }])
  })

  it.each([
    "src/features/clinic-dashboard/clinic-profile/browser/clinic-profile-api.ts",
    "src/features/clinic-dashboard/dashboard/browser/Transport.tsx",
    "src/features/clinic-dashboard/reviews/server/Load.tsx",
    "src/features/clinic-dashboard/reviews/Load.server.tsx",
    "src/lib/user-preferences.ts",
    "src/features/clinic-dashboard/messages/components/Display.stories.tsx",
    "src/features/clinic-dashboard/messages/hooks/useMessage.test.ts",
    "src/components/ui/generated/Button.tsx",
    "src/app/clinics/page.tsx",
    "src/app/api/dashboard/route.ts",
  ])("allows calls outside the UI scope in %s", async (filePath) => {
    expect(await lint("fetch(url)", filePath)).toEqual([])
  })
})
