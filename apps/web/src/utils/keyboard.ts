export function isCompositionKey(event: KeyboardEvent): boolean {
  // Some browsers send the IME's final keydown after compositionend,
  // when isComposing is already false but the key code is still 229.
  return event.isComposing || event.keyCode === 229;
}
