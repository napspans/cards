import { defineConfig } from "@playwright/test";

const port = process.env.CARDS_E2E_PORT || "8795";
const baseURL = "http://127.0.0.1:" + port;
const artifactURL = "http://127.0.0.1:" + (process.env.CARDS_ARTIFACT_E2E_PORT || "8796") + "/published/cards/";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  retries: 0,
  use: {
    browserName: "chromium",
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true
  },
  projects: [
    { name: "server", testIgnore: "**/artifact.spec.js", use: { baseURL } },
    { name: "artifact", testMatch: "**/artifact.spec.js", use: { baseURL: artifactURL } }
  ],
  webServer: [
    {
      command: process.env.CARDS_E2E_SERVER || "node e2e/theme-server.js",
      url: baseURL + "/api/health",
      reuseExistingServer: false
    },
    {
      command: "node e2e/artifact-server.js",
      url: artifactURL,
      reuseExistingServer: false
    }
  ]
});
