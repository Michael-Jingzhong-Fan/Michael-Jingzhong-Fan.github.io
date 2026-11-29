import { defineConfig } from '@playwright/test';
import base from './playwright.config';
export default defineConfig({
  ...base,
  outputDir: 'firefox-test-results',
  grepInvert: /3D|WCAG/,
  use: {
    ...base.use,
    browserName: 'firefox',
    launchOptions: { firefoxUserPrefs: { 'network.proxy.type': 0 } },
  },
});
