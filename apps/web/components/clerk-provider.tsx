/**
 * Persistent Clerk provider mounted ONCE in app/(app)/layout.tsx.
 * Isolated in its own "use client" module with ZERO convex/* imports so
 * /sign-in and /sign-up never download Convex realtime SDKs.
 */

"use client";

import { createContext, useContext, useEffect, useRef } from "react";
import { ClerkProvider, useAuth, useClerk } from "@clerk/nextjs";
import { dark } from "@clerk/themes";
import { scrubLocalDraftBackups } from "@/lib/draft-autosave";
import {
  clearResendTransitionState,
  scrubResendTransitionState,
} from "@/lib/resend-transition";

/** Indicates whether ClerkProvider is mounted in the current React tree. */
export const ClerkEnabledContext = createContext<boolean>(false);

export function useClerkEnabled(): boolean {
  return useContext(ClerkEnabledContext);
}

/**
 * Shared WCAG 2.1 AA dark appearance for Clerk SignIn, SignUp, UserButton,
 * PricingTable, and Checkout Drawer. Sets modern @clerk/themes v2 keys
 * (colorPrimaryForeground, colorForeground, colorMutedForeground, colorInput,
 * colorInputForeground) alongside legacy aliases so primary buttons keep
 * #ffffff on #4f46e5 (6.29:1) and links keep indigo-300 on #18181b (8.89:1).
 */
export const clerkDarkAppearance = {
  baseTheme: dark,
  variables: {
    colorPrimary: "#4f46e5",
    colorPrimaryForeground: "#ffffff",
    colorBackground: "#18181b",
    colorForeground: "#fafafa",
    colorMutedForeground: "#a1a1aa",
    colorInput: "#09090b",
    colorInputForeground: "#fafafa",
    colorInputBackground: "#09090b",
    colorInputText: "#fafafa",
    colorText: "#fafafa",
    colorTextSecondary: "#a1a1aa",
    colorTextOnPrimaryBackground: "#ffffff",
    colorNeutral: "#fafafa",
    colorDanger: "#f87171",
    borderRadius: "0.75rem",
  },
  elements: {
    card: "bg-zinc-900 border border-zinc-800 shadow-xl",
    drawerRoot: "bg-zinc-900 border border-zinc-800 text-zinc-100",
    drawerContent: "bg-zinc-900 text-zinc-100",
    modalContent: "bg-zinc-900 border border-zinc-800 text-zinc-100",
    footerActionLink: "text-indigo-300 hover:text-indigo-200",
    formFieldAction: "text-indigo-300 hover:text-indigo-200",
    formResendCodeLink: "text-indigo-300 hover:text-indigo-200",
    backLink: "text-indigo-300 hover:text-indigo-200",
    identityPreviewEditButton: "text-indigo-300 hover:text-indigo-200",
    pricingTableCard:
      "bg-zinc-900 border border-zinc-800 rounded-2xl text-zinc-100",
    pricingTableCardTitle: "text-white font-semibold",
    pricingTableCardDescription: "text-zinc-400",
    pricingTableCardFee: "text-white font-bold",
    pricingTableCardFeePeriod: "text-zinc-400",
    pricingTableCardFeaturesListItemTitle: "text-zinc-300",
    pricingTableCardFooterButton:
      "bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-xl",
  },
};

/**
 * App-wide shared-device draft scrubber mounted inside ClerkProvider (covers /dashboard/*,
 * /mail/*, /sign-in, /sign-up with zero convex/* imports) so signing out via Clerk's
 * <UserButton /> on /dashboard/* or switching accounts immediately wipes plaintext drafts.
 */
function DraftLocalStorageScrubber() {
  const { isLoaded, userId } = useAuth();
  const clerk = useClerk();
  const prevUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoaded) return;
    if (!userId) {
      scrubLocalDraftBackups();
      clearResendTransitionState();
      prevUserIdRef.current = null;
    } else {
      if (prevUserIdRef.current !== null && prevUserIdRef.current !== userId) {
        clearResendTransitionState();
      } else {
        scrubResendTransitionState({ keepUserId: userId });
      }
      prevUserIdRef.current = userId;
      scrubLocalDraftBackups({ keepUserId: userId });
    }
  }, [isLoaded, userId]);

  useEffect(() => {
    if (!clerk || typeof clerk.addListener !== "function") return;
    const unsubscribe = clerk.addListener((resources) => {
      // Guard against pre-loaded `resources.user === undefined` so normal reloads
      // for the same signed-in user never wipe transition state prematurely.
      if (resources.user === undefined) return;
      const nextUserId = resources.user?.id ?? null;
      if (!nextUserId) {
        scrubLocalDraftBackups();
        if (prevUserIdRef.current !== null) {
          clearResendTransitionState();
          prevUserIdRef.current = null;
        }
      } else {
        if (
          prevUserIdRef.current !== null &&
          prevUserIdRef.current !== nextUserId
        ) {
          clearResendTransitionState();
        } else {
          scrubResendTransitionState({ keepUserId: nextUserId });
        }
        prevUserIdRef.current = nextUserId;
        scrubLocalDraftBackups({ keepUserId: nextUserId });
      }
    });
    return () => {
      if (typeof unsubscribe === "function") {
        unsubscribe();
      }
    };
  }, [clerk]);

  return null;
}

/**
 * Persistent Clerk provider mounted once in app/(app)/layout.tsx.
 * Gracefully degrades with ClerkEnabledContext=false when publishableKey is unset (e.g. CI builds).
 */
export function ClerkAppProvider({ children }: { children: React.ReactNode }) {
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim();

  if (!publishableKey) {
    return (
      <ClerkEnabledContext.Provider value={false}>
        {children}
      </ClerkEnabledContext.Provider>
    );
  }

  return (
    <ClerkProvider
      publishableKey={publishableKey}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      afterSignOutUrl="/"
      appearance={clerkDarkAppearance}
    >
      <ClerkEnabledContext.Provider value={true}>
        <DraftLocalStorageScrubber />
        {children}
      </ClerkEnabledContext.Provider>
    </ClerkProvider>
  );
}
