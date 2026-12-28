import { ArrowRight, Github } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function SampleBadgeSvg() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="184"
      height="26"
      role="img"
      aria-label="CodeDefend: Verified 92%"
      className="mx-auto"
    >
      <title>CodeDefend: Verified 92%</title>
      <clipPath id="sample-badge-clip">
        <rect width="184" height="26" rx="6" fill="#fff" />
      </clipPath>
      <g clipPath="url(#sample-badge-clip)">
        <rect width="92" height="26" fill="#1D1D22" />
        <rect x="92" width="92" height="26" fill="#10B981" />
      </g>
      <g textAnchor="middle" fontFamily="Verdana,Geneva,DejaVu Sans,sans-serif" fontSize="12">
        <text x="46" y="17" fill="#F4F4F5">
          CodeDefend
        </text>
        <text x="138" y="17" fill="#04150E" fontWeight="700">
          Verified 92%
        </text>
      </g>
    </svg>
  );
}

const STEPS = [
  {
    number: "1",
    title: "Pick a PR",
    description: "Paste your pull request link or try the built-in sample code.",
  },
  {
    number: "2",
    title: "Answer questions",
    description: "Speak or type your explanation for 3 questions and 1 quick follow-up.",
  },
  {
    number: "3",
    title: "Get your badge",
    description: "Share your signed score badge on your PR, resume, or portfolio.",
  },
];

export default function HomePage() {
  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col">
      <main className="cd-container flex max-w-5xl flex-1 flex-col items-center justify-center py-12 text-center sm:py-16">
        <h1 className="cd-display text-[var(--text)]">
          Defend every AI PR
          <br />
          <span className="whitespace-nowrap text-[var(--accent)]">in 60 seconds</span>
        </h1>

        <p className="mt-6 max-w-xl text-base leading-relaxed text-[var(--text-muted)]">
          Answer 3 short questions about your pull request and get a signed badge showing you
          actually know how it works.
        </p>

        <div className="mt-8 flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:items-center">
          <Link
            href="/defend/pending?demo=1"
            className={cn(buttonVariants({ variant: "primary" }))}
          >
            <span>Try a demo</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>

          <a href="/auth/github" className={cn(buttonVariants({ variant: "secondary" }))}>
            <Github className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Sign in with GitHub</span>
          </a>
        </div>

        {/* Simple numbered steps separated by hairlines — no 3 identical boxes */}
        <section
          aria-label="How it works"
          className="mt-14 w-full max-w-4xl border-t border-[var(--border)] pt-10 text-left sm:mt-16"
        >
          <ol className="grid gap-8 sm:grid-cols-3 sm:gap-10">
            {STEPS.map((step) => (
              <li key={step.number} className="flex flex-col gap-2">
                <span className="font-mono text-sm font-semibold text-[var(--text-muted)]">
                  {step.number}
                </span>
                <h2 className="cd-h3 text-[var(--text)]">{step.title}</h2>
                <p className="cd-body text-[var(--text-muted)]">{step.description}</p>
              </li>
            ))}
          </ol>
        </section>

        <div className="mt-12 flex flex-col items-center gap-2">
          <span className="cd-caption">Sample PR badge</span>
          <SampleBadgeSvg />
        </div>
      </main>

      <footer className="border-t border-[var(--border)] py-6">
        <div className="cd-container flex max-w-5xl flex-wrap items-center justify-center gap-6 text-sm text-[var(--text-muted)]">
          <Link
            href="/privacy"
            className="rounded-[4px] transition-colors hover:text-[var(--text)]"
          >
            Privacy
          </Link>
          <Link
            href="/docs/byok"
            className="rounded-[4px] transition-colors hover:text-[var(--text)]"
          >
            API key guide
          </Link>
          <Link
            href="/docs/ollama"
            className="rounded-[4px] transition-colors hover:text-[var(--text)]"
          >
            Ollama guide
          </Link>
          <Link
            href="/verify/demo"
            className="rounded-[4px] transition-colors hover:text-[var(--text)]"
          >
            Badge verifier
          </Link>
        </div>
      </footer>
    </div>
  );
}
