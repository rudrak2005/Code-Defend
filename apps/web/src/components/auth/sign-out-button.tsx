"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleSignOut(): Promise<void> {
    setLoading(true);
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <Button variant="secondary" loading={loading} onClick={() => void handleSignOut()}>
      {!loading ? <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" /> : null}
      <span>{loading ? "Signing out..." : "Sign out"}</span>
    </Button>
  );
}
