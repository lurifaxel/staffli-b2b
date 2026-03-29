import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3001";
const mockEnv =
  "BYPASS_AUTH=true MOCK_MODE=true NEXT_PUBLIC_MOCK_MODE=true";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  webServer: {
    command: `${mockEnv} npm run build && ${mockEnv} npm run start -- --hostname 127.0.0.1 --port 3001`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
      },
    },
  ],
});
