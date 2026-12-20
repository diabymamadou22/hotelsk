import { safeId } from './format';

export interface CustomGalleryImage {
  id: string;
  ref: string; // Short reference stored in room.imageUrl (always <= 400 chars for Firestore)
  label: string;
  category: string;
  dataUrl: string;
  createdAt: string;
}

const DB_NAME = 'lecrin-gallery-db';
const DB_VERSION = 1;
const STORE_NAME = 'images';
const CUSTOM_PREFIX = 'custom-img:';
const FALLBACK_LS_KEY = 'lecrin_custom_gallery_v1';

export function isCustomImageRef(url?: string): boolean {
  return Boolean(url && url.startsWith(CUSTOM_PREFIX));
}

export function extractCustomImageId(ref: string): string {
  return ref.slice(CUSTOM_PREFIX.length);
}

function openGalleryDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadCustomGalleryImages(): Promise<CustomGalleryImage[]> {
  const db = await openGalleryDb();
  if (db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          const items = (req.result as CustomGalleryImage[]) || [];
          items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          resolve(items);
        };
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });
  }
  try {
    const raw = localStorage.getItem(FALLBACK_LS_KEY);
    return raw ? (JSON.parse(raw) as CustomGalleryImage[]) : [];
  } catch {
    return [];
  }
}

export async function saveCustomGalleryImage(img: CustomGalleryImage): Promise<void> {
  const db = await openGalleryDb();
  if (db) {
    await new Promise<void>((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(img);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      } catch (err) {
        reject(err);
      }
    });
    return;
  }
  const existing = await loadCustomGalleryImages();
  localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify([img, ...existing]));
}

export async function removeCustomGalleryImage(id: string): Promise<void> {
  const db = await openGalleryDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    return;
  }
  const existing = await loadCustomGalleryImages();
  localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(existing.filter((i) => i.id !== id)));
}

/**
 * Resizes and compresses an uploaded image file to a fast JPEG data URL
 * suitable for offline IndexedDB storage and cross-device Firestore sync.
 */
export function compressImageFile(file: File, maxDimension = 720, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossible de lire ce fichier image.'));
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => reject(new Error('Format d’image non pris en charge.'));
      img.onload = () => {
        const render = (maxDim: number, q: number): string => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.max(1, Math.round(width * ratio));
            height = Math.max(1, Math.round(height * ratio));
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return dataUrl;
          ctx.drawImage(img, 0, 0, width, height);
          return canvas.toDataURL('image/jpeg', q);
        };
        let out = render(maxDimension, quality);
        if (out.length > 150000) {
          out = render(540, 0.58);
        }
        if (out.length > 220000) {
          out = render(420, 0.5);
        }
        resolve(out);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export async function createCustomImageEntry(
  file: File,
  label?: string,
  category = 'Mes images'
): Promise<CustomGalleryImage> {
  const id = safeId('img');
  const dataUrl = await compressImageFile(file, 720, 0.72);
  const cleanName = (label || file.name.replace(/\.[^.]+$/, '') || 'Photo importée').slice(0, 80);
  const entry: CustomGalleryImage = {
    id,
    ref: `${CUSTOM_PREFIX}${id}`,
    label: cleanName,
    category,
    dataUrl,
    createdAt: new Date().toISOString(),
  };
  await saveCustomGalleryImage(entry);
  return entry;
}

const ROOM_GALLERIES_KEY = 'lecrin_room_galleries_v1';

export type RoomGalleriesMap = Record<string, string[]>;

export function loadRoomGalleries(): RoomGalleriesMap {
  try {
    const raw = localStorage.getItem(ROOM_GALLERIES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: RoomGalleriesMap = {};
    for (const [roomId, urls] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(urls)) {
        clean[roomId] = urls.filter((u): u is string => typeof u === 'string' && u.length > 0);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveRoomGalleries(map: RoomGalleriesMap): void {
  try {
    localStorage.setItem(ROOM_GALLERIES_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota restrictions
  }
}

export function mergeRoomGallery(primaryUrl?: string, extraUrls?: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  if (primaryUrl && primaryUrl.trim()) {
    seen.add(primaryUrl);
    result.push(primaryUrl);
  }
  if (extraUrls) {
    for (const url of extraUrls) {
      if (url && url.trim() && !seen.has(url)) {
        seen.add(url);
        result.push(url);
      }
    }
  }
  return result;
}

