import type { UserConfig } from 'tsdown';
import { defineConfig } from 'tsdown';

// Typed by hand: `isolatedDeclarations` wants every export's type readable
// without inference.
const config: UserConfig = defineConfig({
  clean: true,
  dts: true,
  entry: [
    'src/index.ts',
    'src/use-click-outside.ts',
    'src/use-close-request.ts',
    'src/use-controllable-state.ts',
    'src/use-copy-to-clipboard.ts',
    'src/use-debounced-callback.ts',
    'src/use-debounced-draft.ts',
    'src/use-debounced-value.ts',
    'src/use-hash.ts',
    'src/use-hover-prefetch.ts',
    'src/use-intersection-observer.ts',
    'src/use-interval.ts',
    'src/use-is-hydrated.ts',
    'src/use-local-storage.ts',
    'src/use-media-query.ts',
    'src/use-now.ts',
    'src/use-online-status.ts',
    'src/use-page-visibility.ts',
    'src/use-prefers-reduced-motion.ts',
    'src/use-previous.ts',
    'src/use-removal-focus.ts',
    'src/use-resize-observer.ts',
    'src/use-theme.ts',
    'src/use-throttled-callback.ts',
    'src/use-timeout.ts',
    'src/use-window-scroll.ts',
    'src/use-window-size.ts',
  ],
  format: 'esm',
});

export default config;
