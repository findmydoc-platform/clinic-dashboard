import path from "node:path"
import { fileURLToPath } from "node:url"
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin"
import { playwright } from "@vitest/browser-playwright"
import { defineConfig, defineProject } from "vitest/config"

const dirname = path.dirname(fileURLToPath(import.meta.url))

const unitDomTests = [
  "tests/unit/auth-reauthentication-api.test.ts",
  "tests/unit/clinic-access-recovery.test.tsx",
  "tests/unit/clinic-dashboard-page.test.tsx",
  "tests/unit/clinic-dashboard-reporting-api.test.ts",
  "tests/unit/clinic-dashboard-reporting-controller.test.tsx",
  "tests/unit/clinic-gallery-api.test.ts",
  "tests/unit/clinic-gallery-controller.test.tsx",
  "tests/unit/clinic-history-departure.test.ts",
  "tests/unit/clinic-profile-api.test.ts",
  "tests/unit/clinic-profile-response-adapters.test.ts",
  "tests/unit/clinic-profile-source-controller.test.tsx",
  "tests/unit/clinic-treatment-api.test.ts",
  "tests/unit/clinic-treatments-controller.test.tsx",
  "tests/unit/dashboard-controller.test.tsx",
  "tests/unit/dashboard-overview-controller.test.tsx",
  "tests/unit/doctor-portrait-rendering.test.tsx",
  "tests/unit/doctor-profile-api.test.ts",
  "tests/unit/doctor-profile-departure.test.tsx",
  "tests/unit/download-text-file.test.ts",
  "tests/unit/editor-access-recovery.test.tsx",
  "tests/unit/exact-clinic-opening.test.tsx",
  "tests/unit/inline-text-diff.test.tsx",
  "tests/unit/inquiry-queue-controller.test.tsx",
  "tests/unit/inquiry-status-api.test.ts",
  "tests/unit/notification-center-controller.test.tsx",
  "tests/unit/notification-controller.test.tsx",
  "tests/unit/open-inquiry-inventory.test.tsx",
  "tests/unit/review-source-api.test.ts",
  "tests/unit/review-workload.test.tsx",
  "tests/unit/reviews-controller.test.tsx",
  "tests/unit/support-api.test.ts",
  "tests/unit/support-request-controller.test.tsx",
  "tests/unit/workspace-session-persistence.test.tsx",
]
const unitExcludes = ["node_modules", ".next"]
const unitProject = defineProject({
  resolve: {
    alias: {
      "@": path.resolve(dirname, "src"),
      "server-only": path.resolve(dirname, "tests/setup/server-only.ts"),
    },
  },
  test: {
    name: "unit",
    environment: "node",
    include: ["tests/unit/**/*.test.ts", "tests/unit/**/*.test.tsx"],
    exclude: [...unitExcludes, ...unitDomTests],
    globals: true,
    setupFiles: ["tests/setup/vitest.ts"],
  },
})
const unitDomProject = defineProject({
  ...unitProject,
  test: {
    ...unitProject.test,
    name: "unit-dom",
    environment: "jsdom",
    include: unitDomTests,
    exclude: unitExcludes,
  },
})

export default defineConfig({
  optimizeDeps: {
    include: ["next/link", "react-dom"],
  },
  resolve: {
    alias: {
      "@": path.resolve(dirname, "src"),
    },
  },
  test: {
    projects: [
      unitProject,
      unitDomProject,
      defineProject({
        resolve: {
          alias: {
            "@": path.resolve(dirname, "src"),
            "server-only": path.resolve(dirname, "tests/setup/server-only.ts"),
          },
        },
        test: {
          environment: "node",
          exclude: ["node_modules", ".next"],
          globals: true,
          include: ["tests/integration/**/*.test.ts", "tests/integration/**/*.test.tsx"],
          name: "integration",
          setupFiles: ["tests/setup/vitest.ts"],
        },
      }),
      {
        extends: true,
        plugins: [
          storybookTest({
            configDir: path.join(dirname, ".storybook"),
          }),
        ],
        test: {
          browser: {
            enabled: true,
            headless: true,
            instances: [{ browser: "chromium" }],
            provider: playwright({}),
          },
          maxWorkers: 1,
          name: "storybook",
          setupFiles: [".storybook/vitest.setup.ts"],
        },
      },
    ],
  },
})
