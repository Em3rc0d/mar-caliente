import { defineConfig } from "@playwright/test";
const executablePath = process.env.CHROMIUM_PATH;
export default defineConfig({
  testDir: "e2e",
  use: { baseURL: "http://localhost:4173", viewport: { width: 390, height: 844 }, launchOptions: { executablePath, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } },
  webServer: { command: "npm run preview", port: 4173, reuseExistingServer: true },
});
