import { useWorkspaceBackend } from '@/components/workspace/backend'
import type { CatalogPhoto } from '@/lib/workspace/types'

export const PHOTO_TYPES = 'image/jpeg,image/png,image/webp'
const LONGEST_SIDE = 1500
const MAX_BYTES = 1_500_000

const LOGO_SIDE = 512

type Placement = { canvas: [width: number, height: number]; image: [x: number, y: number, width: number, height: number] }

function wholePhoto(width: number, height: number): Placement {
  const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height))
  const size: [number, number] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
  return { canvas: size, image: [0, 0, ...size] }
}

// A photo is cropped to its middle. Logos and very wide or tall pictures are shown whole, so no words are cut off.
function square(width: number, height: number, isPhoto: boolean): Placement {
  const [short, long] = [Math.min(width, height), Math.max(width, height)]
  const fill = isPhoto && long / short <= 1.5 ? short : long
  const side = Math.min(LOGO_SIDE, fill)
  const scale = side / fill
  return { canvas: [side, side], image: [(side - width * scale) / 2, (side - height * scale) / 2, width * scale, height * scale] }
}

// Phone photos are often 5 MB or more, so they're made smaller here before they're sent.
async function redraw(file: Blob, place: (width: number, height: number) => Placement): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('This photo can’t be read. Choose a JPEG, PNG or WebP photo.')
  })
  const placement = place(image.width, image.height)
  const canvas = document.createElement('canvas')
  ;[canvas.width, canvas.height] = placement.canvas
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = 'white'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, ...placement.image)
  }
  image.close()
  for (const quality of [0.88, 0.7, 0.5]) {
    const small = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (small && small.size <= MAX_BYTES) return small
  }
  throw new Error('This photo is too large. Try a smaller one.')
}

function useUpload(url: string) {
  const { request } = useWorkspaceBackend()
  return async (file: Blob, caption = ''): Promise<CatalogPhoto> => {
    const form = new FormData()
    form.set('file', file, 'photo.jpg')
    if (caption) form.set('caption', caption)
    const response = await request(url, { method: 'POST', body: form }).catch(() => null)
    const payload = await response?.json().catch(() => null)
    if (!response?.ok || !payload?.photo) throw new Error(payload?.error || 'Could not upload the photo. Check your connection and try again.')
    return payload.photo
  }
}

export function usePhotoUpload() {
  const upload = useUpload('/api/workspace/photos')
  return async (file: Blob, caption?: string) => upload(await redraw(file, wholePhoto), caption)
}

export function useLogoUpload() {
  const upload = useUpload('/api/workspace/logo')
  return async (file: Blob) => upload(await redraw(file, (width, height) => square(width, height, file.type === 'image/jpeg')))
}
