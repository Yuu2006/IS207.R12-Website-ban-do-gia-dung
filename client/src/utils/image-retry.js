// Product images come from a third-party CDN that fails intermittently. One document-level handler
// retries a failed image once; only the second failure reaches component fallbacks and the placeholder.
export const PLACEHOLDER_SRC = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#f1f4f8"/><path d="M18 44l10-13 7 9 5-6 6 10z" fill="#c4ccd8"/><circle cx="42" cy="23" r="4" fill="#c4ccd8"/></svg>')}`;

export function createImageErrorHandler(schedule = callback => setTimeout(callback, 800)) {
  return event => {
    const img = event.target;
    if (img?.tagName !== 'IMG') return;
    const src = img.getAttribute('src');
    if (!src || !/^https?:\/\//i.test(src)) return;
    if (img.dataset.retriedSrc !== src) {
      img.dataset.retriedSrc = src;
      event.stopPropagation();
      schedule(() => { if (img.getAttribute('src') === src) img.setAttribute('src', src); });
      return;
    }
    img.setAttribute('src', PLACEHOLDER_SRC);
  };
}
