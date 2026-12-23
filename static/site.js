/* Shared by every page: the rotating hero photos (home only), the phone menu, and the sticky phone bar. */

/* ====== Settings: edit these ====== */
/* Rotating photos at the top of the home page. Add or remove entries; the first one shows first. */
const HERO_SLIDES=[
  {src:'images/b4-hogwire-deck-800.webp',caption:'Deck with hog wire railing on a log home',pos:'30% 50%'},
  {src:'images/hero-native-800.webp',caption:'Coneflower and black-eyed Susan border',pos:'50% 40%'},
  {src:'images/w2-cabin-walls-800.webp',caption:'Cabin framing on a wooded lot'},
  {src:'images/s1-retaining-wall-800.webp',caption:'Stepped block retaining wall',pos:'62% 50%'},
  {src:'images/r1-framing-trusses-800.webp',caption:'Framing and trusses on an addition',pos:'50% 40%'},
  {src:'images/n2-shade-bed-edged-800.webp',caption:'Shade bed under a big tree, edged in steel',pos:'45% 50%'},
  {src:'images/t4-bridge-repair-800.webp',caption:'Rebuilding a suspension footbridge'},
  {src:'images/hero1-800.webp',caption:'Flagstone fire circle'}
];
/* Seconds each photo shows. */
const HERO_SECONDS=5;
/* Visitor stats (GoatCounter, free, no cookies). Sign up at goatcounter.com, then put your code here,
   for example 'boxegardens' if your dashboard is boxegardens.goatcounter.com. Empty = off. */
const GOATCOUNTER='boxegardens';
/* ================================== */

(function(){
'use strict';
/* stats: page views, plus named events from the estimator */
window.boxeTrack=function(name){try{if(window.goatcounter&&goatcounter.count)goatcounter.count({path:name,title:name,event:true})}catch(e){}};
if(GOATCOUNTER&&/(^|\.)boxegardensllc\.com$/.test(location.hostname)){
  const g=document.createElement('script');g.async=true;g.src='https://gc.zgo.at/count.js';g.dataset.goatcounter='https://'+GOATCOUNTER+'.goatcounter.com/count';document.head.appendChild(g);
}
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* hero slideshow */
(function(){
  const box=document.getElementById('slides');if(!box||!HERO_SLIDES.length)return;
  /* On phones the slideshow is hidden, so lazy-load every photo: hidden lazy images never download. */
  const off=getComputedStyle(box).display==='none';
  box.innerHTML=HERO_SLIDES.map((p,i)=>'<img src="'+esc(p.src)+'" alt="'+esc(p.caption||'BOXE Gardens project')+'"'+(p.pos?' style="object-position:'+esc(p.pos)+'"':'')+(i||off?' loading="lazy"':'')+(i?'':' class="on"')+'>').join('')+
    '<div class="cap"><span id="slideCap">'+esc(HERO_SLIDES[0].caption||'')+'</span>'+(HERO_SLIDES.length>1?'<div class="dots">'+HERO_SLIDES.map((p,i)=>'<button type="button" aria-label="Show photo '+(i+1)+'"'+(i?'':' aria-current="true"')+'></button>').join('')+'</div>':'')+'</div>';
  const imgs=box.querySelectorAll('img'),dots=box.querySelectorAll('.dots button');let i=0,timer=null,paused=false;
  function show(n){imgs[i].classList.remove('on');if(dots[i])dots[i].removeAttribute('aria-current');i=(n+imgs.length)%imgs.length;imgs[i].classList.add('on');if(dots[i])dots[i].setAttribute('aria-current','true');document.getElementById('slideCap').textContent=HERO_SLIDES[i].caption||''}
  const still=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hidden=()=>getComputedStyle(box).display==='none';
  function start(){if(still||imgs.length<2)return;clearInterval(timer);timer=setInterval(()=>{if(!paused&&!document.hidden&&!hidden())show(i+1)},HERO_SECONDS*1000)}
  dots.forEach((b,n)=>b.addEventListener('click',()=>{show(n);start()}));
  box.addEventListener('mouseenter',()=>{paused=true});box.addEventListener('mouseleave',()=>{paused=false});
  setTimeout(()=>{if(!hidden())imgs.forEach(im=>{im.loading='eager'})},1500);
  start();
})();

/* phone menu: close it after a link is tapped (same-page links would otherwise leave it open) */
document.querySelectorAll('details.menu a').forEach(a=>a.addEventListener('click',()=>{const d=a.closest('details');if(d)d.open=false}));

/* sticky bar on phones: hide it while the estimator is on screen so it never covers the form buttons */
(function(){
  const bar=document.querySelector('.mbar'),req=document.getElementById('request');
  if(!bar||!req||!('IntersectionObserver' in window))return;
  new IntersectionObserver(es=>{es.forEach(e=>bar.classList.toggle('away',e.isIntersecting))},{threshold:0.08}).observe(req);
})();
})();
