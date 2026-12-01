// Match the mobile city surface’s blank top margin. Standalone map views and
// desktop retain the full viewport.
export function embeddedTopInset(search, width) {
  const params=new URLSearchParams(search);
  return width <= 650 && params.get('mapOnly')!=='1' && params.get('embedded') === '1' ? 250 : 0;
}

export function applyEmbeddedView(camera, width, height, topInset) {
  if (topInset > 0) camera.setViewOffset(width, height + topInset, 0, topInset, width, height);
  else if (camera.view?.enabled) camera.clearViewOffset();
  else camera.updateProjectionMatrix();
}
