/**
 * Two authored rows describe one diagram, light first and dark second.
 * CSS follows the site's body overrides and system preference, including without JS.
 */
export default function decorate(block) {
  const rows = [...block.children];
  const images = rows.map((row) => row.querySelector('img'));
  const usable = images.map((img) => !!img?.getAttribute('src')?.trim());
  const first = images.find((img, i) => usable[i]);
  if (!first) return;
  const { alt } = first;
  images.forEach((img, i) => {
    if (!img) return;
    img.alt = alt;
    const failed = () => {
      usable[i] = false;
      const fallback = usable.findIndex(Boolean);
      // Keep the meaningful alt visible if neither image can load.
      block.dataset.fallback = fallback === 1 ? 'dark' : 'light';
    };
    img.addEventListener('error', failed);
    if (img.complete && !img.naturalWidth) failed();
  });
  if (rows.length !== 2 || usable.some((value) => !value)) {
    block.dataset.fallback = usable[0] ? 'light' : 'dark';
  }
}
