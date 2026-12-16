/**
 * Fullscreen lock utilities for POS & Waiter terminals.
 * Keeps the terminal in fullscreen mode automatically until explicit logout.
 */

export function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as any;
  return (
    doc.fullscreenElement ||
    doc.webkitFullscreenElement ||
    doc.webkitCurrentFullScreenElement ||
    doc.mozFullScreenElement ||
    null
  );
}

export function isStandaloneDisplayFullscreen(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.matchMedia?.('(display-mode: fullscreen)')?.matches);
  } catch {
    return false;
  }
}

export function isInFullscreen(): boolean {
  return Boolean(getFullscreenElement()) || isStandaloneDisplayFullscreen();
}

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as any;
  const root = document.documentElement as any;
  if (doc.fullscreenEnabled === false || doc.webkitFullscreenEnabled === false) {
    return false;
  }
  return Boolean(
    typeof root?.requestFullscreen === 'function' ||
      typeof root?.webkitRequestFullscreen === 'function' ||
      typeof root?.webkitRequestFullScreen === 'function' ||
      typeof root?.mozRequestFullScreen === 'function'
  );
}

export async function lockEscapeKey(): Promise<void> {
  try {
    const nav = navigator as any;
    if (nav?.keyboard && typeof nav.keyboard.lock === 'function') {
      await nav.keyboard.lock(['Escape']);
    }
  } catch {
    // Keyboard Lock API not supported or rejected (e.g., non-Chromium or not fullscreen)
  }
}

export function unlockEscapeKey(): void {
  try {
    const nav = navigator as any;
    if (nav?.keyboard && typeof nav.keyboard.unlock === 'function') {
      nav.keyboard.unlock();
    }
  } catch {
    // Ignore
  }
}

export async function enterPosFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  if (isInFullscreen()) {
    await lockEscapeKey();
    return true;
  }

  const root = document.documentElement as any;
  try {
    if (typeof root?.requestFullscreen === 'function') {
      await root.requestFullscreen({ navigationUI: 'hide' });
    } else if (typeof root?.webkitRequestFullscreen === 'function') {
      await Promise.resolve(root.webkitRequestFullscreen());
    } else if (typeof root?.webkitRequestFullScreen === 'function') {
      await Promise.resolve(root.webkitRequestFullScreen());
    } else if (typeof root?.mozRequestFullScreen === 'function') {
      await Promise.resolve(root.mozRequestFullScreen());
    } else {
      return false;
    }

    const active = isInFullscreen();
    if (active) {
      await lockEscapeKey();
    }
    return active;
  } catch {
    return false;
  }
}

export async function exitPosFullscreen(): Promise<void> {
  unlockEscapeKey();
  if (typeof document === 'undefined') return;
  const doc = document as any;
  if (!getFullscreenElement()) return;

  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      await Promise.resolve(doc.webkitExitFullscreen());
    } else if (typeof doc.webkitCancelFullScreen === 'function') {
      await Promise.resolve(doc.webkitCancelFullScreen());
    } else if (typeof doc.mozCancelFullScreen === 'function') {
      await Promise.resolve(doc.mozCancelFullScreen());
    }
  } catch {
    // Ignore exit errors
  }
}
