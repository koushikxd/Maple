import { Geist_Mono, IBM_Plex_Sans, Inter } from "next/font/google";

import "@/app/globals.css";
import { ConvexClientProvider } from "@/components/providers/convex";
import { ThemeProvider } from "@/components/providers/theme";
import { Toaster } from "@/components/ui/sonner";
import { getToken } from "@/lib/auth-server";
import { cn } from "@/lib/utils";

const ibmPlexSansHeading = IBM_Plex_Sans({
  subsets: ["latin"],
  variable: "--font-heading",
});

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

const fontMono = Geist_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const RootLayout = async ({
  children,
}: Readonly<React.PropsWithChildren>) => {
  const token = await getToken();

  return (
    <html
      className={cn(
        "antialiased",
        fontMono.variable,
        "font-sans",
        inter.variable,
        ibmPlexSansHeading.variable
      )}
      lang="en"
      suppressHydrationWarning
    >
      <body suppressHydrationWarning>
        <ConvexClientProvider initialToken={token}>
          <ThemeProvider>
            {children}
            <Toaster />
          </ThemeProvider>
        </ConvexClientProvider>
      </body>
    </html>
  );
};

export default RootLayout;
