"use client";

import { motion, type Variants } from "motion/react";
import type { ReactNode } from "react";

import { fadeUp } from "@/lib/motion/presets";

type RevealProps = {
  children: ReactNode;
  className?: string;
  variants?: Variants;
  delay?: number;
  /** Animate only the first time the element enters the viewport. */
  once?: boolean;
};

/**
 * Scroll-triggered entrance animation. Server Components can render
 * this directly and pass server-rendered children through it.
 */
export function Reveal({
  children,
  className,
  variants = fadeUp,
  delay = 0,
  once = true,
}: RevealProps) {
  return (
    <motion.div
      className={className}
      variants={variants}
      initial="hidden"
      whileInView="visible"
      viewport={{ once, amount: 0.2 }}
      transition={delay ? { delay } : undefined}
    >
      {children}
    </motion.div>
  );
}
