import type { Metadata } from "next";
import type { ReactNode } from "react";
import { TopNav } from "@/components/nav/top-nav";
import "./globals.css";

export const metadata: Metadata = {
  title: "CodeDefend — 60-Second Proof of Understanding for AI PRs",
  description:
    "Verify you actually understand your AI-assisted Pull Requests with a 60-second spoken or text defense, client-side WASM AST slicing, and Ed25519-signed PR badges.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">
        <TopNav />
        {children}
      </body>
    </html>
  );
}
