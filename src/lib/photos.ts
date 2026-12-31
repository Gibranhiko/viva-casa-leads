export function validateImageFile(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 15 * 1024 * 1024)
    return 'Elige JPG, PNG o WebP de hasta 15 MB.'
  return ''
}
export async function compress(file: File) {
  const warning = validateImageFile(file)
  if (warning) throw Error(warning)
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    for (const size of [1000, 800, 600]) {
      const scale = Math.min(size / Math.max(image.width, image.height), 1)
      canvas.width = Math.max(Math.round(image.width * scale), 1)
      canvas.height = Math.max(Math.round(image.height * scale), 1)
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      for (const quality of [0.81, 0.7, 0.58]) {
        const url = canvas.toDataURL('image/jpeg', quality)
        if (url.startsWith('data:image/jpeg;base64,') && url.length <= 273087) return url
      }
    }
    throw Error('No fue posible reducir esta imagen. Elige otra.')
  } finally {
    image.close()
  }
}
