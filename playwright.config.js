import { defineConfig } from '@playwright/test';
import { join, sep } from 'node:path';

const python = join('.venv', 'Scripts', 'python.exe');
const url = 'http://127.0.0.1:18470';

export default defineConfig({
  testDir: './tests', testMatch: '*.spec.js', outputDir: 'test-results/playwright', workers: 1,
  use: { baseURL: url, browserName: 'chromium', viewport: { width: 1400, height: 900 } },
  webServer: {
    command: `".${sep}${python}" -m tests.browser_server`,
    url: `${url}/api/health`, reuseExistingServer: false,
  },
});
