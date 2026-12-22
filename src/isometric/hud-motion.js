const REST = 'translate(-50%, 0) scale(1)';
const AWAY = 'translate(-50%, -16px) scale(.98)';

export function createHudMotion(element) {
  let visible = false;
  let animation;
  let revision = 0;
  return {
    update(show, reducedMotion = false) {
      if (show === visible) return;
      visible = show;
      const currentRevision = ++revision;
      animation?.cancel();
      animation = undefined;
      if (show) {
        element.hidden = false;
        element.removeAttribute('aria-hidden');
      } else element.setAttribute('aria-hidden', 'true');
      if (reducedMotion || typeof element.animate !== 'function') {
        element.hidden = !show;
        return;
      }
      animation = element.animate(show
        ? [{ opacity: 0, transform: AWAY }, { opacity: 1, transform: REST }]
        : [{ opacity: 1, transform: REST }, { opacity: 0, transform: AWAY }],
      { duration: show ? 550 : 400, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'forwards' });
      const active = animation;
      active.finished.then(() => {
        if (revision !== currentRevision) return;
        if (!show) element.hidden = true;
        active.cancel();
        if (animation === active) animation = undefined;
      }).catch(() => {});
    },
    dispose() { revision++; animation?.cancel(); animation = undefined; },
  };
}
