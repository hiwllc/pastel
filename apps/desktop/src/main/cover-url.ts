export function buildCoverUrl(
  coverData: Buffer | null,
  coverMimeType: string | null,
): string | null {
  return coverData && coverMimeType
    ? `data:${coverMimeType};base64,${coverData.toString('base64')}`
    : null
}
