"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";

export default function ProtectedRoute({
  children,
  requireOnboarded = true,
}: {
  children: React.ReactNode;
  requireOnboarded?: boolean;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace("/login");
    } else if (requireOnboarded && !user.onboarded) {
      router.replace("/onboarding");
    }
  }, [loading, user, requireOnboarded, router]);

  if (loading || !user || (requireOnboarded && !user.onboarded)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="font-mono text-sm text-muted-foreground">loading...</div>
      </div>
    );
  }
  return <>{children}</>;
}
