export type ImageStage = "optimized" | "original" | "placeholder";

/** Move forward through a bounded image recovery sequence. */
export function nextImageStage(stage: ImageStage, canUseOriginal: boolean): ImageStage {
  if (stage === "optimized" && canUseOriginal) return "original";
  return "placeholder";
}
