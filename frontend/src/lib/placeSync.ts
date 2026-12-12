import type { Place } from "../types";

/**
 * Text a place input should show after its value prop changes.
 * When the input itself cleared the value (the user started editing a chosen
 * place), keep what they are typing; otherwise mirror the new value.
 */
export function syncedText(value: Place | null, selfCleared: boolean, currentText: string): string {
  if (value === null && selfCleared) return currentText;
  return value?.label ?? "";
}
