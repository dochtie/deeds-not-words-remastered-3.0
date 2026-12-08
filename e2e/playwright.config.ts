import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Ensure pre-installed VM Playwright cache is always used (zero browser downloads)
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && fs.existsSync('/opt/ms-playwright')) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = '/opt/ms-playwright';
}

const projectRoot = fs.existsSync(path.join(process.cwd(), 'package.json'))
  ? process.cwd()
  : path.resolve(process.cwd(), '..');

const externalBaseUrl = process.env.BASE_URL?.trim();
const defaultPreviewUrl = 'http://127.0.0.1:4173';
const baseURL = externalBaseUrl || defaultPreviewUrl;

const SWIFTSHADER_WEBGL2_ARGS = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
];

export default defineConfig({
  testDir: './specs',
  outputDir: '../test-results/playwright-artifacts',
  fullyParallel: false,
  workers: 1, // Strict single-worker prevents 2-vCPU SwiftShader WebGL2 thrashing
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [
    ['list'],
    ['html', { outputFolder: '../test-results/playwright-report', open: 'never' }],
  ],
  use: {
    baseURL,
    headless: true,
    viewport: { width: 1280, height: 720 }, // Tight Chromebook 16:9 viewport
    deviceScaleFactor: 1,
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'off', // Avoids ffmpeg CPU contention against SwiftShader
  },
  projects: [
    {
      name: 'chromium-swiftshader',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 720 },
        deviceScaleFactor: 1,
        launchOptions: {
          args: SWIFTSHADER_WEBGL2_ARGS,
        },
      },
    },
  ],
  webServer: externalBaseUrl
    ? undefined
    : {
        command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --bypass-lock',
        cwd: projectRoot,
        url: defaultPreviewUrl,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
        stdout: 'pipe',
        stderr: 'pipe',
      },
});
