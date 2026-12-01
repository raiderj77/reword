/**
 * When a swap dropdown closes it re-renders the working box, and the
 * re-render reflows the panel: everything below the box, the action
 * buttons included, moves while the pointer is down. The blur that
 * closes the dropdown fires on mousedown, so a synchronous close moves
 * the button out from under the in-flight click and the mouseup lands
 * outside it; the click event then never reaches the button and the
 * action silently does nothing. In the wide bottom layout the reflow
 * shift is a full button height, which is why "Another version" died
 * there while the narrow side panel, shifting only a few pixels, kept
 * working. The close therefore always runs on the next tick, after the
 * click that caused the blur has completed.
 */
export function deferDropdownClose(
	close: () => void,
	schedule: (run: () => void) => void,
): void {
	schedule(close);
}
