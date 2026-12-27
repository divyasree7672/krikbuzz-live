import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "./globals.css";
import { Providers } from "@/components/providers";
import { AppShell } from "@/components/nav";

export const metadata: Metadata = {
  title: "Krikbuzz Live — Real-time Cricket, AI Commentary & Predictions",
  description:
    "Krikbuzz Live streams a ball-by-ball cricket simulator over WebSockets with live scorecards, AI commentary, over predictions, fan chat and a grounded Ask the Match assistant.",
  applicationName: "Krikbuzz Live",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Krikbuzz Live" },
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#040814",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-navy-950 text-slate-200 antialiased">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
