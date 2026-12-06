import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';

interface UseLongPressOptions<T> {
  onLongPress: (item: T) => void;
  delay?: number;
  moveThresholdPx?: number;
}

/**
 * Unified touch/stylus/mouse press-and-hold hook.
 * - Starts a timer on pointerdown; cancels if the pointer moves beyond moveThresholdPx (scroll)
 *   or releases before `delay` ms.
 * - When `delay` ms elapses, invokes `onLongPress(item)` and suppresses the trailing click event
 *   so the tile's normal tap action (adding to ticket) does not fire.
 */
export function useLongPress<T>({
  onLongPress,
  delay = 450,
  moveThresholdPx = 10,
}: UseLongPressOptions<T>) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickUntilRef = useRef<number>(0);
  const onLongPressRef = useRef(onLongPress);
  onLongPressRef.current = onLongPress;

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPosRef.current = null;
  }, []);

  useEffect(() => clear, [clear]);

  const consumeLongPress = useCallback((): boolean => {
    if (Date.now() < suppressClickUntilRef.current) {
      suppressClickUntilRef.current = 0;
      return true;
    }
    return false;
  }, []);

  const bind = useCallback(
    (item: T | null | undefined) => {
      if (!item) return {};

      return {
        onPointerDown: (e: React.PointerEvent) => {
          // Ignore non-primary mouse buttons (e.g. right-click)
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          clear();
          startPosRef.current = { x: e.clientX, y: e.clientY };
          timerRef.current = setTimeout(() => {
            timerRef.current = null;
            startPosRef.current = null;
            suppressClickUntilRef.current = Date.now() + 800;
            try {
              if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                navigator.vibrate(15);
              }
            } catch {
              // ignore vibration errors
            }
            onLongPressRef.current(item);
          }, delay);
        },
        onPointerMove: (e: React.PointerEvent) => {
          if (!startPosRef.current || timerRef.current === null) return;
          const dx = Math.abs(e.clientX - startPosRef.current.x);
          const dy = Math.abs(e.clientY - startPosRef.current.y);
          if (dx > moveThresholdPx || dy > moveThresholdPx) {
            clear();
          }
        },
        onPointerUp: clear,
        onPointerCancel: clear,
        onPointerLeave: clear,
        onContextMenu: (e: React.MouseEvent) => {
          e.preventDefault();
        },
      };
    },
    [clear, delay, moveThresholdPx]
  );

  return { bind, consumeLongPress, clear };
}
