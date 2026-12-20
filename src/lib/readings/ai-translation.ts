import type { CommentaryRun } from "./commentary";

/** Only editions whose Hebrew is reusable may be offered to the translation service. */
export const reusableTranslationLicense = (license: string | null | undefined) => license === "Public Domain" || license === "PD" || license === "CC0";

/** The service receives a citation, never reader text. This check is solely the affordance guard. */
export function canTranslateSegment(hebrew: readonly CommentaryRun[] | null, english: readonly CommentaryRun[] | null, license: string | null | undefined) {
  if (!hebrew?.length || english?.length || !reusableTranslationLicense(license)) return false;
  const flattened = hebrew.map(run => run.text).join("").trim();
  return /[א-ת]/u.test(flattened) && new TextEncoder().encode(flattened).byteLength <= 3000;
}

export type AiTranslationRequest = Readonly<{ ref: string; index: number; edition: string } | { work: string; verse: string; index: number; edition: string }>;
