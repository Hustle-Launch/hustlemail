/**
 * Public-safe root providers (theme, tooltips, toaster).
 * Isolated in its own "use client" module with ZERO @clerk/* or convex/* imports
 * so public routes (/, /pricing, /demo, /privacy, /terms) never bundle auth/realtime SDKs.
 */

"use client";

import { ThemeProvider } from "next-themes";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "sonner";

export function BaseProviders({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      forcedTheme="dark"
      disableTransitionOnChange
    >
      <TooltipProvider delayDuration={0}>
        {children}
        <Toaster
          theme="dark"
          position="bottom-right"
          closeButton
          duration={7000}
          toastOptions={{
            className: "font-sans",
          }}
        />
      </TooltipProvider>
    </ThemeProvider>
  );
}
