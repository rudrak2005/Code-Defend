import { Github } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function GitHubLoginButton() {
  return (
    <a href="/auth/github" className={cn(buttonVariants({ variant: "primary" }), "w-full")}>
      <Github className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      <span>Continue with GitHub</span>
    </a>
  );
}
