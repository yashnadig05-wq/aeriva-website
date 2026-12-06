import { Reveal } from "@/components/motion";
import { siteConfig } from "@/config/site";

/**
 * Temporary placeholder. Confirms the toolchain (Next.js, Tailwind,
 * Motion) works end to end. Replace when website design begins.
 */
export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <Reveal className="text-center">
        <h1 className="text-4xl font-semibold tracking-tight">
          {siteConfig.name}
        </h1>
        <p className="mt-3 text-sm text-foreground/60">
          Development environment ready.
        </p>
      </Reveal>
    </main>
  );
}
