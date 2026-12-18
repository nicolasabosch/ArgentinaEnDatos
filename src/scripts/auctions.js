// Tooltip de las barras de rollover (licitaciones): mouse, toque y teclado. Texto en español en data-tip.
export function initAuctions(root = document) {
  root.querySelectorAll('[data-rchart]').forEach((host) => {
    const tip = host.querySelector('.rtip'), bars = [...host.querySelectorAll('.rbar')];
    const show = (b) => {
      tip.textContent = b.dataset.tip; tip.hidden = false;
      const h = host.getBoundingClientRect(), r = b.getBoundingClientRect();
      const w = tip.offsetWidth, x = Math.min(Math.max(r.left - h.left + r.width / 2 - w / 2, 0), host.clientWidth - w);
      tip.style.transform = `translate(${x}px, ${Math.max(r.top - h.top - tip.offsetHeight - 6, 0)}px)`;
      bars.forEach((x2) => x2.classList.toggle('on', x2 === b));
    };
    const hide = () => { tip.hidden = true; bars.forEach((x) => x.classList.remove('on')); };
    bars.forEach((b) => {
      b.addEventListener('pointerenter', () => show(b)); b.addEventListener('focus', () => show(b));
      b.addEventListener('pointerleave', hide); b.addEventListener('blur', hide);
      b.addEventListener('click', () => show(b));
    });
    host.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  });
}
