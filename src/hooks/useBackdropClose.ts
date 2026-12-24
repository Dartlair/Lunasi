import { useRef, type MouseEvent } from 'react';

/**
 * Returns backdrop pointer handlers that only call `onClose` when the press
 * BOTH starts and finishes directly on the backdrop element.
 *
 * This prevents closing a modal (jumping back to the previous screen) when a
 * user selects text or drags the mouse from inside a dialog and releases
 * outside its boundary.
 */
export function useBackdropClose(onClose: () => void) {
  const mouseDownOnBackdropRef = useRef(false);

  const onMouseDown = (e: MouseEvent<HTMLElement>) => {
    mouseDownOnBackdropRef.current = e.target === e.currentTarget;
  };

  const onClick = (e: MouseEvent<HTMLElement>) => {
    const shouldClose = mouseDownOnBackdropRef.current && e.target === e.currentTarget;
    mouseDownOnBackdropRef.current = false;
    if (shouldClose) {
      onClose();
    }
  };

  return { onMouseDown, onClick };
}
