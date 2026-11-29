import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5173';
const projects = [];

for (const [viewport, device] of [['desktop', 'Desktop Chrome'], ['mobile', 'Pixel 7']]) {
  for (const colorScheme of ['light', 'dark']) {
    projects.push({
      name: `${viewport}-${colorScheme}`,
      use: {
        ...devices[device],
        viewport: viewport === 'desktop' ? { width: 1600, height: 900 } : { width: 320, height: 740 },
        browserName: 'chromium',
        colorScheme,
      },
    });
  }
}

export default defineConfig({
  testDir: './tests',
  workers: 2,
  projects,
  use: {
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'vite --host 127.0.0.1 --port 5173 --strictPort',
    url: baseURL,
  },
});
