import type { Metadata } from "next";
import { Cormorant_Garamond, Archivo, Space_Mono } from "next/font/google";
import "./globals.css";
import { NavBar } from "@/components/NavBar";
import { Footer } from "@/components/Footer";
import { CartProvider } from "@/components/CartContext";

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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${cormorant.variable} ${archivo.variable} ${spaceMono.variable}`}
    >
      <body className="min-h-screen bg-kraft font-sans text-ink antialiased">
        <CartProvider>
          <NavBar />
          {children}
          <Footer />
        </CartProvider>
      </body>
    </html>
  );
}
