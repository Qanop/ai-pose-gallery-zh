/** Focuses the dialog itself instead of its first field, which would open the keyboard of a phone over the pictures. */
export const focusDialog = (event: Event) => {
  event.preventDefault()
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus()
}
