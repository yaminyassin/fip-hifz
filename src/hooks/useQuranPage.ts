export const QURAN_EDITION = "mushaf-v1";

/** The pages are static files in public/quran. */
export function buildQuranPageUrl(pageNumber: number): string {
  return `/quran/${QURAN_EDITION}/${pageNumber}.webp`;
}

export function useQuranPage(pageNumber?: number): { url: string | null } {
  return { url: pageNumber ? buildQuranPageUrl(pageNumber) : null };
}

export function preloadQuranPages(pageNumbers: readonly number[]): void {
  for (const pageNumber of pageNumbers) new Image().src = buildQuranPageUrl(pageNumber);
}
