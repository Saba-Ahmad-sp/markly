"use client";

import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { ConfirmHost } from "@/components/confirm-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <TooltipProvider delay={400}>
        {children}
        <ConfirmHost />
        <Toaster
          position="bottom-center"
          offset={{ bottom: "calc(env(safe-area-inset-bottom) + 16px)" }}
          mobileOffset={{ bottom: "calc(env(safe-area-inset-bottom) + 88px)" }}
          toastOptions={{
            classNames: {
              toast: "!bg-foreground !text-background !border-0 !rounded-lg !shadow-lg font-sans !gap-3",
              description: "!text-background/75",
              actionButton: "!bg-marker !text-primary-foreground !font-semibold !rounded-md",
              cancelButton: "!bg-background/15 !text-background !rounded-md",
            },
          }}
        />
      </TooltipProvider>
    </ThemeProvider>
  );
}
