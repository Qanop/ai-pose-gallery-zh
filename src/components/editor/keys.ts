/** Keys belong to the field, button or window in front, not to the photo. */
export const isTyping = (target: EventTarget | null) => target instanceof Element && Boolean(target.closest('input:not([type=range]):not([type=color]), textarea, select, [contenteditable], [role=dialog], [role=menu]'))
export const COMMAND = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl '
