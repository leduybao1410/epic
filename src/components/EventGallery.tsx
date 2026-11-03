import { CmsImage } from "@/components/CmsImage";
import type { EventGalleryItem } from "@/lib/events-shared";

/**
 * Post-event photos. Rendered only when the administrator flipped the manual
 * `gallery_visible` switch — the event ending never publishes it by itself.
 * No lightbox JavaScript: each photo links to the full file in a new tab so
 * the page stays static and fast.
 */
export function EventGallery({ items, heading }: { items: EventGalleryItem[]; heading: string }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="event-gallery" className="mt-16">
      <h2 id="event-gallery" className="mb-5 font-display text-[26px] leading-tight">
        {heading}
      </h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {items.map((item, index) => (
          <a
            key={item.id}
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="group relative block aspect-square overflow-hidden rounded-xl bg-alt"
          >
            <CmsImage
              src={item.thumb_url || item.url}
              alt={item.caption || `${heading} ${index + 1}`}
              sizes="(min-width: 768px) 30vw, 46vw"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          </a>
        ))}
      </div>
    </section>
  );
}
