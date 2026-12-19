import type { Page } from '@playwright/test';

/** Exercise reviewed transcription without a microphone, external provider or billing. */
export async function mockDictation(page: Page) {
  await page.addInitScript(() => {
    class Recorder {
      state = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      static isTypeSupported() {
        return true;
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['test audio'], { type: this.mimeType }) });
        this.onstop?.();
      }
    }
    Object.defineProperty(window, 'MediaRecorder', { value: Recorder });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) },
    });
  });
  await page.route('**/api/transcription', (route) =>
    route.fulfill({
      json:
        route.request().method() === 'GET' ? { available: true } : { text: 'Dictated reflection.' },
    }),
  );
}
