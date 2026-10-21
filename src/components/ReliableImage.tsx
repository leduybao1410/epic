"use client";

import { useState } from "react";
import Image, { type ImageProps } from "next/image";
import { nextImageStage, type ImageStage } from "./reliable-image-state";

const PLACEHOLDER_SRC = "/assets/image-unavailable.svg";
const WORDPRESS_IMAGE_HOST = "admin.epicroastery.coffee";

type ReliableImageProps = Omit<ImageProps, "onError">;

function isWordPressImage(src: ImageProps["src"]): boolean {
  if (typeof src !== "string") return false;

  try {
    const url = new URL(src);
    return url.protocol === "https:" &&
      url.hostname === WORDPRESS_IMAGE_HOST &&
      url.pathname.startsWith("/wp-content/uploads/");
  } catch {
    return false;
  }
}

function sourceKey(src: ImageProps["src"]): string {
  if (typeof src === "string") return src;
  return "src" in src ? src.src : src.default.src;
}

function ReliableImageAttempt(props: ReliableImageProps) {
  const [stage, setStage] = useState<ImageStage>(props.unoptimized ? "original" : "optimized");
  const originalAvailable = isWordPressImage(props.src);
  const src = stage === "placeholder" ? PLACEHOLDER_SRC : props.src;

  return (
    <Image
      {...props}
      alt={props.alt}
      src={src}
      unoptimized={props.unoptimized || stage !== "optimized"}
      onError={() => setStage((current) => nextImageStage(current, originalAvailable))}
    />
  );
}

/**
 * Use Next's optimizer first. For WordPress media, retry the source directly
 * once if optimization fails, then show a local placeholder if it also fails.
 */
export function ReliableImage(props: ReliableImageProps) {
  return <ReliableImageAttempt key={sourceKey(props.src)} {...props} />;
}
