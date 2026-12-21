import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPostBySlug, getRelatedPosts, formatPostDate } from "@/lib/news";
import { getRelatedProductsForPost } from "@/lib/products";
import { getTranslations, t } from "@/i18n/locales";
import { getLocaleMeta, localizePath } from "@/i18n/paths";
import type { Locale } from "@/i18n/types";
import { NewsSidebar } from "@/components/NewsSidebar";
import { wrapNewsTables } from "@/lib/news-tables";
import { CmsImage } from "@/components/CmsImage";
import { PreferredSourceButton } from "@/components/PreferredSourceButton";
import { PostServicesFooter } from "@/components/PostServicesFooter";
import { AuthorByline, AuthorBioCard } from "@/components/AuthorByline";
import { buildAlternates, buildAlternatesForLocales, buildOpenGraph, buildTwitter, absoluteUrl, SITE_URL, SITE_NAME } from "@/lib/seo";
import { AUTHOR_AVATAR_PATH, AUTHOR_PROFILE_PATH, AUTHOR_SOCIAL_URL } from "@/lib/author";
import type { NewsPost } from "@/lib/news-shared";

function buildNewsArticleJsonLd(post: NewsPost, lang: Locale) {
  // A fallback page serves the master's content under a different locale
  // route — describe it as the language it is actually written in, and point
  // mainEntityOfPage at the canonical URL, so the markup agrees with the
  // noindex/canonical the metadata already sets.
  const contentLocale = post.fallback ? post.sourceLocale : lang;
  const image = post.imageUrl?.startsWith("http")
    ? post.imageUrl
    : absoluteUrl(post.imageUrl ?? "/assets/hero-latte.jpg");
  return {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: post.title,
    description: post.excerpt,
    image,
    datePublished: post.date,
    dateModified: post.modified,
    inLanguage: getLocaleMeta(contentLocale).hreflang,
    author: {
      "@type": "Organization",
      name: SITE_NAME,
      // Points at /roastery, not the homepage — Google's structured-data
      // guidance wants a URL that "uniquely identifies the author"; the
      // homepage is already `publisher.url` above, so reusing it here told
      // Google nothing extra about who wrote the post.
      url: absoluteUrl(localizePath(AUTHOR_PROFILE_PATH, contentLocale)),
      image: absoluteUrl(AUTHOR_AVATAR_PATH),
      sameAs: [AUTHOR_SOCIAL_URL],
    },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
      logo: { "@type": "ImageObject", url: `${SITE_URL}/assets/logo.webp` },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": absoluteUrl(localizePath(`/news/${post.slug}`, contentLocale)),
    },
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: Locale; slug: string }>;
}): Promise<Metadata> {
  const { lang, slug } = await params;
  const pathname = `/news/${slug}`;
  const post = await getPostBySlug(lang, slug).catch(() => null);
  const dict = getTranslations(lang);

  if (!post) {
    return {
      title: t(dict, "meta.news.title"),
      alternates: buildAlternates(pathname, lang),
    };
  }

  // Locales with a real translation get their own indexable URL; a locale
  // without one serves the master (Vietnamese) content, so it is noindexed
  // and canonicalised to the source locale instead of self-referencing —
  // otherwise five near-identical URLs compete with the master and the
  // hreflang cluster is invalid (see buildAlternatesForLocales).
  const metaLocale = post.fallback ? post.sourceLocale : lang;
  return {
    title: post.title,
    description: post.excerpt,
    alternates: buildAlternatesForLocales(pathname, lang, post.availableLocales, post.sourceLocale),
    ...(post.fallback ? { robots: { index: false, follow: true } } : {}),
    openGraph: buildOpenGraph({
      title: post.title,
      description: post.excerpt,
      pathname,
      lang: metaLocale,
      image: post.imageUrl,
    }),
    twitter: buildTwitter({ title: post.title, description: post.excerpt, image: post.imageUrl }),
  };
}

