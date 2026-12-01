/**
 * When a swap dropdown closes it re-renders the working box, and the
 * re-render reflows the panel: everything below the box, the action
 * buttons included, moves. The blur that closes the dropdown fires on
 * mousedown, before the click on the button under the pointer has
 * completed, so closing on blur (or even a tick later, which still
 * lands between mousedown and mouseup) moves the button out from
 * under the in-flight click; the mouseup then lands outside it and
 * the click never reaches the button. In the wide bottom layout the
 * reflow shift is a full button height, which is why "Another
 * version" silently died there while the narrow side panel, shifting
 * only a few pixels, kept working. The close therefore waits for the
 * next mouseup and one tick beyond it, which is after the click that
 * caused the blur has been delivered to its target.
 */
export interface DropdownCloseDeps {
	/** Register a one-time listener for the next mouseup. */
	onNextMouseUp: (run: () => void) => void;
	/** Run a callback on the next tick. */
	onNextTick: (run: () => void) => void;
}

export function deferDropdownClose(
	close: () => void,
	deps: DropdownCloseDeps,
): void {
	deps.onNextMouseUp(() => {
		deps.onNextTick(close);
	});
}
