// Test runner only: remote/locked macOS desktops can stop compositor frames.
// Keep real pointer input, normal timeouts, visibility checks and all assertions.
// Linux CI runs the original browser harnesses without this bootstrap.
import { isMainThread } from 'node:worker_threads';

// Node propagates --import to image workers. Loading Playwright there exceeds
// their deliberate 48MiB limit and makes a valid synthetic upload fail.
if (process.platform === 'darwin' && isMainThread) {
  const { chromium } = await import('@playwright/test');
  const launch = chromium.launch.bind(chromium);
  chromium.launch = (options = {}) => launch({
    ...options,
    args: [
      ...(options.args ?? []),
      '--disable-gpu-vsync',
      '--disable-frame-rate-limit',
    ],
  });
}
