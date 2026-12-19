/**
 * Safe URL and client-side image compression helpers.
 * Keeps compressed JPEG data URLs safely below Firestore per-document limits.
 */

export function isSafeUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) return true;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed)) return true;
  if (/^data:audio\/(webm|ogg|mp3|wav|mp4);base64,/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractHashtags(text: string): string[] {
  const matches = text.match(/#[a-zA-Z0-9_]{2,30}/g) || [];
  return Array.from(new Set(matches.map((tag) => tag.toLowerCase()))).slice(0, 10);
}

export function compressImageFile(
  file: File,
  maxWidth = 960,
  maxHeight = 720,
  quality = 0.72,
  maxChars = 220000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (JPG, PNG, or WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not decode the selected image.'));
      img.onload = () => {
        const tryEncode = (w: number, h: number, q: number): string => {
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(w));
          canvas.height = Math.max(1, Math.round(h));
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas unavailable.');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL('image/jpeg', q);
        };

        let ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
        let q = quality;
        let dataUrl = tryEncode(img.width * ratio, img.height * ratio, q);
        let attempts = 0;
        while (dataUrl.length > maxChars && attempts < 6) {
          ratio *= 0.8;
          q = Math.max(0.4, q - 0.08);
          dataUrl = tryEncode(img.width * ratio, img.height * ratio, q);
          attempts += 1;
        }
        if (dataUrl.length > maxChars) {
          reject(new Error('Image is still too large after compression. Try a smaller photo or paste an image URL.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function getInitials(name: string | undefined | null): string {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getAvatarGradient(seed: string): string {
  const palette = [
    'from-[#1877F2] to-[#0B4A9E]',
    'from-[#0284C7] to-[#1D4ED8]',
    'from-[#0F766E] to-[#0E7490]',
    'from-[#334155] to-[#0F172A]',
    'from-[#2563EB] to-[#4338CA]',
    'from-[#0369A1] to-[#155E75]',
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % palette.length;
  }
  return palette[Math.abs(hash) % palette.length];
}
