import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function NotFoundPage() {
  return (
    <main className="cd-container flex min-h-[calc(100vh-3.5rem)] max-w-xl flex-col items-center justify-center py-16">
      <Card variant="info" className="w-full text-center">
        <p className="cd-caption font-mono text-[var(--text-muted)]">Error 404</p>
        <h1 className="cd-h1 mt-2 text-[var(--text)]">Page not found</h1>
        <p className="cd-body mt-2 text-[var(--text-muted)]">
          That link doesn&apos;t exist or may have moved. Head back home or try the demo defense.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link href="/" className={cn(buttonVariants({ variant: "primary" }))}>
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Back home</span>
          </Link>
          <Link
            href="/defend/pending?demo=1"
            className={cn(buttonVariants({ variant: "secondary" }))}
          >
            Try demo
          </Link>
        </div>
      </Card>
    </main>
  );
}
