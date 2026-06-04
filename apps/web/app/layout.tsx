import { Geist_Mono, IBM_Plex_Sans, Roboto } from "next/font/google";

import "@/app/globals.css";
import { ConvexClientProvider } from "@/components/providers/convex";
import { ThemeProvider } from "@/components/providers/theme";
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

export const RootLayout = ({ children }: Readonly<React.PropsWithChildren>) => (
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
    <body suppressHydrationWarning>
      <ConvexClientProvider>
        <ThemeProvider>{children}</ThemeProvider>
      </ConvexClientProvider>
    </body>
  </html>
);

export default RootLayout;
