import { defineConfig } from '@playwright/test';
import base from './playwright.config';
export default defineConfig({
  ...base,
  webServer: undefined,
  testMatch: 'gate.spec.ts',
  projects: [
    { name: 'chromium', use: base.use },
    {
      name: 'firefox',
      use: {
        ...base.use,
        browserName: 'firefox',
        launchOptions: { firefoxUserPrefs: { 'network.proxy.type': 0 } },
      },
    },
  ],
});
