const ALLOWED_AVATAR_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export function validateAvatarFile(file: File): string | null {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_AVATAR_TYPES.has(mime)) {
    return 'Choose a PNG, JPG, WebP, or GIF image for your profile photo.';
  }
  if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
    return 'Profile photo must be smaller than 10 MB.';
  }
  return null;
}

export async function processAvatarFile(file: File, size = 256): Promise<string> {
  const err = validateAvatarFile(file);
  if (err) throw new Error(err);

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image file.'));
      el.src = objectUrl;
    });

    const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    if (!minSide) {
      throw new Error('Selected image has invalid dimensions.');
    }

    const sx = Math.floor(((img.naturalWidth || img.width) - minSide) / 2);
    const sy = Math.floor(((img.naturalHeight || img.height) - minSide) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is unavailable in this browser.');
    }
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
