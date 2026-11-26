import imageCompression from 'browser-image-compression'
import imageCompressionWorkerUrl from 'browser-image-compression/dist/browser-image-compression.js?url'

export type ImageCompressionOptions = {
  maxSizeMB: number
  maxWidthOrHeight: number
  onProgress?: (progress: number) => void
  initialQuality?: number
  outputType?: string
  preserveExif?: boolean
}

const compressibleImageTypes = new Set([
  'image/bmp',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
])

export async function compressImageFile(file: File, options: ImageCompressionOptions): Promise<File> {
  const isHeic = file.type === 'image/heic'
    || file.type === 'image/heif'
    || /\.(heic|heif)$/i.test(file.name)
  let inputFile = file

  if (isHeic) {
    const { default: heic2any } = await import('heic2any')
    const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.94 })
    const jpeg = Array.isArray(converted) ? converted[0] : converted
    if (!jpeg) throw new Error('Fotografia HEIC nu a putut fi convertită.')
    inputFile = new File(
      [jpeg],
      file.name.replace(/\.(heic|heif)$/i, '.jpg'),
      { type: 'image/jpeg', lastModified: file.lastModified },
    )
  }

  if (!compressibleImageTypes.has(inputFile.type)) {
    throw new Error('Formatul fotografiei nu este acceptat. Folosiți JPG, PNG, WebP, BMP, AVIF sau HEIC.')
  }

  const needsTypeConversion = Boolean(options.outputType && inputFile.type !== options.outputType)
  if (!isHeic && !needsTypeConversion && inputFile.size <= 128 * 1024) return inputFile

  const compressed = await imageCompression(inputFile, {
    maxSizeMB: options.maxSizeMB,
    maxWidthOrHeight: options.maxWidthOrHeight,
    useWebWorker: true,
    libURL: imageCompressionWorkerUrl,
    initialQuality: options.initialQuality ?? 0.82,
    fileType: options.outputType,
    preserveExif: options.preserveExif,
    onProgress: options.onProgress,
  })

  return compressed.size < inputFile.size || isHeic || needsTypeConversion ? compressed : inputFile
}
