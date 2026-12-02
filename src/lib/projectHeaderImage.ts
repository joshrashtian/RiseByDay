// Project cover images. Stored inline as data URLs (localStorage, and the
// project's `settings` jsonb in the cloud), so they are cropped to the banner's
// aspect and recompressed here to stay small: a 1200×480 JPEG lands around
// 60–150 KB.

/** Banner aspect ratio (width / height). Match `aspect-[5/2]` in the UI. */
export const HEADER_ASPECT = 5 / 2;
const MAX_WIDTH = 1200;
const QUALITY = 0.82;
/** Refuse absurd inputs before decoding them. */
const MAX_INPUT_BYTES = 25 * 1024 * 1024;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file couldn't be read as an image."));
    };
    img.src = url;
  });
}

/** Center-crops `file` to the banner aspect and returns a JPEG data URL. */
export async function prepareHeaderImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file.");
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error("That image is over 25 MB.");
  }
  const img = await loadImage(file);
  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;
  if (!srcW || !srcH) throw new Error("That image is empty.");

  // Largest centered rectangle with the banner's aspect.
  let cropW = srcW;
  let cropH = srcW / HEADER_ASPECT;
  if (cropH > srcH) {
    cropH = srcH;
    cropW = srcH * HEADER_ASPECT;
  }
  const sx = (srcW - cropW) / 2;
  const sy = (srcH - cropH) / 2;

  const outW = Math.round(Math.min(MAX_WIDTH, cropW));
  const outH = Math.round(outW / HEADER_ASPECT);
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't process the image.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, outW, outH);
  return canvas.toDataURL("image/jpeg", QUALITY);
}
