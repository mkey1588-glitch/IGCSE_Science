// Playwright config for tools/capture-legacy-saves.spec.js: serves the build in CAPTURE_DIST instead of this tree's.
import base from '../playwright.config.js';

const root = new URL('..', import.meta.url).pathname;
export default {
  ...base,
  testDir: '.',
  testMatch: /capture-legacy-saves\.spec\.js/,
  outputDir: `${root}test-results/capture`,
  webServer: { ...base.webServer, cwd: root, command: `npx vite preview --outDir ${process.env.CAPTURE_DIST} --port 4174 --strictPort --host 127.0.0.1` },
};
