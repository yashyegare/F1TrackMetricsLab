import { useEffect } from 'react';

/**
 * Calls onContextLost once if the WebGL canvas inside `containerRef` loses
 * its context, so the parent ErrorBoundary can fall back. The R3F <canvas>
 * mounts asynchronously, so the listener is attached after a short delay.
 */
export function useWebGLContextLoss(containerRef, onContextLost, delayMs = 500) {
  useEffect(() => {
    const el = containerRef?.current;
    if (!el || !onContextLost) return;
    let removeListener = () => {};
    const timer = setTimeout(() => {
      const canvas = el.querySelector('canvas');
      if (!canvas) return;
      const handler = () => onContextLost();
      canvas.addEventListener('webglcontextlost', handler, { once: true });
      // Remove the listener if the component unmounts before context loss
      removeListener = () => canvas.removeEventListener('webglcontextlost', handler);
    }, delayMs);
    return () => { clearTimeout(timer); removeListener(); };
  }, [containerRef, onContextLost, delayMs]);
}
