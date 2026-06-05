"use client";

import { MoonIcon, SunIcon } from "lucide-react";

import { useTheme } from "@/components/providers/theme";
import { Button } from "@/components/ui/button";

import { AuthForm } from "./auth-form";
import { BrandPanel } from "./brand-panel";

const AuthThemeToggle = () => {
  const { mounted, resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";

  if (!mounted) {
    return (
      <Button size="icon" variant="ghost">
        <MoonIcon aria-hidden />
        <span className="sr-only">Toggle Theme</span>
      </Button>
    );
  }

  return (
    <Button
      onClick={() => setTheme(dark ? "light" : "dark")}
      size="icon"
      variant="ghost"
    >
      {dark ? <SunIcon aria-hidden /> : <MoonIcon aria-hidden />}
      <span className="sr-only">Toggle Theme</span>
    </Button>
  );
};

export const AuthLayout = () => (
  <main className="fixed inset-0 overflow-hidden bg-background text-foreground">
    <div className="absolute top-4 right-4 z-50">
      <AuthThemeToggle />
    </div>
    <div className="absolute inset-y-0 left-0 hidden w-1/2 lg:block">
      <BrandPanel />
    </div>
    <section className="absolute inset-y-0 right-0 flex w-full items-center justify-center px-6 py-12 lg:w-1/2">
      <AuthForm />
    </section>
  </main>
);
