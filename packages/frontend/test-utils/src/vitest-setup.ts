// Vitest's setup file for component tests (`setupFiles` in vitest.config.ts): jest-dom's matchers,
// such as `toBeInTheDocument`, and an empty document after every test.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
