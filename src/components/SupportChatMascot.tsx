"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { canAnimateSupportMascot, SUPPORT_GREETING_DURATION_MS } from "@/lib/support-chat-experience";

const POSTER = "/assets/support-chat-crane-v2-poster.webp";
const WEBP = "/assets/support-chat-crane-v2.webp";
const GIF = "/assets/support-chat-crane-v2.gif";

let webpBytes: Promise<Blob> | null = null;
let gifBytes: Promise<Blob> | null = null;

function loadAnimation(format: "webp" | "gif") {
  const cached = format === "webp" ? webpBytes : gifBytes;
  if (cached) return cached;
  const source = format === "webp" ? WEBP : GIF;
  const request = fetch(source, { cache: "force-cache", priority: "low" }).then((response) => {
    if (!response.ok) throw new Error("Support mascot animation failed to load");
    return response.blob();
  });
  if (format === "webp") webpBytes = request;
  else gifBytes = request;
  return request;
}

type Props = { greeting?: boolean; focused?: boolean; paused?: boolean; restrictedPage?: boolean; overlayOpen?: boolean };

export default function SupportChatMascot({ greeting = false, focused = false, paused = false, restrictedPage = false, overlayOpen = false }: Props) {
  const [reducedMotion, setReducedMotion] = useState(true);
  const [animationSource, setAnimationSource] = useState<string | null>(null);
  const [animated, setAnimated] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [format, setFormat] = useState<"webp" | "gif">("webp");
  const [hovered, setHovered] = useState(false);
  const timer = useRef<number | null>(null);
  const objectUrl = useRef<string | null>(null);
  const running = useRef(false);

  const releaseAnimation = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
    running.current = false;
    setAnimationSource(null);
    setAnimated(false);
    setImageLoaded(false);
  }, []);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const warm = () => { void loadAnimation("webp").catch(() => undefined); };
    const idleWindow = window as typeof window & { requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (idleWindow.requestIdleCallback) {
      const id = idleWindow.requestIdleCallback(warm, { timeout: 2_000 });
      return () => idleWindow.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(warm, 1_200);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
  }, []);

  const canPlay = canAnimateSupportMascot({ reducedMotion, paused, restrictedPage, overlayOpen, greeting, hovered, focused });
  const shouldStop = reducedMotion || paused || restrictedPage || overlayOpen;
  const stop = useCallback(() => releaseAnimation(), [releaseAnimation]);

  const play = useCallback(async (interaction = false) => {
    if (running.current || !canAnimateSupportMascot({ reducedMotion, paused, restrictedPage, overlayOpen, greeting, hovered: hovered || interaction, focused: focused || interaction })) return;
    running.current = true;
    let blob: Blob;
    let selectedFormat: "webp" | "gif" = "webp";
    try {
      blob = await loadAnimation("webp");
    } catch {
      selectedFormat = "gif";
      try {
        blob = await loadAnimation("gif");
      } catch {
        running.current = false;
        return;
      }
    }
    if (!canAnimateSupportMascot({ reducedMotion, paused, restrictedPage, overlayOpen, greeting, hovered: hovered || interaction, focused: focused || interaction })) {
      running.current = false;
      return;
    }
    const nextUrl = URL.createObjectURL(blob);
    objectUrl.current = nextUrl;
    setFormat(selectedFormat);
    setImageLoaded(false);
    setAnimationSource(nextUrl);
    setAnimated(true);
  }, [reducedMotion, paused, restrictedPage, overlayOpen, greeting, hovered, focused]);

  useEffect(() => {
    const startTimer = window.setTimeout(() => {
      if ((greeting || focused) && canPlay) void play();
      else if (shouldStop) stop();
    }, 0);
    return () => window.clearTimeout(startTimer);
  }, [greeting, focused, canPlay, shouldStop, play, stop]);

  const handleLoad = () => {
    setImageLoaded(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(releaseAnimation, SUPPORT_GREETING_DURATION_MS);
  };

  const handleError = () => {
    if (format === "webp" && running.current) {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
      setAnimationSource(null);
      setImageLoaded(false);
      setFormat("gif");
      void loadAnimation("gif").then((blob) => {
        if (!running.current) return;
        const nextUrl = URL.createObjectURL(blob);
        objectUrl.current = nextUrl;
        setAnimationSource(nextUrl);
      }).catch(releaseAnimation);
      return;
    }
    releaseAnimation();
  };

  return <span
    className={`support-chat-mascot-art${imageLoaded ? " is-playing" : ""}`}
    aria-hidden="true"
    onPointerEnter={() => { setHovered(true); void play(true); }}
    onPointerLeave={() => setHovered(false)}
  >
    <Image src={POSTER} alt="" width={176} height={258} unoptimized draggable={false} className="support-chat-mascot-art__poster" />
    {animated && animationSource && <Image
      key={animationSource}
      src={animationSource}
      alt=""
      width={176}
      height={258}
      unoptimized
      draggable={false}
      onLoad={handleLoad}
      onError={handleError}
      className={`support-chat-mascot-art__animation${imageLoaded ? " is-loaded" : ""}`}
    />}
  </span>;
}
