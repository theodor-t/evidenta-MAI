import imageCompression from 'browser-image-compression'
import imageCompressionWorkerUrl from 'browser-image-compression/dist/browser-image-compression.js?url'

export type ImageCompressionOptions = {
  maxSizeMB: number
  maxWidthOrHeight: number
  onProgress?: (progress: number) => void
}

const compressibleImageTypes = new Set([
  'image/bmp',
  'image/jpeg',
  'image/png',
  'image/webp',
])

export async function compressImageFile(file: File, options: ImageCompressionOptions): Promise<File> {
  if (!compressibleImageTypes.has(file.type) || file.size <= 128 * 1024) return file

  const compressed = await imageCompression(file, {
    maxSizeMB: options.maxSizeMB,
    maxWidthOrHeight: options.maxWidthOrHeight,
    useWebWorker: true,
    libURL: imageCompressionWorkerUrl,
    initialQuality: 0.82,
    onProgress: options.onProgress,
  })

  return compressed.size < file.size ? compressed : file
}
