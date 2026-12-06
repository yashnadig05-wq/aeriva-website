/**
 * Joins class names, skipping falsy values.
 * Usage: cn("base", isActive && "active")
 */
export function cn(
  ...classes: Array<string | false | null | undefined>
): string {
  return classes.filter(Boolean).join(" ");
}
