import { useState } from 'react';
import { Page, StaffGate } from '../../components/StaffGate';
import { Avatar, CoverPhoto, Img, toast } from '../../components/ui';
import { checkVideo, pickFile, prepareImage, removeFile, uploadBlob } from '../../lib/upload';
import { saveBusiness } from '../../lib/owner';
import { friendlyError } from '../../lib/format';
import { useImage } from '../../lib/images';
import type { Business } from '../../lib/types';

const MAX_PHOTOS = 7;

const VideoPreview = ({ src }: { src: string }) => {
  const url = useImage(src);
  return url ? <video className="video" src={url} controls playsInline preload="metadata" /> : null;
};

const Editor = ({ business }: { business: Business }) => {
  const [busy, setBusy] = useState<string | null>(null);
  const gallery = (business.gallery || []).filter(Boolean);
  const id = business.id;

  const run = async (key: string, fn: () => Promise<void>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      toast(ok);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  const changeImage = (field: 'logo' | 'coverImage') => async () => {
    const file = await pickFile('image/*');
    if (!file) return;
    await run(field, async () => {
      const blob = field === 'logo'
        ? await prepareImage(file, { maxW: 512, maxH: 512, crop: 1 })
        : await prepareImage(file, { maxW: 1600, maxH: 1600 });
      const path = `businesses/${id}/${field === 'logo' ? 'logo' : 'cover'}_${Date.now()}.jpg`;
      await uploadBlob(path, blob, 'image/jpeg');
      const old = business[field];
      await saveBusiness(id, { [field]: path });
      await removeFile(old);
    }, field === 'logo' ? 'Logo atualizado' : 'Capa atualizada');
  };

  const addPhoto = async () => {
    if (gallery.length >= MAX_PHOTOS) return toast(`A galeria já tem ${MAX_PHOTOS} fotos.`);
    const file = await pickFile('image/*');
    if (!file) return;
    await run('gallery', async () => {
      const blob = await prepareImage(file, { maxW: 1600, maxH: 1600 });
      const path = `businesses/${id}/gallery/photo_${Date.now()}.jpg`;
      await uploadBlob(path, blob, 'image/jpeg');
      await saveBusiness(id, { gallery: [...gallery, path] });
    }, 'Foto adicionada');
  };

  const removePhoto = (p: string) => run('gallery', async () => {
    await saveBusiness(id, { gallery: gallery.filter((g) => g !== p) });
    await removeFile(p);
  }, 'Foto removida');

  const setVideo = async () => {
    const file = await pickFile('video/*');
    if (!file) return;
    await run('video', async () => {
      await checkVideo(file);
      const path = `businesses/${id}/gallery/video_${Date.now()}.mp4`;
      await uploadBlob(path, file, file.type || 'video/mp4');
      const old = business.galleryVideo;
      await saveBusiness(id, { galleryVideo: path });
      await removeFile(old);
    }, 'Vídeo salvo');
  };

  const removeVideo = () => run('video', async () => {
    const old = business.galleryVideo;
    await saveBusiness(id, { galleryVideo: '' });
    await removeFile(old);
  }, 'Vídeo removido');

  return (
    <div className="form-page" style={{ paddingBottom: 30 }}>
      <h2 className="form-title">Logo</h2>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <Avatar src={business.logo} name={business.name} className="lg" />
        <button className="btn small ghost" disabled={!!busy} onClick={changeImage('logo')}>{busy === 'logo' ? 'Enviando…' : 'Trocar logo'}</button>
      </div>
      <p style={{ fontSize: 13, color: 'var(--cafe-2)', marginTop: 6 }}>Recortamos no meio, em formato quadrado.</p>

      <h2 className="form-title">Capa</h2>
      <p style={{ fontSize: 13, color: 'var(--cafe-2)', margin: '0 0 10px' }}><b>Use uma foto tirada com o celular deitado.</b> Ela preenche a capa toda. O app ajusta sozinho e corta só um pouco em cima e embaixo.</p>
      <div className="cover-edit"><CoverPhoto src={business.coverImage} /></div>
      <button className="btn small ghost" style={{ marginTop: 10 }} disabled={!!busy} onClick={changeImage('coverImage')}>
        {busy === 'coverImage' ? 'Enviando…' : 'Trocar capa'}
      </button>

      <h2 className="form-title">Galeria ({gallery.length} de {MAX_PHOTOS})</h2>
      <div className="thumbs">
        {gallery.map((g) => (
          <div className="thumb" key={g}>
            <Img src={g} />
            <button className="rm" aria-label="Remover foto" disabled={!!busy} onClick={() => removePhoto(g)}>✕</button>
          </div>
        ))}
        {gallery.length < MAX_PHOTOS ? (
          <button className="thumb add" disabled={!!busy} onClick={addPhoto}>{busy === 'gallery' ? 'Enviando…' : '+ Adicionar foto'}</button>
        ) : null}
      </div>

      <h2 className="form-title">Vídeo (até 20 segundos)</h2>
      {business.galleryVideo ? <VideoPreview src={business.galleryVideo} /> : null}
      <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
        <button className="btn small ghost" disabled={!!busy} onClick={setVideo}>{busy === 'video' ? 'Enviando…' : business.galleryVideo ? 'Trocar vídeo' : 'Adicionar vídeo'}</button>
        {business.galleryVideo ? <button className="btn small ghost" style={{ color: 'var(--erro)' }} disabled={!!busy} onClick={removeVideo}>Remover</button> : null}
      </div>
    </div>
  );
};

export const BusinessPhotos = () => (
  <StaffGate role="owner">
    {({ business }) => <Page title="Logo, capa e fotos" sub={business.name} back="/negocio/config"><Editor business={business} /></Page>}
  </StaffGate>
);
