import type { Group } from 'three';
import { WardrobePreview } from './wardrobePreview';

const cache = new Map<string, string>();
const pending = new Map<HTMLImageElement, { key: string; build: () => Group | null }>();
let preview: WardrobePreview | undefined;
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const image = entry.target as HTMLImageElement;
    const request = pending.get(image);
    observer.unobserve(image);
    pending.delete(image);
    if (!request || !image.isConnected) continue;
    let source = cache.get(request.key);
    if (!source) {
      const model = request.build();
      if (!model) continue;
      preview ??= new WardrobePreview();
      preview.show(model);
      try {
        source = preview.draw(144)?.toDataURL('image/png');
        if (source) cache.set(request.key, source);
      } finally {
        preview.clear();
      }
    }
    if (source) image.src = source;
  }
});

export function clearPendingThumbnails(): void {
  observer.disconnect();
  pending.clear();
}

export function shopThumbnail(key: string, build: () => Group | null): HTMLImageElement {
  const image = document.createElement('img');
  image.className = 'shop-thumbnail';
  image.alt = '';
  image.width = image.height = 144;
  const versionedKey = 'v3/' + key;
  const source = cache.get(versionedKey);
  if (source) image.src = source;
  else {
    pending.set(image, { key: versionedKey, build });
    observer.observe(image);
  }
  return image;
}
