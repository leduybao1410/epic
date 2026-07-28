import type { Metadata } from "next";
import { headers } from "next/headers";
import { Cormorant_Garamond, Archivo, Space_Mono } from "next/font/google";
import "./globals.css";
import { DEFAULT_LOCALE } from "@/i18n/paths";

const cormorant = Cormorant_Garamond({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  style: ["normal", "italic"],
});

const archivo = Archivo({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const spaceMono = Space_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "700"],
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
      className={`${cormorant.variable} ${archivo.variable} ${spaceMono.variable}`}
    >
      <body className="min-h-screen bg-kraft font-sans text-ink antialiased">
        {children}
      </body>
    </html>
  );
}
