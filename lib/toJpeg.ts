// Re-encodes a photo as a JPEG no wider/taller than 1800 px: keeps PDFs and emails small and turns
// iPhone HEIC shots into a format a PDF can hold. Falls back to the original file if the browser can't.
export async function toJpeg(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const out = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.82));
    return out ?? file;
  } catch {
    return file;
  }
}
