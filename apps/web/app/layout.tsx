import { GeistPixelSquare } from "geist/font/pixel";
import { Geist_Mono } from "next/font/google";
import localFont from "next/font/local";

import "@/app/globals.css";
import { ConvexClientProvider } from "@/components/providers/convex";
import { ThemeProvider } from "@/components/providers/theme";
import { Toaster } from "@/components/ui/sonner";
import { getToken } from "@/lib/auth-server";
import { cn } from "@/lib/utils";

const satoshi = localFont({
  src: "./fonts/Satoshi-Variable.woff2",
  variable: "--font-sans",
  weight: "300 900",
  display: "swap",
});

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
        satoshi.variable,
        GeistPixelSquare.variable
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
            {children}
            <Toaster />
          </ThemeProvider>
        </ConvexClientProvider>
      </body>
    </html>
  );
};

export default RootLayout;
