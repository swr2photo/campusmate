import { rpc, uploadProfileGalleryPhoto } from './api';

const MAX_GALLERY_PHOTOS = 8;
const MAX_UPLOAD_EDGE = 1600;

export async function compressImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_UPLOAD_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('เบราว์เซอร์นี้ไม่รองรับการปรับขนาดรูป');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error('ไม่สามารถบีบอัดรูปได้');
  return blob;
}

export async function addGalleryPhoto(file: File, gallery: string[]): Promise<string[]> {
  if (gallery.length >= MAX_GALLERY_PHOTOS) throw new Error(`แกลเลอรีมีรูปได้สูงสุด ${MAX_GALLERY_PHOTOS} รูป`);
  const url = await uploadProfileGalleryPhoto(await compressImage(file));
  const next = [...gallery, url];
  await rpc('saveMyProfile', { patch: { gallery: next } });
  return next;
}

export async function saveGallery(gallery: string[]): Promise<void> {
  await rpc('saveMyProfile', { patch: { gallery } });
}
