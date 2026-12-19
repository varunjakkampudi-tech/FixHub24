import { useRef } from "react";

/**
 * Focus return for state-opened Radix dialogs. These dialogs have no
 * Dialog.Trigger (a separate button flips `open` state), so Radix has no
 * trigger to return focus to on close and keyboard focus falls back to
 * <body>. Capture the opener on open-auto-focus (active element is still
 * the opener at that point) and refocus it on close-auto-focus.
 */
export function useDialogFocusReturn() {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: () => {
      opener.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    },
    onCloseAutoFocus: (event: Event) => {
      if (opener.current) {
        event.preventDefault();
        opener.current.focus();
      }
    },
  };
}
