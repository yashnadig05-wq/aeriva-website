"use client";

import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";

import { transition } from "@/lib/motion/presets";

/**
 * App-wide Motion settings.
 * - reducedMotion="user": honours the OS "reduce motion" preference.
 * - Default transition comes from the shared presets.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={transition.base}>
      {children}
    </MotionConfig>
  );
}
