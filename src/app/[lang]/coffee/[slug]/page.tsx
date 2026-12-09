import { withWordPressFlow } from "@/lib/wordpress-traffic";
import { cache } from "react";
import Link from "next/link";
import { ReliableImage } from "@/components/ReliableImage";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getProductBySlug, getRelatedProducts, ProductsUnavailableError } from "@/lib/products";
import { getTranslations, t } from "@/i18n/locales";
import { localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { PACK_SIZE_PARAM, packVariationFromSizeParam, type Bean } from "@/lib/data";
import { parseVndPrice } from "@/lib/currency";
import { absoluteUrl, buildAlternates, buildBreadcrumbListJsonLd, buildOpenGraph, buildTwitter, toJsonLdScript, SITE_NAME, GOOGLE_PRODUCT_TAXONOMY_URL, GOOGLE_PRODUCT_CATEGORY_COFFEE } from "@/lib/seo";
import { buildProductFaq } from "@/lib/faq";
import { localizedProductCopy } from "@/lib/product-copy";
import { CoffeeMonthBanner } from "@/components/CoffeeMonthBanner";
import { getProductReviews } from "@/lib/reviews";
import type { ProductReview, ReviewAggregate } from "@/lib/reviews";
import { FaqSection } from "@/components/FaqSection";
import { ProductGallery } from "@/components/ProductGallery";
import { ProductPurchase } from "@/components/ProductPurchase";
import { ProductReviews } from "@/components/ProductReviews";
import { ProductDescription } from "@/components/ProductDescription";
import { isCoffeeMonthCampaignActive } from "@/lib/coffee-month-campaign";
import { BREW_PARAM, parseBrewPreset } from "@/lib/coffee-recommendations";

const loadBean = cache(async (slug: string): Promise<{ bean: Bean | null; loadError: boolean }> => {
  try {
    return { bean: await getProductBySlug(slug, { strict: true }), loadError: false };
  } catch (err) {
    if (err instanceof ProductsUnavailableError) return { bean: null, loadError: true };
    throw err;
  }
});

/** Splits comma, middle-dot, and semicolon-separated tasting notes into pills. */
function notesToPills(notes: string): string[] {
  return notes
    .split(/[,·;]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale; slug: string }>;
}): Promise<Metadata> {
  const { lang, slug } = await params;
  const pathname = `/coffee/${slug}`;
  const { bean } = await withWordPressFlow("product_detail", () => loadBean(slug));

  if (!bean) {
    const dict = getTranslations(lang);
    return {
      title: t(dict, "meta.coffee.title"),
      alternates: buildAlternates(pathname, lang),
    };
  }

  const dict = getTranslations(lang);
  const copy = localizedProductCopy(bean, dict, undefined, lang);
  const title = copy.name;
  const description = copy.excerpt[0] ?? copy.description[0] ?? copy.notes;
  const image = bean.image ?? bean.images[0] ?? undefined;

  return {
    title,
    description,
    alternates: buildAlternates(pathname, lang),
    openGraph: buildOpenGraph({ title, description, pathname, lang, image }),
    twitter: buildTwitter({ title, description, image }),
  };
}

/** schema.org Product+Offer for the product detail page — price/currency
 *  and availability are read straight off the live WooCommerce-sourced
 *  `bean`, so they can't drift from what's actually shown/sellable on the
 *  page. aggregateRating/review are only emitted when the product has
 *  approved reviews (see src/lib/reviews.ts / the epic-product-reviews
 *  plugin) — and because they're built from the exact same approved list
 *  the review section renders below, the structured data always matches
 *  what Google can see on the page (Google's requirement for review
 *  markup). */
