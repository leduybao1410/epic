import type { Metadata } from "next";
import { headers } from "next/headers";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { DEFAULT_LOCALE } from "@/i18n/paths";

// Minimal Modern direction: one grotesk sans for display + body copy,
// one mono for numerals/labels — replaces the old Cormorant/Archivo/Space
// Mono trio from the "Warm Editorial" direction.
const inter = Inter({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const interSans = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
});

export const metadata: Metadata = {
  title: "Epic Coffee Roaster",
  description:
    "A single specialty roastery, a robusta farm in Đà Lạt, and a neighbourhood café on Ngô Thời Nhiệm — all three, real.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Set by src/proxy.ts once the request resolves to a /:lang-prefixed path —
  // the [lang] segment where locale is authoritative is a child of this
  // layout, so <html lang> reads it back via a header instead of params.
  const headerList = await headers();
  const locale = headerList.get("x-locale") ?? DEFAULT_LOCALE;

  return (
    <html
      lang={locale}
      className={`${inter.variable} ${interSans.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-kraft font-sans text-ink antialiased">
        {children}
      </body>
    </html>
  );
}
