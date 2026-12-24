// Envio de fotos e videos para o Storage (mesmos caminhos do app).
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../firebase';

/** Abre o seletor de arquivos do celular/computador (varios de uma vez). */
export const pickFiles = (accept: string, multiple = true): Promise<File[]> =>
  new Promise((resolve) => {
    // O input fica no documento ate a escolha: no iPhone (Safari), um input solto
    // pode ser descartado antes de avisar a foto escolhida, e nada acontece.
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;';
    document.body.appendChild(input);
    const done = (f: File[]) => {
      input.remove();
      resolve(f);
    };
    input.onchange = () => done(Array.from(input.files || []));
    input.addEventListener('cancel', () => done([]));
    input.click();
  });

/** Abre o seletor para um arquivo so. */
export const pickFile = (accept: string): Promise<File | null> => pickFiles(accept, false).then((l) => l[0] || null);

const loadImage = (file: File): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível abrir essa imagem. Tente uma foto JPG ou PNG.'));
    img.src = url;
  });

/**
 * Reduz e recorta a imagem no navegador antes de enviar.
 * crop: proporcao largura/altura (ex.: 1 para logo, 3 para capa). Sem crop, so reduz.
 */
export const prepareImage = async (file: File, opts: { maxW: number; maxH: number; crop?: number }): Promise<Blob> => {
  const img = await loadImage(file);
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (opts.crop) {
    const r = sw / sh;
    if (r > opts.crop) {
      sw = Math.round(sh * opts.crop);
      sx = Math.round((img.naturalWidth - sw) / 2);
    } else {
      sh = Math.round(sw / opts.crop);
      sy = Math.round((img.naturalHeight - sh) / 2);
    }
  }
  const scale = Math.min(1, opts.maxW / sw, opts.maxH / sh);
  const w = Math.round(sw * scale);
  const h = Math.round(sh * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Seu navegador não conseguiu preparar a imagem.');
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  URL.revokeObjectURL(img.src);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao preparar a imagem.'))), 'image/jpeg', 0.85));
};

export const uploadBlob = async (path: string, blob: Blob, contentType: string) => {
  const r = ref(storage, path);
  await uploadBytes(r, blob, { contentType });
  return { path, url: await getDownloadURL(r) };
};

/** Duracao do video em segundos (para respeitar o limite de 20s do app). */
export const videoDuration = (file: File): Promise<number> =>
  new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(v.src);
      resolve(v.duration || 0);
    };
    v.onerror = () => resolve(0);
    v.src = URL.createObjectURL(file);
  });

export const MAX_VIDEO_SECONDS = 20;
export const MAX_VIDEO_MB = 60;

export const checkVideo = async (file: File) => {
  if (file.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(`O vídeo passa de ${MAX_VIDEO_MB} MB. Escolha um vídeo menor.`);
  const d = await videoDuration(file);
  if (d > MAX_VIDEO_SECONDS + 0.5) throw new Error(`O vídeo tem ${Math.round(d)} segundos. O limite é ${MAX_VIDEO_SECONDS} segundos.`);
};

/** Apaga um arquivo antigo (caminho ou URL). Ignora se ja nao existir. */
export const removeFile = async (pathOrUrl?: string | null) => {
  if (!pathOrUrl || pathOrUrl.includes('placeholder')) return;
  try {
    await deleteObject(ref(storage, pathOrUrl));
  } catch {
    /* ja apagado ou sem permissao: segue */
  }
};