function buildProductJsonLd(
  bean: Bean,
  lang: Locale,
  reviews: ProductReview[],
  aggregate: ReviewAggregate | null,
  related: Bean[],
) {
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const images = bean.images.length > 0 ? bean.images : bean.image ? [bean.image] : [];
  const productUrl = absoluteUrl(localizePath(`/coffee/${bean.slug}`, lang));

  // Coffee is a set of attributes, not just a name and price. Exposing them
  // as schema.org PropertyValue pairs lets AI answer engines answer
  // comparison-style queries ("which Vietnamese robusta is honey-processed?")
  // from structured facts instead of guessing from prose. Notes come from the
  // same localized string the page displays.
  const copy = localizedProductCopy(bean, dict, tt, lang);
  const notes = copy.notes;
  const properties: { name: string; value: string }[] = [];
  const addProp = (name: string, value: string) => {
    if (value) properties.push({ name, value });
  };
  addProp(tt("productDetail.category", "Category"), tt(`coffee.filters.${bean.tag}`, bean.tag));
  addProp(tt("productDetail.variety", "Variety"), bean.variety.join(" + "));
  addProp(tt("productDetail.origin", "Origin"), bean.origin);
  if (bean.region.length > 0) addProp("Region", bean.region.join(", "));
  if (bean.country.length > 0) addProp("Country", bean.country.join(", "));
  if (bean.process.length > 0) addProp("Process", bean.process.join(", "));
  addProp(tt("productDetail.elevation", "Elevation"), bean.elevation.join(", "));
  addProp(tt("productDetail.netWeight", "Net weight"), `${bean.weightGrams}g`);
  addProp("Tasting notes", notes);
  if (bean.brewMethods.length > 0) {
    addProp(
      "Brew method",
      bean.brewMethods.map((m) => tt(`home.brewShowcase.${m === "pour-over" ? "pourOver" : m === "cold-brew" ? "coldBrew" : "phin"}`, m)).join(", "),
    );
  }

  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${productUrl}#product`,
    name: copy.name,
    description: copy.excerpt[0] ?? copy.description[0] ?? copy.notes,
    image: images.map((src) => absoluteUrl(src)),
    brand: { "@type": "Brand", name: SITE_NAME },
    sku: String(bean.id),
    // Google Merchant listings validates `category` against the Google Product
    // Taxonomy — a localized label ("招牌", "Đặc trưng") is reported as an
    // invalid value. Emit the real taxonomy code and keep the localized label
    // where it belongs: the PropertyValue list below.
    category: {
      "@type": "CategoryCode",
      inCodeSet: GOOGLE_PRODUCT_TAXONOMY_URL,
      codeValue: GOOGLE_PRODUCT_CATEGORY_COFFEE,
    },
    // The related products the page renders below — machine-readable so an
    // answer engine can traverse the "you may also like" graph instead of
    // inferring it from markup order.
    ...(related.length > 0
      ? {
          isSimilarTo: related.map((r) =>
            absoluteUrl(localizePath(`/coffee/${r.slug}`, lang)),
          ),
        }
      : {}),
    additionalProperty: properties.map((p) => ({
      "@type": "PropertyValue",
      name: p.name,
      value: p.value,
    })),
    offers: {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: "VND",
      price: parseVndPrice(bean.price),
      availability: bean.inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      // Google Merchant Center owns the country shipping policy. The
      // ViettelPost charge varies by destination and parcel weight, while the
      // current FREESHIP campaign makes it zero through its published end.
      // Return details vary by product condition and are explained on the
      // linked policy page; avoid markup that overstates a single blanket
      // return window for made-to-order coffee.
      shippingDetails: {
        "@type": "OfferShippingDetails",
        ...(isCoffeeMonthCampaignActive()
          ? { shippingRate: { "@type": "MonetaryAmount", value: "0", currency: "VND" } }
          : {}),
        shippingDestination: {
          "@type": "DefinedRegion",
          addressCountry: "VN",
        },
        deliveryTime: {
          "@type": "ShippingDeliveryTime",
          handlingTime: {
            "@type": "QuantitativeValue",
            minValue: 3,
            maxValue: 3,
            unitCode: "DAY",
          },
          transitTime: {
            "@type": "QuantitativeValue",
            minValue: 1,
            maxValue: 5,
            unitCode: "DAY",
          },
        },
      },
    },
  };

  if (aggregate && reviews.length > 0) {
    ld.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: aggregate.ratingValue,
      reviewCount: aggregate.reviewCount,
      bestRating: 5,
    };
    ld.review = reviews.map((r) => ({
      "@type": "Review",
      reviewRating: {
        "@type": "Rating",
        ratingValue: r.rating,
        bestRating: 5,
      },
      author: { "@type": "Person", name: r.author },
      datePublished: r.createdAt.replace(" ", "T"),
      ...(r.title ? { name: r.title } : {}),
      reviewBody: r.content,
    }));
  }

  return ld;
}

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: Locale; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ lang, slug }, search] = await Promise.all([params, searchParams]);
  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const path = (href: string) => localizePath(href, lang);

  const { bean, loadError } = await withWordPressFlow("product_detail", () => loadBean(slug));
  if (!bean && !loadError) notFound();

  const [related, reviewsData] = bean
    ? await withWordPressFlow("product_detail", () => Promise.all([
        getRelatedProducts(bean, 4, { revalidateSeconds: 60 }).catch(() => []),
        getProductReviews(bean.id),
      ]))
    : [[], { reviews: [], aggregate: null }];
  const copy = bean ? localizedProductCopy(bean, dict, tt, lang) : null;
  const notePills = notesToPills(copy?.notes ?? "");
  const galleryImages = bean ? (bean.images.length > 0 ? bean.images : bean.image ? [bean.image] : []) : [];
  const productFaq = bean ? buildProductFaq(bean, lang) : [];
  const breadcrumbs = bean
    ? [
        { name: tt("productDetail.shop", "Shop"), path: "/coffee" },
        { name: tt(`coffee.filters.${bean.tag}`, bean.tag), path: "/coffee" },
        { name: copy?.name ?? bean.name, path: `/coffee/${bean.slug}` },
      ]
    : [];

  // A campaign link can name the pack it advertises, e.g. the flash-sale
  // popup's `/vi/coffee/kenya-kiambu-kiratina?package-size=12g`. Read here on
  // the server rather than through useSearchParams so the panel's first paint
  // already has that chip selected (no flash of the 250g default) and no
  // Suspense boundary is needed around a route that is dynamic anyway
  // (loadBean is a `cache: "no-store"` catalogue fetch). An unknown or
  // sold-out size resolves to null, so the page simply keeps its default.
  const requestedPack = packVariationFromSizeParam(bean?.variations ?? [], search[PACK_SIZE_PARAM]);
  const initialBrew = parseBrewPreset(search[BREW_PARAM]);

  return (
    <div>
      {bean && (
        <>
          <script
            type="application/ld+json"
            // Escape "<" so a product/review field can never break out of
            // the script tag (see the Next.js JSON-LD guide).
            dangerouslySetInnerHTML={{
              __html: toJsonLdScript(
                buildProductJsonLd(bean, lang, reviewsData.reviews, reviewsData.aggregate, related),
              ),
            }}
          />
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: toJsonLdScript(buildBreadcrumbListJsonLd(breadcrumbs, lang)),
            }}
          />
        </>
      )}
      {/* Breadcrumb */}
      <div className="px-5 md:px-14 pt-8">
        <nav
          aria-label={tt("productDetail.breadcrumbLabel", "Breadcrumb")}
          className="flex flex-wrap items-center gap-x-2 font-mono text-[12px] tracking-[0.04em] text-body-muted"
        >
          <Link href={path("/coffee")} className="transition-colors hover:text-orange">
            {tt("productDetail.shop", "Shop")}
          </Link>
          {bean && (
            <>
              <span aria-hidden="true">/</span>
              <Link
                href={path("/coffee")}
                className="transition-colors hover:text-orange"
              >
                {tt(`coffee.filters.${bean.tag}`)}
              </Link>
              <span aria-hidden="true">/</span>
              <span className="text-ink">{copy?.name ?? bean.name}</span>
            </>
          )}
        </nav>
      </div>

      {loadError && (
        <p className="px-5 md:px-14 py-16 text-[15px] text-orange-dark">{tt("coffee.loadError")}</p>
      )}

      {bean && (
        <>
          {/* Product */}
          <div className="grid grid-cols-1 items-start gap-10 px-5 pt-8 pb-14 md:px-14 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1fr)] md:gap-[56px] lg:gap-20">
            <div>
              <ProductGallery
                images={galleryImages}
                name={copy?.name ?? bean.name}
                badge={tt(`coffee.filters.${bean.tag}`)}
                outOfStockLabel={bean.inStock ? null : tt("coffee.outOfStock")}
                dimmed={!bean.inStock}
                enlargeLabel={tt("productDetail.enlargePhoto", "Enlarge product photo")}
                closeLabel={tt("productDetail.closePhoto", "Close image")}
                photoLabel={tt("productDetail.photoNumber", "Photo {}")}
              />
            </div>

            <div className="min-w-0 self-start md:pt-2">
              {lang === "vi" && <CoffeeMonthBanner slot="product_banner" />}
              <div className="eyebrow text-orange-dark">{bean.origin}</div>
              <h1 className="mt-3 mb-4 font-display text-[36px] leading-[1.08] font-normal md:text-[44px]">
                {copy?.name ?? bean.name}
              </h1>

              {notePills.length > 0 && (
                <div className="mb-5 flex flex-wrap gap-2">
                  {notePills.map((pill) => (
                    <span
                      key={pill}
                      className="rounded-full bg-alt px-[14px] py-[7px] text-[13px] text-body"
                    >
                      {pill}
                    </span>
                  ))}
                </div>
              )}

              {copy && copy.excerpt.length > 0 && (
                <div className="mt-4 max-w-[58ch] space-y-2 text-[15px] leading-[1.7] text-body">
                  {copy.excerpt.map((paragraph, i) => (
                    <p key={i}>{paragraph}</p>
                  ))}
                </div>
              )}

              <div className="mt-7">
                <ProductPurchase
                  bean={bean}
                  productName={copy?.name ?? bean.name}
                  initialVariationId={requestedPack?.variationId ?? null}
                  initialBrew={initialBrew}
                />
              </div>

              {/* Facts */}
              <div className="mt-8 grid grid-cols-1 gap-x-6 gap-y-4 border-t border-border pt-6 text-[13px] sm:grid-cols-2">
                <div>
                  <span className="text-muted">{tt("productDetail.origin", "Origin")}: </span>
                  <span className="text-body">{bean.origin}</span>
                </div>
                <div>
                  <span className="text-muted">{tt("productDetail.category", "Category")}: </span>
                  <span className="text-body">{tt(`coffee.filters.${bean.tag}`)}</span>
                </div>
                {bean.variety.length > 0 && (
                  <div>
                    <span className="text-muted">{tt("productDetail.variety", "Variety")}: </span>
                    <span className="text-body">{bean.variety.join(" + ")}</span>
                  </div>
                )}
                {bean.elevation.length > 0 && (
                  <div>
                    <span className="text-muted">{tt("productDetail.elevation", "Elevation")}: </span>
                    <span className="text-body">{bean.elevation.join(", ")}</span>
                  </div>
                )}
                {bean.process.length > 0 && (
                  <div>
                    <span className="text-muted">{tt("productDetail.process", "Process")}: </span>
                    <span className="text-body">{bean.process.join(", ")}</span>
                  </div>
                )}
                <div>
                  <span className="text-muted">{tt("productDetail.availability", "Availability")}: </span>
                  <span className="text-body">
                    {bean.inStock
                      ? tt("productDetail.inStock", "In stock")
                      : tt("coffee.outOfStock")}
                  </span>
                </div>
              </div>

            </div>
          </div>

          {copy && copy.description.length > 0 && (
            <div className="border-t border-border px-5 py-12 md:px-14 md:py-16">
              <div className="mx-auto max-w-5xl">
                <ProductDescription
                  paragraphs={copy.description}
                  labels={{
                    introduction: tt("productDetail.storyTitle", "The story behind this coffee"),
                    details: tt("productDetail.detailsTitle", "Coffee details"),
                    story: tt("productDetail.storySection", "Product story"),
                    roastery: tt("productDetail.roasterySection", "About the roastery"),
                    unboxing: tt("productDetail.unboxingSection", "Delivery and unboxing"),
                    jumpLabel: tt("productDetail.descriptionNav", "Description sections"),
                  }}
                />
              </div>
            </div>
          )}

          {/* Reviews */}
          <ProductReviews
            productId={bean.id}
            reviews={reviewsData.reviews}
            aggregate={reviewsData.aggregate}
          />

          {/* Related */}
          {related.length > 0 && (
            <div className="border-t border-border px-5 md:px-14 py-16">
              <h2 className="mb-8 font-display text-[30px] font-normal">
                {tt("productDetail.related", "You might also like")}
              </h2>
              <div className="grid grid-cols-1 gap-x-7 gap-y-8 sm:grid-cols-2 md:grid-cols-4">
                  {related.map((r) => {
                    const relatedCopy = localizedProductCopy(r, dict, tt, lang);
                    return (
                  <Link key={r.slug} href={path(`/coffee/${r.slug}`)} className="group block">
                    <div
                      className={`relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl font-mono text-[12px] text-muted transition-shadow duration-300 group-hover:shadow-lift ${
                        r.image ? "bg-black" : "bg-alt ring-1 ring-border"
                      }`}
                      style={{ opacity: r.inStock ? 1 : 0.5 }}
                    >
                      {r.image ? (
                        <ReliableImage
                          src={r.image}
                          alt={relatedCopy.name}
                          fill
                          sizes="(max-width: 640px) 100vw, (max-width: 768px) 50vw, 25vw"
                          className="object-contain transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <span>[ bag — {relatedCopy.name} ]</span>
                      )}
                      {!r.inStock && (
                        <span className="absolute top-3 right-3 z-10 rounded-full bg-ink px-[9px] py-1 text-[10px] tracking-[0.1em] text-kraft uppercase">
                          {tt("coffee.outOfStock", "Out of stock")}
                        </span>
                      )}
                    </div>
                    <div className="mt-4 font-mono text-[11px] tracking-[0.12em] text-orange-dark">
                      {r.origin}
                    </div>
                    <div className="mt-1 mb-0.5 font-display text-[22px] transition-colors group-hover:text-orange">
                      {relatedCopy.name}
                    </div>
                    <div className="font-mono text-[14px]">{r.price}</div>
                  </Link>
                    );
                  })}
              </div>
            </div>
          )}

          {/* FAQ — answer-first Q&A built from this product's own live data,
              with the matching FAQPage structured data rendered by the same
              component. */}
          <FaqSection
            eyebrow={tt("productDetail.faq.eyebrow", "Good to know")}
            title={tt("productDetail.faq.title", "Questions about this coffee")}
            items={productFaq}
          />
        </>
      )}
    </div>
  );
}
