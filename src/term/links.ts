// Clickable links in terminal output (e.g. a dev server's http://localhost:5173/).

/** Ctrl+click opens; a plain click doesn't, so selecting text still works.
 * Only web addresses are opened, never files or scripts. */
export function shouldOpenLink(e: { ctrlKey: boolean }, uri: string): boolean {
  return e.ctrlKey && /^https?:\/\//i.test(uri);
}
