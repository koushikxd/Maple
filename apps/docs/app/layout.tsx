import { Banner } from "fumadocs-ui/components/banner";
import { RootProvider } from "fumadocs-ui/provider/next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";

import "./global.css";

const inter = Inter({
  subsets: ["latin"],
});

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html className={inter.className} lang="en" suppressHydrationWarning>
      <body className="flex min-h-screen flex-col">
        <RootProvider
          search={{ enabled: true, hotKey: [{ display: "K", key: "k" }] }}
        >
          <Banner
            className="border-fd-border border-b bg-fd-secondary/90 text-fd-secondary-foreground"
            id="ps1-boundary"
            variant="normal"
          >
            PS-1 only: uploaded evidence, deterministic analysis, cited reports.
          </Banner>
          {children}
        </RootProvider>
      </body>
    </html>
  );
}
