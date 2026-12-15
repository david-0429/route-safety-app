// Decorative launch transition. No dependency on map or route data.
(() => {
  if (!document.body || !Element.prototype.animate ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const target = document.querySelector('.sidebar header .brand');
  if (!target) return;
  let overlay, fallback;
  const finish = () => { clearTimeout(fallback); overlay?.remove(); overlay = null; };
  try {
    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    overlay = document.createElement('div');
    overlay.id = 'appIntro';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.background = 'transparent';
    const backdrop = document.createElement('div');
    backdrop.style.cssText = 'position:absolute;inset:0;background:radial-gradient(ellipse at 50% 43%,#fff 12%,#f2f8fa 65%,#e5f0f3 100%)';
    const motif = document.createElementNS('http://www.w3.org/2000/svg','svg');
    motif.setAttribute('viewBox','0 0 400 400');
    motif.style.cssText = 'position:absolute;width:min(94vw,540px);height:auto;left:50%;top:50%;transform:translate(-50%,-50%);overflow:visible';
    motif.innerHTML = '<g fill="none" stroke="#176b87" stroke-width="1"><circle cx="200" cy="200" r="140" opacity=".09"/><circle cx="200" cy="200" r="175" opacity=".05"/><path d="M25 270 Q110 270 120 170 T260 100 T375 65 M20 340 Q130 330 180 270 T380 240" opacity=".09"/><path d="M30 270 Q110 270 120 170 T260 100 T370 65" stroke-width="2" stroke-dasharray="6 9" opacity=".22"/><circle cx="120" cy="170" r="4" fill="#176b87" opacity=".25"/><circle cx="260" cy="100" r="4" fill="#176b87" opacity=".25"/></g>';
    backdrop.append(motif);
    const logo = target.cloneNode(true);
    logo.className = 'intro-brand';
    const style = getComputedStyle(target);
    Object.assign(logo.style,{fontFamily:style.fontFamily,fontSize:style.fontSize,fontWeight:style.fontWeight,lineHeight:style.lineHeight,left:rect.left+'px',top:rect.top+'px',color:style.color});
    const sourceIcon = target.querySelector('svg'), clonedIcon = logo.querySelector('svg');
    if (sourceIcon && clonedIcon) {
      const b = sourceIcon.getBoundingClientRect();
      clonedIcon.style.width = b.width+'px';
      clonedIcon.style.height = b.height+'px';
      clonedIcon.style.marginRight = getComputedStyle(sourceIcon).marginRight;
    }
    overlay.append(backdrop,logo);
    document.body.append(overlay);
    const width = logo.getBoundingClientRect().width, height = logo.getBoundingClientRect().height;
    if (!width || !height) { finish(); return; }
    const scale = Math.max(1,Math.min(3.1,innerWidth*.79/width));
    const dx = (innerWidth-width*scale)/2-rect.left, dy = (innerHeight-height*scale)/2-rect.top;
    const center = 'translate('+dx+'px,'+dy+'px) scale('+scale+')';
    const duration = 2400;
    fallback = setTimeout(finish, duration+500);
    logo.animate([
      {transform:'translate('+dx+'px,'+(dy+12)+'px) scale('+(scale*.96)+')',opacity:0,offset:0},
      {transform:center,opacity:1,offset:.25,easing:'cubic-bezier(.4,0,.2,1)'},
      {transform:center,opacity:1,offset:.55,easing:'cubic-bezier(.65,0,.2,1)'},
      {transform:'translate(0,0) scale(1)',opacity:1,offset:.94},
      {transform:'translate(0,0) scale(1)',opacity:0,offset:1}
    ],{duration,fill:'both'});
    motif.animate([{opacity:0,transform:'translate(-50%,-50%) scale(.94)'},{opacity:1,transform:'translate(-50%,-50%) scale(1)',offset:.35},{opacity:0,transform:'translate(-50%,-50%) scale(1.05)'}],{duration:1800,fill:'both',easing:'ease-in-out'});
    const reveal = backdrop.animate([{opacity:1,offset:0},{opacity:1,offset:.55},{opacity:0,offset:.96},{opacity:0,offset:1}],{duration,fill:'both',easing:'linear'});
    reveal.finished.then(finish,finish);
    // Users who are ready to interact need not wait for the decoration.
    window.addEventListener('pointerdown',finish,{once:true,capture:true});
    window.addEventListener('keydown',finish,{once:true,capture:true});
  } catch { finish(); }
})();
