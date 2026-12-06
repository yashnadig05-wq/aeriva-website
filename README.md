# AERIVA Website

Built with Next.js (App Router), TypeScript, Tailwind CSS and Motion.

## Requirements

- Node.js 22 (see `.nvmrc`)
- pnpm 10 (pinned via `packageManager` in `package.json`)

## Scripts

| Command          | Description                          |
| ---------------- | ------------------------------------ |
| `pnpm dev`       | Start the dev server (localhost:3000) |
| `pnpm build`     | Production build                     |
| `pnpm start`     | Serve the production build           |
| `pnpm lint`      | Run ESLint                           |
| `pnpm typecheck` | Generate route types and run `tsc`   |

## Project structure

```
src/
  app/                 Routes, layouts, global styles (App Router)
  components/
    layout/            Header, footer, navigation, page shells
    sections/          Page sections (hero, features, etc.)
    ui/                Reusable primitives (button, card, etc.)
    motion/            Client-side animation wrappers (MotionProvider, Reveal)
  config/              Site-wide configuration (site.ts)
  hooks/               Custom React hooks
  lib/                 Utilities
    motion/            Shared animation tokens and variants
  types/               Shared TypeScript types
public/                Static assets
```

## Animation conventions

- Import from `motion/react`.
- Motion runs in the browser, so animated components live in files marked
  `"use client"`. Keep pages and sections as Server Components and wrap only
  the animated parts (e.g. `<Reveal>`).
- Use the shared tokens in `src/lib/motion/presets.ts` for durations, easings
  and variants rather than one-off values.
- `MotionProvider` (in the root layout) sets `reducedMotion="user"`, so
  animations respect the OS "reduce motion" setting.

## Environment variables

Copy `.env.example` to `.env.local` and adjust as needed.
