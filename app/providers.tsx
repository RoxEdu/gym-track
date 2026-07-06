"use client";

import { useEffect } from "react";
import { AuthProvider } from "@/lib/auth";
import ErrorBoundary from "@/components/ErrorBoundary";
import InstallPrompt from "@/components/InstallPrompt";
import OfflineBadge from "@/components/OfflineBadge";
import { Toaster } from "@/components/ui/sonner";

export default function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch((e) => console.warn("[sw] register failed", e));
    }
  }, []);

  return (
    <ErrorBoundary>
      <AuthProvider>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-primary focus:text-primary-foreground focus:px-3 focus:py-2 focus:rounded"
        >
          Skip to content
        </a>
        <div id="main-content">{children}</div>
        <InstallPrompt />
        <OfflineBadge />
        <Toaster position="top-center" />
      </AuthProvider>
    </ErrorBoundary>
  );
}
