import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/use-debounced-callback.ts',
    'src/use-debounced-value.ts',
    'src/use-hash.ts',
    'src/use-hover-prefetch.ts',
    'src/use-hydrated.ts',
    'src/use-intersection-observer.ts',
    'src/use-interval.ts',
    'src/use-local-storage.ts',
    'src/use-media-query.ts',
    'src/use-online-status.ts',
    'src/use-page-visibility.ts',
    'src/use-prefers-reduced-motion.ts',
    'src/use-previous.ts',
    'src/use-resize-observer.ts',
    'src/use-theme.ts',
    'src/use-throttled-callback.ts',
    'src/use-timeout.ts',
    'src/use-window-scroll.ts',
    'src/use-window-size.ts',
  ],
  format: 'esm',
  dts: true,
  clean: true,
});
