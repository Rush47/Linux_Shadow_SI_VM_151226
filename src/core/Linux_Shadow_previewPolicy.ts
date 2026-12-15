// Explicit, exact HTTPS origins only. No wildcard, path, credentials or header injection.
export function previewFrameAncestors(raw = ''): string {
  const values = raw.split(',').map(value => value.trim()).filter(Boolean);
  if (!values.length) return "'none'";
  const origins = values.map(value => {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash ||
        !/^[a-z0-9.-]+$/.test(url.hostname) || value.includes('*')) {
      throw new Error('SHADOW_PREVIEW_ORIGINS requires exact trusted HTTPS origins.');
    }
    return url.origin;
  });
  return [...new Set(origins)].join(' ');
}
