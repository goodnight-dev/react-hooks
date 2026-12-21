import type { ReactElement } from 'react';

import { renderToString } from 'react-dom/server';

/**
 * Server-renders `element` into a new container on the page, ready for
 * `hydrateRoot`: what the browser holds before a server-rendered app boots.
 */
export function renderServerMarkup(element: ReactElement): HTMLDivElement {
  const container = document.createElement('div');
  /* eslint-disable-next-line unicorn/no-unsafe-dom-html --
   * The markup is React's own server output, not text from outside, and
   * hydration needs it exactly as rendered. */
  container.innerHTML = renderToString(element);
  document.body.append(container);
  return container;
}