export default async function NewsPostPage({
  params,
}: {
  params: Promise<{ lang: Locale; slug: string }>;
}) {
  const { lang, slug } = await params;
  const post = await getPostBySlug(lang, slug).catch(() => null);
  if (!post) notFound();

  const dict = getTranslations(lang);
  const tt = (key: string, fallback?: string) => t(dict, key, fallback);
  const path = (href: string) => localizePath(href, lang);
  const bodyHtml = wrapNewsTables(
    post.bodyHtml,
    tt("news.tableScrollLabel", "Article table — scroll horizontally to see more"),
  );

  return (
    <div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(buildNewsArticleJsonLd(post, lang)) }}
      />
      {/* Back link */}
      <div className="px-5 md:px-14 pt-8">
        <Link
          href={path("/news")}
          className="inline-flex items-center gap-2 font-mono text-[12px] tracking-[0.06em] text-body-muted uppercase transition-colors hover:text-orange"
        >
          ← {tt("news.backToNews", "Back to news")}
        </Link>
      </div>

      {/* Header */}
      <div className="px-5 md:px-14 pt-6 pb-10">
        <div className="flex items-center gap-3">
          <span className="w-fit rounded-full border border-border-strong px-[10px] py-1 font-mono text-[10px] tracking-[0.1em] text-body uppercase">
            {tt(`news.filters.${post.category}`)}
          </span>
          <span className="font-mono text-[12px] tracking-[0.08em] text-orange-dark">
            {formatPostDate(post.date, lang)}
          </span>
        </div>
        <h1 className="mt-4 max-w-[820px] font-display text-[46px] leading-[1.1] font-normal">
          {post.title}
        </h1>
        <AuthorByline lang={lang} />
      </div>

      {/* Banner */}
      <div className="px-5 md:px-14 pb-14">
        <div className="relative flex aspect-[21/9] items-center justify-center overflow-hidden rounded-2xl bg-alt font-mono text-[12px] text-muted">
          {post.imageUrl ? (
            <CmsImage
              src={post.imageUrl}
              alt={post.title}
              sizes="(min-width: 1180px) 1180px, 92vw"
              className="h-full w-full object-cover"
            />
          ) : (
            <span>[ photo — {post.title} ]</span>
          )}
        </div>
      </div>

      {/* Body + related rail — a two-column layout below the banner: the
          article on the left, a floating "Related posts"/"Related coffee"
          column on the right (sticky once its own content is shorter than
          the viewport). Below the `lg` breakpoint there's no room beside
          the text, so the grid collapses to one column and the rail simply
          drops below the article as a normal, non-sticky section. */}
      <div className="mx-auto max-w-[1180px] px-5 md:px-14 pb-20">
        <div className="grid grid-cols-1 gap-x-16 gap-y-14 lg:grid-cols-[minmax(0,720px)_320px] lg:justify-center">
          {/* Raw HTML from WordPress (our own CMS content, not user input),
              so this renders headings/links/images the editor added instead
              of collapsing everything to plain paragraphs. */}
          <div>
            <div
              className="prose-news min-w-0 text-[16px] leading-[1.8] text-body [&_a]:text-orange [&_a]:underline [&_h2]:mt-8 [&_h2]:mb-3 [&_h2]:scroll-mt-28 [&_h2]:font-display [&_h2]:text-[26px] [&_h2]:font-normal [&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:scroll-mt-28 [&_h3]:font-display [&_h3]:text-[20px] [&_h3]:font-normal [&_hr]:my-10 [&_hr]:border-border [&_img]:my-6 [&_img]:rounded-2xl [&_p]:mb-[18px]"
              dangerouslySetInnerHTML={{ __html: bodyHtml }}
            />
            <AuthorBioCard lang={lang} />
            <PostServicesFooter
              dict={dict}
              ctaHref={path("/visit")}
              ctaLabel={tt("news.postFooter.cta", "Visit our café")}
            />
            <div className="mt-10">
              <PreferredSourceButton
                variant="custom"
                label={tt("news.preferredSource", "Add as preferred source")}
              />
            </div>
          </div>

          <Suspense fallback={<NewsSidebar toc={post.toc} relatedPosts={[]} relatedProducts={[]} />}>
            <RelatedNewsSidebar lang={lang} post={post} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

async function RelatedNewsSidebar({ lang, post }: { lang: Locale; post: NewsPost }) {
  const [related, relatedProducts] = await Promise.all([
    getRelatedPosts(lang, post, 3).catch(() => []),
    getRelatedProductsForPost(post.linkedProduct ?? {}, 4).catch(() => []),
  ]);
  return <NewsSidebar toc={post.toc} relatedPosts={related} relatedProducts={relatedProducts} />;
}
