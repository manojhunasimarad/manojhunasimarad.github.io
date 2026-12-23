export async function playStaticOrPreview(audio, source, preview) {
  let startedPreview = false;
  const fallback = () => {
    if (startedPreview) return;
    startedPreview = true;
    audio.pause();
    preview();
  };
  audio.onerror = fallback;
  audio.src = source;
  audio.load();
  try {
    await audio.play();
    return 'file';
  } catch {
    fallback();
    return 'preview';
  }
}
