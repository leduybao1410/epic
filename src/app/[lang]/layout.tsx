import { permanentRedirect } from "next/navigation";
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, isSupportedLocale } from "@/i18n/paths";
import { getTranslations } from "@/i18n/locales";
import { LocaleProvider } from "@/context/LocaleContext";
import { AuthProvider } from "@/context/AuthContext";
import { CartProvider } from "@/components/CartContext";
import { NavBar } from "@/components/NavBar";
import { CartSidebar } from "@/components/CartSidebar";
import { Footer } from "@/components/Footer";
import { HashScroll } from "@/components/HashScroll";

export function generateStaticParams() {
  return SUPPORTED_LOCALES.map((lang) => ({ lang }));
}

export default async function LangLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;

  // An unsupported /:lang segment always folds to the default locale at the
  // same path — deterministic, so it's a redirect rather than a 404.
  if (!isSupportedLocale(lang)) {
    permanentRedirect(`/${DEFAULT_LOCALE}`);
  }

  const translations = getTranslations(lang);

  return (
    <LocaleProvider locale={lang} translations={translations}>
      <AuthProvider>
        <CartProvider>
          <NavBar />
          <HashScroll />
          {children}
          <Footer />
          <CartSidebar />
        </CartProvider>
      </AuthProvider>
    </LocaleProvider>
  );
}
