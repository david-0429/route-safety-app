// SafeRoute splash: visual-only; route search/map initialization runs without waiting.
(() => {
  if (!document.body || !Element.prototype.animate ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const target = document.querySelector('.sidebar header .brand');
  if (!target) return;
  let overlay;
  try {
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    overlay = document.createElement('div');
    overlay.id = 'appIntro';
    overlay.setAttribute('aria-hidden', 'true');
    const logo = target.cloneNode(true);
    logo.className = 'intro-brand';
    const style = getComputedStyle(target);
    logo.style.fontFamily = style.fontFamily;
    logo.style.fontSize = style.fontSize;
    logo.style.fontWeight = style.fontWeight;
    logo.style.lineHeight = style.lineHeight;
    logo.style.left = rect.left + 'px';
    logo.style.top = rect.top + 'px';
    const sourceIcon = target.querySelector('svg');
    const clonedIcon = logo.querySelector('svg');
    if (sourceIcon && clonedIcon) {
      const iconBox = sourceIcon.getBoundingClientRect();
      clonedIcon.style.width = iconBox.width + 'px';
      clonedIcon.style.height = iconBox.height + 'px';
    }
    overlay.appendChild(logo);
    document.body.appendChild(overlay);
    const width = logo.getBoundingClientRect().width;
    const height = logo.getBoundingClientRect().height;
    const scale = Math.max(1, Math.min(2.8, window.innerWidth * .78 / width));
    const dx = (window.innerWidth - width * scale) / 2 - rect.left;
    const dy = (window.innerHeight - height * scale) / 2 - rect.top;
    const from = `translate(${dx}px, ${dy}px) scale(${scale})`;
    const finish = () => { overlay?.remove(); overlay = null; };
    const fallback = window.setTimeout(finish, 1800);
    logo.animate([
      { transform: from, offset: 0 },
      { transform: from, offset: .25 },
      { transform: 'translate(0, 0) scale(1)', offset: 1 }
    ], { duration: 1050, easing: 'cubic-bezier(.22,.75,.22,1)', fill: 'forwards' });
    const reveal = overlay.animate([
      { opacity: 1, offset: 0 }, { opacity: 1, offset: .36 }, { opacity: 0, offset: 1 }
    ], { duration: 1050, fill: 'forwards' });
    reveal.finished.then(() => { window.clearTimeout(fallback); finish(); }, finish);
  } catch {
    overlay?.remove();
  }
})();
