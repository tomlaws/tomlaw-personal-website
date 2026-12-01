import { harbourTheme } from '../harbour-theme.mjs';

export function setHarbourBackdrop(night, root = document.documentElement, altitude) {
  const theme = harbourTheme(night,altitude);
  root.style.setProperty('--harbour-background', theme['--background']);
  root.style.colorScheme = theme.colorScheme;
  root.ownerDocument?.querySelector?.('meta[name="theme-color"]')?.setAttribute('content',theme['--background']);
}
