import type { Transition, Variants } from "motion/react";

/**
 * Shared motion tokens. Keep durations and easings here so every
 * animation on the site feels consistent.
 */
export const easing = {
  /** Smooth deceleration — default for entrances. */
  out: [0.22, 1, 0.36, 1],
  /** Symmetric ease for state changes. */
  inOut: [0.65, 0, 0.35, 1],
} as const;

export const duration = {
  fast: 0.2,
  base: 0.4,
  slow: 0.7,
} as const;

export const transition = {
  base: { duration: duration.base, ease: easing.out },
  slow: { duration: duration.slow, ease: easing.out },
  spring: { type: "spring", stiffness: 260, damping: 30 },
} satisfies Record<string, Transition>;

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: transition.base },
};

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 24 },
  visible: { opacity: 1, y: 0, transition: transition.slow },
};

/** Parent variant that staggers its children's entrances. */
export const stagger = (staggerChildren = 0.08, delayChildren = 0): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren, delayChildren } },
});
