export const PARTICIPANT_PHOTOS_COLLECTION = "participantPhotos";

export const MAX_PHOTO_INPUT_BYTES = 2 * 1024 * 1024;
export const MAX_PHOTO_DIMENSION = 800;
/** Leaves plenty of headroom under Firestore's 1 MiB document ceiling. */
export const MAX_STORED_PHOTO_BASE64_CHARS = 700_000;

/** Photos are stored as bare base64 or as a data URL. */
export function toPhotoDataUrl(photo: string | null | undefined): string | null {
  if (!photo) return null;
  const trimmed = photo.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("data:")) return trimmed;
  return /^[A-Za-z0-9+/\s]+=*$/.test(trimmed)
    ? `data:image/jpeg;base64,${trimmed}`
    : null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("Unreadable file"));
    reader.readAsDataURL(file);
  });
}

function canUseCanvas(): boolean {
  if (typeof document === "undefined") return false;
  try {
    return document.createElement("canvas").getContext("2d") !== null;
  } catch {
    return false;
  }
}

function loadImage(src: string, timeoutMs = 3000): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const timer = setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      reject(new Error("Image decode timed out"));
    }, timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      reject(new Error("Could not decode image"));
    };
    img.src = src;
  });
}

function renderResizedBase64(
  img: HTMLImageElement,
  maxDimension: number,
  quality: number
): string | null {
  if (typeof document === "undefined") return null;
  const { naturalWidth, naturalHeight } = img;
  if (!naturalWidth || !naturalHeight) return null;

  const scale = Math.min(1, maxDimension / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // JPEG has no transparency: without this, see-through parts turn black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const encoded = canvas.toDataURL("image/jpeg", quality);
  const comma = encoded.indexOf(",");
  return comma >= 0 ? encoded.slice(comma + 1) : null;
}

type PhotoErrorKey =
  | "admin.participants.errors.invalidImageType"
  | "admin.participants.errors.imageTooLarge"
  | "admin.participants.errors.imageProcessingError";

/**
 * Scales a photo down to a JPEG that fits in a document. When it cannot be
 * decoded, the original is used if that fits.
 */
export async function readAndResizePhoto(
  file: File
): Promise<{ photo: string } | { errorKey: PhotoErrorKey }> {
  if (!file.type.startsWith("image/")) {
    return { errorKey: "admin.participants.errors.invalidImageType" };
  }
  if (file.size > MAX_PHOTO_INPUT_BYTES) {
    return { errorKey: "admin.participants.errors.imageTooLarge" };
  }

  let dataUrl: string;
  try {
    dataUrl = await readFileAsDataUrl(file);
  } catch (error) {
    console.error("Error processing image:", error);
    return { errorKey: "admin.participants.errors.imageProcessingError" };
  }

  const rawBase64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;

  if (canUseCanvas()) {
    try {
      const img = await loadImage(dataUrl);
      for (const [maxDim, quality] of [
        [MAX_PHOTO_DIMENSION, 0.82],
        [600, 0.7],
        [480, 0.55],
      ] as const) {
        const resized = renderResizedBase64(img, maxDim, quality);
        if (resized && resized.length <= MAX_STORED_PHOTO_BASE64_CHARS) {
          return { photo: resized };
        }
      }
    } catch {
    }
  }

  if (rawBase64.length > MAX_STORED_PHOTO_BASE64_CHARS) {
    return { errorKey: "admin.participants.errors.imageTooLarge" };
  }
  return { photo: rawBase64 };
}
