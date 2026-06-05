import { Geist_Mono, IBM_Plex_Sans, Roboto } from "next/font/google";

import "@/app/globals.css";
import { Shell } from "@/components/layout/shell";
import { ConvexClientProvider } from "@/components/providers/convex";
import { ThemeProvider } from "@/components/providers/theme";
import { Toaster } from "@/components/ui/sonner";
import { getToken } from "@/lib/auth-server";
import { cn } from "@/lib/utils";

const ibmPlexSansHeading = IBM_Plex_Sans({
  subsets: ["latin"],
  variable: "--font-heading",
});

const roboto = Roboto({ subsets: ["latin"], variable: "--font-sans" });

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
        roboto.variable,
        ibmPlexSansHeading.variable
      )}
      lang="en"
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('theme');var d=t==='dark'||((!t||t==='system')&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.add(d?'dark':'light');}catch(e){}})()`,
          }}
        />
      </head>
      <body suppressHydrationWarning>
        <ConvexClientProvider initialToken={token}>
          <ThemeProvider>
            <Shell>{children}</Shell>
            <Toaster />
          </ThemeProvider>
        </ConvexClientProvider>
      </body>
    </html>
  );
};

export default RootLayout;
