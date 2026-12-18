/**
 * The photo of the meal being reviewed, held in memory only (an object URL
 * for this page session). Never written to IndexedDB, backups or the network;
 * released when the meal is logged or discarded, or another photo replaces it.
 * After a reload the meal draft is recovered without its photo.
 */
import type { PlatePhoto } from './plateAnalysis'

let current: { mealId: string; url: string } | null = null

export function mealPhotoFor(mealId: string | undefined): string | undefined {
  return mealId && current?.mealId === mealId ? current.url : undefined
}

export function clearMealPhoto(): void {
  if (current) URL.revokeObjectURL(current.url)
  current = null
}

/** Keep a downscaled copy of the plate photo's square for the review. */
export async function keepMealPhoto(mealId: string, photo: PlatePhoto): Promise<void> {
  const side = Math.min(720, photo.side)
  const canvas = document.createElement('canvas')
  canvas.width = side
  canvas.height = side
  canvas.getContext('2d')?.drawImage(photo.bitmap, photo.sx, photo.sy, photo.side, photo.side, 0, 0, side, side)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!blob) return
  clearMealPhoto()
  current = { mealId, url: URL.createObjectURL(blob) }
}
