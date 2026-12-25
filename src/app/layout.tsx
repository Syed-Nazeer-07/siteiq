import type { Metadata } from "next";
import { Figtree, JetBrains_Mono, Sora } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const display = Sora({ variable: "--font-display-face", subsets: ["latin"] });
const body = Figtree({ variable: "--font-body-face", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono-face", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "SiteIQ: find what is broken on your website",
  description:
    "Check any page free, run real browser tests on your own site, and watch for changes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${display.variable} ${body.variable} ${mono.variable} min-h-screen antialiased`}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
