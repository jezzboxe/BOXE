/* Project requests are delivered by the site's private email route. */
const FORM_ENDPOINT='/api/sendEmail';
const FORM_NAME='project-request';
/* Show clients a ballpark range while they answer, before we ask for an address or a name, and again after they send. */
const SHOW_BALLPARK=true;
/* ================================== */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>{const n=parseFloat(String(v).replace(/,/g,''));return isFinite(n)?n:0};
const r50=n=>Math.round(n/50)*50;
const money=n=>'$'+Math.round(n).toLocaleString('en-US');
const fmt=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2});

const TYPES=[
 {k:'conversion',label:'Replace lawn with natives',sub:'Prairie or meadow instead of mowing',est:'conversion',unit:'sq ft'},
 {k:'beds',label:'Native planting beds',sub:'New beds, or redo the ones you have',est:'native_beds',unit:'sq ft'},
 {k:'rain',label:'Rain garden or drainage',sub:'Soggy spots, downspouts, runoff',est:'rain_garden',unit:'sq ft'},
 {k:'invasive',label:'Invasive plant removal',sub:'Bush honeysuckle and other invaders',est:'tree_brush',unit:'acres'},
 {k:'trail',label:'Trail building',sub:'Woodland paths and trails',est:'trail',unit:'linear ft'},
 {k:'stone',label:'Dry creek bed or stonework',sub:'Creek beds, patios, fire circles, steps',est:'custom',unit:''},
 {k:'deck',label:'Deck',sub:'New deck or a replacement',est:'deck',unit:'sq ft'},
 {k:'fence',label:'Fence',sub:'Privacy, garden, deer or livestock',est:'custom',unit:'linear ft'},
 {k:'pressure',label:'Pressure washing',sub:'House, driveway, deck, patio',est:'pressure',unit:''},
 {k:'repair',label:'Repairs',sub:'Sheds, roofs, storm damage, odd jobs',est:'custom',unit:''},
 {k:'remodel',label:'Building or remodel',sub:'Additions, framing, roofing, drywall, floors',est:'custom',unit:'sq ft'},
 {k:'cleanout',label:'Yard cleanout',sub:'Junk, brush and debris hauled off',est:'custom',unit:''},
 {k:'mowing',label:'Mowing',sub:'Regular lawn service',est:'mowing',unit:''},
 {k:'coop',label:'Chicken coop',sub:'Predator-proof coop and run, built on site',est:'coop',unit:''},
 {k:'smallgarden',label:'Ready-designed garden',sub:'Seven small gardens with set prices',est:'custom',unit:''},
 {k:'foodforest',label:'Food forest or garden',sub:'Fruit trees, berries and raised beds',est:'foodforest',unit:''},
 {k:'homestead',label:'Homestead or rural project',sub:'Off-grid builds, land planning, consults',est:'custom',unit:''},
 {k:'other',label:'Something else',sub:'Tell us about it',est:'custom',unit:''}
];
const T={};TYPES.forEach(t=>{T[t.k]=t});
const STEPS=['Project','Details','Property','Photos','Contact'];
const MIN_INSTALL=720,MIN_PW=250;
/* Dollars per sq ft, low and high. The form and the Draw my yard garden cards both use these. */
const RATE={rain:[14,22]};
/* Prices that step down with size: [up to this many sq ft, low, high] for each slice of the area. */
/* Seeded meadow, including killing the lawn and prepping the soil. The first step ends at a quarter acre. */
const MEADOW=[[10890,1.30,2.50],[Infinity,0.80,1.25]];
/* Open field or pasture, per acre: no lawn to kill, room for machines. Never less than $2,500, never more than the lawn price. */
const FIELD={acre:43560,low:2500,high:7500};
const meadowCost=(lawn,field,i)=>{
  const a=field/FIELD.acre,f=i?FIELD.high*Math.max(a,.5):FIELD.low*Math.max(a,1);
  return (lawn?stepCost(MEADOW,lawn,i):0)+(field?Math.min(stepCost(MEADOW,field,i),f):0);
};
const fieldSq=x=>x.mapped&&x.field!==undefined?x.field:x.now==='field'?num(x.size):0;
/* Planted beds cost less per sq ft as they grow: [up to this many sq ft, low, high]. Each bed is priced on its own.
   To 100: plants 12 to 15 in. apart. Past 100: 15 to 18 in., then 18 to 24 in. past 500, with about a fifth of
   that extra space in wood chips for walking. Worked out from the labor, plant and mulch rates in the estimate skill. */
const BED={full:100,steps:[[100,7,12],[500,4.7,6.9],[Infinity,4,6.5]],chips:.2,path:[8,15]};
const sum=a=>a.reduce((t,v)=>t+v,0);
const stepCost=(steps,area,i)=>{let t=0,from=0;steps.forEach(([to,...rate])=>{t+=Math.max(0,Math.min(area,to)-from)*rate[i];from=to});return t};
/* A 3 ft wood chip path with a gentle curve, once across the bed. */
const pathFeet=area=>area>BED.full?Math.round(1.25*Math.sqrt(area)):0;
/* Food forests are sold as packages. A drawn area picks the closest one; bigger than a city lot gets priced by hand. */
const FOOD={patio:[2400,3400,'Patio Guild: a fruit tree guild and a raised bed'],grove:[7000,9500,'Backyard Grove: 2 guilds, 2 raised beds and a berry hedge'],fulllot:[15000,19000,'Full Lot Forest, front and back']};
const foodPkg=sq=>sq<=450?'patio':sq<=1300?'grove':sq<=4000?'fulllot':sq>=10890?'homestead':'unsure';
/* areas: a list of sq ft, one per bed. pathFt: total feet of path. field: sq ft of a meadow that is open field. */
/* Past this many sq ft in one area, beds and rain gardens are priced in person. A form price would be silly. */
const HAND_MAX=21780;
/* Past this much mowed lawn the job switches from hand work to tractors and gets priced by the acre, so a per sq ft price would run far too high. Open field keeps its own per acre range. */
const LAWN_MAX=FIELD.acre;
/* Past this many sq ft in one sunny bed, suggest a seeded meadow. */
const MEADOW_OVER=2000;
function ratePrice(k,areas,pathFt,field){
  if((k==='beds'||k==='rain')&&areas.some(a=>a>HAND_MAX))return null;
  if(k==='conversion'&&sum(areas)-(field||0)>LAWN_MAX)return null;
  if(k==='foodforest'){const f=FOOD[foodPkg(sum(areas))];return f?{low:f[0],high:f[1]}:null}
  const cost=k==='beds'?i=>sum(areas.map(a=>stepCost(BED.steps,a,i)))+(pathFt||0)*BED.path[i]:k==='conversion'?i=>meadowCost(Math.max(0,sum(areas)-(field||0)),field||0,i):RATE[k]?i=>sum(areas)*RATE[k][i]:null;
  return cost?{low:r50(Math.max(MIN_INSTALL,cost(0))),high:r50(Math.max(MIN_INSTALL,cost(1)))}:null;
}
/* Building jobs, priced one line (or outline) at a time: n = ft or sq ft, o = the choices, steep = share on a steep hillside.
   Each returns [low, high], or null when it has to be priced by hand. The form and the map both use these. */
const FENCE={privacy:[40,60],shadowbox:[45,65],picket:[28,45],rail:[20,32],wire:[12,22],unsure:[20,60]};
const BRUSH={light:[1500,2500],medium:[2500,4000],heavy:[4000,8000]};
/* Small decks cost more per sq ft: the least a new deck runs, before stairs, railing or tear-out. */
const DECK_MIN=[3000,4500];
const VISIT={small:[40,60],medium:[60,110],large:[120,250]};
const lawnSize=sq=>sq<=8000?'small':sq<=21780?'medium':'large';
const LINE={
  fence(l){
    const o=l.o,R=FENCE[o.style]||FENCE.unsure,tall=o.height==='8'?1.25:o.height==='4'&&(o.style==='privacy'||o.style==='shadowbox')?0.8:1,g=num(o.gates),out=o.remove==='yes';
    return [l.n*R[0]*tall+g*250+(out?l.n*3:0),l.n*R[1]*tall+g*600+(out?l.n*7:0)];
  },
  trail(l){
    const st=l.steep!==undefined?l.steep:l.o.terrain==='steep'?1:0,gr=l.o.surface==='gravel';
    return [l.n*(st*15+(1-st)*6+(gr?12:0)),l.n*(st*25+(1-st)*12+(gr?18:0))];
  },
  deck(l){
    const R={pt:[35,50],composite:[50,75]}[l.o.material]||[35,75],up=l.o.height==='raised',out=l.o.remove==='yes';
    return [Math.max(DECK_MIN[0],l.n*R[0])+(up?800:0)+(out?l.n*3:0),Math.max(DECK_MIN[1],l.n*R[1])+(up?2500:0)+(out?l.n*6:0)];
  },
  /* Not told how thick it is yet: show the whole spread, light to heavy. */
  invasive(l){const R=BRUSH[l.o.density]||[BRUSH.light[0],BRUSH.heavy[1]];return [l.n/43560*R[0],l.n/43560*R[1]]},
  stone(l){
    if(l.tool==='creek')return [l.n*65,l.n*120];
    if(l.tool==='wall')return l.o.tall==='4'?null:[l.n*num(l.o.tall||2)*40,l.n*num(l.o.tall||2)*65];
    if(l.o.kind==='fire')return l.n<=80?[800,1500]:l.n<=200?[1500,3000]:[3000,6000];
    const P=l.o.kind==='flag'?[30,45]:[20,40];
    return [Math.max(1500,l.n*P[0]),Math.max(3000,l.n*P[1])];
  },
  pressure:l=>l.tool==='drive'?[l.n*.30,l.n*.45]:[l.n*.40,l.n*.60],
  remodel:l=>[Math.max(20000,l.n*160),Math.max(45000,l.n*275)]
};
/* A flagstone patio is still a patio on the form. */
const stoneKind=l=>l.tool!=='stone'?l.tool:l.o.kind==='fire'?'fire':'patio';
const LINE_MIN={fence:MIN_INSTALL,trail:MIN_INSTALL,invasive:MIN_INSTALL,stone:MIN_INSTALL,pressure:MIN_PW};
const isJob=k=>k==='mowing'||!!LINE[k];
function mowPrice(size,freq){const V=VISIT[size];if(freq==='once')return {low:r50(V[0]*1.5),high:r50(V[1]*2)};const n=freq==='biweekly'?15:28;return {low:r50(V[0]*n),high:r50(V[1]*n)}}
function jobPrice(k,lines){
  if(k==='mowing')return mowPrice(lawnSize(sum(lines.map(l=>l.n))),(lines.find(l=>l.o.freq)||{o:{}}).o.freq);
  const got=lines.map(LINE[k]),ok=got.filter(Boolean),m=LINE_MIN[k]||0;if(!ok.length)return null;
  return {low:r50(Math.max(m,sum(ok.map(g=>g[0])))),high:r50(Math.max(m,sum(ok.map(g=>g[1])))),part:ok.length<got.length};
}
/* The drawn lines for a job, or one line made from what they typed. */
const FIELDS={fence:['style','height','gates','remove'],trail:['terrain','surface'],deck:['material','height','remove'],invasive:['density']};
function linesOf(k,x){
  if(x.mapped&&x.lines)return x.lines;
  const o={};FIELDS[k].forEach(f=>{if(x[f])o[f]=x[f]});return [{tool:k,n:num(x.size)*(k==='invasive'?43560:1),o}];
}
/* Exact drawn areas when there is a drawing, or the typed size. */
const drawn=x=>x.mapped&&x.areas?x.areas:[num(x.size)];
/* What the form knows about the beds: drawn ones separately, or one typed size. */
function bedPlan(x){
  const areas=x.mapped&&x.areas?x.areas:[num(x.size)],big=areas.filter(a=>a>BED.full);
  return {areas,big:big.length>0,chips:Math.round(sum(big.map(a=>a-BED.full))*BED.chips/10)*10,
    pathFt:x.path!=='yes'?0:x.mapped&&x.pathFt?x.pathFt:sum(big.map(pathFeet))};
}

const tk=n=>{if(window.boxeTrack)window.boxeTrack(n)};
let step=0,sent=false,sending=false,lastPayload=null;
/* Where this visitor came from: ?src=hanger, utm tags from ads, or the site that linked here. */
const SRC=(()=>{let q;try{q=new URLSearchParams(location.search)}catch(e){q=new Map()}
  let ref='';try{ref=document.referrer&&new URL(document.referrer).hostname!==location.hostname?document.referrer:''}catch(e){}
  const v={src:q.get('src')||q.get('utm_source')||'',campaign:q.get('utm_campaign')||'',medium:q.get('utm_medium')||'',referrer:ref,page:location.pathname};
  try{const old=JSON.parse(sessionStorage.getItem('boxe_src')||'null');if(old&&(old.src||old.referrer)&&!v.src&&!v.referrer)return old;sessionStorage.setItem('boxe_src',JSON.stringify(v))}catch(e){}
  return v})();
/* Ready-designed gardens: starting price, name, size. /gardens.html lists the same prices, so change both together. */
const PLANS={curb:[1095,'Curb strip garden','16 by 4 ft strip by the street'],fence:[1335,'Living fence','20 ft berry hedge'],bird:[1495,'Bird kitchen','12 by 7 ft, berries, seeds and a stone bath'],crevice:[1995,'Crevice garden','8 by 5 ft, limestone slabs and tough natives'],spiral:[2195,'Herb spiral','6 ft across, stacked limestone'],downspout:[2245,'Downspout garden','11 by 9 ft bed with a 13 ft stone creek'],arch:[2795,'Edible archway','Two cedar beds with an arch between them']};
let s=blank();
function blank(){return {types:[],picks:[],under:{},open:[],prop:{address:'',city:'Bloomington',zip:'',kind:'',owner:''},det:{},desc:'',access:'',gate:'',photos:[],timing:'',budget:'',costshare:false,yard:null,contact:{name:'',email:'',phone:'',pref:'',heard:''}}}
function d(k){if(!s.det[k])s.det[k]={size:'',surfaces:[]};return s.det[k]}

function radios(path,name,opts,cur,stack){
  return '<div class="choices'+(stack?' stack':'')+'">'+opts.map(o=>{
    const sm=o[2]?'<small>'+esc(o[2])+'</small>':'';
    return '<label class="ch"><input type="radio" name="'+name+'" value="'+esc(o[0])+'" data-p="'+path+'"'+(cur===o[0]?' checked':'')+'><span>'+esc(o[1])+sm+'</span></label>';
  }).join('')+'</div>';
}
function text(id,path,val,attrs){return '<input id="'+id+'" data-p="'+path+'" value="'+esc(val)+'" '+(attrs||'type="text"')+'>'}

/* ---- Project categories (step 1). Each option maps to one of the TYPES keys above, so pricing and the summary are unchanged. ---- */
const OPT={
 lawn:['conversion','Replace lawn with natives','Prairie or meadow instead of mowing'],
 beds:['beds','Native planting beds','New beds, or redo the ones you have'],
 raingarden:['rain','Rain garden','A planted basin that soaks up runoff',['rain','source','unsure']],
 wetspot:['rain','Wet or soggy spot','Standing water, mud or runoff',['rain','source','lowspot']],
 downspout:['rain','Downspouts and grading','Move water away from the house',['rain','source','downspout']],
 creek:['stone','Dry creek bed','A stone channel that carries water',['stone','creek']],
 patio:['stone','Patio or fire circle','Flagstone, pavers, a place for a fire',['stone','patio']],
 wall:['stone','Retaining wall or steps','Hold a slope, add steps or terraces',['stone','wall']],
 deck:['deck','Deck','New deck or a replacement'],
 fence:['fence','Fence','Privacy, garden, deer or livestock'],
 remodel:['remodel','Addition or remodel','Additions, framing, finishing a room'],
 inside:['remodel','Drywall, floors and paint','Inside work, any time of year',['remodel','drywall','floors','paint']],
 roof:['repair','Roof or storm repair','Leaks, re-roofs, tree damage',['repair','roof']],
 repair:['repair','Other repairs','Sheds, siding, stairs, odd jobs'],
 pressure:['pressure','Pressure washing','House, driveway, deck, patio'],
 cleanout:['cleanout','Yard cleanout','Junk, brush and debris hauled off'],
 mowing:['mowing','Mowing and care','Regular lawn service'],
 trail:['trail','Trail building','Woodland paths and trails'],
 invasive:['invasive','Invasive plant removal','Bush honeysuckle and other invaders'],
 coop:['coop','Chicken coop','Predator-proof coop and run, built on site'],
 smallgarden:['smallgarden','Ready-designed garden','Herb spiral, bird kitchen, curb strip and more, with set prices'],
 foodforest:['foodforest','Food forest or garden','Fruit trees, berries and raised beds'],
 homestead:['homestead','Homestead or off-grid build','Cabins, outbuildings, footbridges, land planning'],
 other:['other','Something else','Tell us about it on the next pages']
};
const CATS=[
 {k:'yard',label:'Yard and native plantings',sub:'Lawn swaps, native beds, cleanup and care',img:'hero-native-800.webp',opts:['lawn','beds','smallgarden','foodforest','raingarden','coop','cleanout','mowing']},
 {k:'water',label:'Water and drainage',sub:'Wet yards, rain gardens, dry creek beds',img:'work11-800.webp',opts:['wetspot','raingarden','creek','downspout']},
 {k:'stone',label:'Stone and outdoor living',sub:'Patios, walls, steps, decks and fences',img:'hero1-800.webp',opts:['patio','wall','creek','deck','fence']},
 {k:'build',label:'Building and repair',sub:'Additions, roofs, remodels and repairs',img:'r1-framing-trusses-800.webp',opts:['remodel','inside','roof','deck','fence','repair','pressure']},
 {k:'land',label:'Land and homestead',sub:'Trails, invasives, off-grid and rural builds',img:'t4-bridge-repair-800.webp',opts:['trail','invasive','coop','homestead']}
];
/* Links can open a category: ?cat=water, or these ?src= tags. */
const CAT_FROM_SRC={'hanger-winter':'water','meta-drainage':'water','meta-walls':'stone','meta-patio':'stone','meta-build':'build','meta-inside':'build'};
const CAT_CSS='<style>'+
 '.ec-cats{display:flex;flex-direction:column;gap:10px;margin:16px 0 12px}'+
 '.ec-cat{display:flex;align-items:center;gap:14px;width:100%;text-align:left;background:#FBF8F0;color:#1F241C;border:2px solid #1F241C;border-radius:0;padding:8px 14px 8px 8px;min-height:88px;cursor:pointer;font:inherit;box-shadow:none}'+
 '.ec-cat:hover{background:#F2EDE0}.ec-cat:focus-visible{outline:3px solid #C2491B;outline-offset:2px}'+
 '.ec-cat img{width:104px;height:72px;object-fit:cover;flex-shrink:0;display:block}'+
 '.ec-cat .ec-ct{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}'+
 '.ec-cat .ec-ct b{font-family:"Archivo Narrow",sans-serif;font-weight:700;font-size:22px;line-height:1.1}'+
 '.ec-cat .ec-ct span{font-size:15px;line-height:1.3;color:#4F5246}'+
 '.ec-cat .ec-ct .ec-cn{align-self:flex-start;margin-top:4px;font-style:normal;font-family:"IBM Plex Mono",monospace;font-size:12px;line-height:1.2;background:#2F4A2C;color:#F2EDE0;padding:4px 8px;white-space:nowrap}'+
 '.ec-cat .ec-chev{font-family:"IBM Plex Mono",monospace;font-size:26px;line-height:1;width:22px;text-align:center;flex-shrink:0}'+
 '.ec-cat.open{background:#1F241C;color:#F2EDE0}.ec-cat.open .ec-ct span{color:#D9D4C4}.ec-cat.open .ec-ct .ec-cn{background:#C2491B;color:#FFFFFF}'+
 '.ec-copts{border:2px solid #1F241C;border-top:0;margin-top:-10px;background:#FFFDF6;padding:2px 16px}'+
 '.ec-copt{display:flex;gap:12px;align-items:flex-start;padding:12px 0;border-bottom:1px dashed #8A8C7E;cursor:pointer;border-radius:0}'+
 '.ec-copts .ec-copt:last-child{border-bottom:0}'+
 '.ec-copt input{width:22px;height:22px;margin:1px 0 0;accent-color:#2F4A2C;flex-shrink:0}'+
 '.ec-copt b{display:block;font-size:17px;line-height:1.3}.ec-copt small{display:block;font-size:14px;line-height:1.35;color:#4F5246;margin-top:2px}'+
 '.ec-copt.other{border:1px dashed #8A8C7E;padding:12px 14px;background:transparent}'+
 '.ec-picked{font-family:"IBM Plex Mono",monospace;font-size:14px;line-height:1.5;margin:14px 0 0}'+
 '@media (max-width:560px){.ec-cat{gap:10px;padding:6px 10px 6px 6px;min-height:76px}.ec-cat img{width:76px;height:60px}.ec-cat .ec-ct b{font-size:19px}.ec-cat .ec-ct span{font-size:14px}.ec-copts{padding:2px 12px}}'+
 '</style>';
function syncTypes(){
  const ks=[];s.picks.forEach(id=>{const k=OPT[id]&&OPT[id][0];if(k&&!ks.includes(k))ks.push(k)});
  s.types=ks.sort((a,b)=>TYPES.findIndex(t=>t.k===a)-TYPES.findIndex(t=>t.k===b));
}
function togglePick(id,on){
  const o=OPT[id];if(!o)return;
  if(on&&!s.picks.includes(id)){
    s.picks.push(id);
    /* Pre-check the matching answer on the details step, e.g. Retaining wall -> stone: wall. */
    const pre=o[3];
    if(pre){const x=d(pre[0]);if(pre[1]==='source'){if(!x.source)x.source=pre[2]}else pre.slice(1).forEach(v=>{if(!x.surfaces.includes(v))x.surfaces.push(v)})}
  }
  if(!on)s.picks=s.picks.filter(x=>x!==id);
  syncTypes();
}
/* Some services sit under two headings. Count each pick once, where it was ticked. */
function homeCat(id){const c=s.under[id];return c&&CATS.some(x=>x.k===c&&x.opts.includes(id))?c:(CATS.find(x=>x.opts.includes(id))||{}).k}
function stepProject(){
  const picked=s.picks.map(id=>OPT[id][1]);
  let h=CAT_CSS+(s.yard?'':yardStart())+'<h3>What kind of project?</h3><p class="help">Tap one to see what we do. Pick as many as you need.</p><div class="ec-cats">';
  CATS.forEach(c=>{
    const open=s.open.includes(c.k),n=c.opts.filter(id=>s.picks.includes(id)&&homeCat(id)===c.k).length;
    h+='<button type="button" class="ec-cat'+(open?' open':'')+'" data-cat="'+c.k+'" aria-expanded="'+open+'" aria-controls="cat_'+c.k+'">'+
       '<img src="/images/'+c.img+'" alt="" loading="lazy"><span class="ec-ct"><b>'+esc(c.label)+'</b><span>'+esc(c.sub)+'</span>'+
       (n?'<em class="ec-cn">'+n+' picked</em>':'')+'</span><span class="ec-chev" aria-hidden="true">'+(open?'\u2212':'+')+'</span></button>';
    if(open)h+='<div class="ec-copts" id="cat_'+c.k+'">'+c.opts.map(id=>{const o=OPT[id];
      return '<label class="ec-copt"><input type="checkbox" data-opt="'+id+'"'+(s.picks.includes(id)?' checked':'')+'><span><b>'+esc(o[1])+'</b><small>'+esc(o[2])+'</small></span></label>'}).join('')+'</div>';
  });
  h+='</div><label class="ec-copt other"><input type="checkbox" data-opt="other"'+(s.picks.includes('other')?' checked':'')+'><span><b>Not sure where it fits?</b><small>Pick this and tell us about it on the next pages</small></span></label>';
  h+='<p class="ec-picked" aria-live="polite">'+(picked.length?'Picked: '+esc(picked.join(', ')):'Nothing picked yet.')+'</p>';
  return h;
}
function stepProjectOld(){
  return '<h3>What can we help with?</h3><p class="help">Pick everything that applies.</p><div class="types">'+TYPES.map(t=>
    '<label class="tcard"><input type="checkbox" id="t_'+t.k+'" data-type="'+t.k+'"'+(s.types.includes(t.k)?' checked':'')+'><b>'+esc(t.label)+'</b><span>'+esc(t.sub)+'</span></label>').join('')+'</div>';
}
function stepProperty(){
  const p=s.prop;
  return '<h3>Where is the work?</h3><p class="help">'+(s.yard?'This came from your drawing. Check that it\u2019s right.':'We work across Monroe County and nearby.')+' We use this to price and plan your job, and we don\u2019t sell it.</p>'+soFar()+
   '<div class="fld"><label for="addr">Street address</label>'+text('addr','prop.address',p.address,'type="text" autocomplete="street-address"')+'</div>'+
   '<div class="row"><div class="fld"><label for="city">City</label>'+text('city','prop.city',p.city,'type="text" autocomplete="address-level2"')+'</div>'+
   '<div class="fld"><label for="zip">ZIP <span class="opt">(optional)</span></label>'+text('zip','prop.zip',p.zip,'type="text" inputmode="numeric" autocomplete="postal-code"')+'</div></div>'+
   '<fieldset><legend>What kind of property?</legend>'+radios('prop.kind','pkind',[['home','Home'],['rental','Rental'],['business','Business'],['hoa','HOA or shared land'],['land','Land or acreage']],p.kind)+'</fieldset>'+
   '<fieldset><legend>Are you the owner?</legend>'+radios('prop.owner','powner',[['yes','Yes'],['no','No, I manage it or am asking for someone']],p.owner)+'</fieldset>'
   +accessFields();
}
function accessFields(){
  let h='';
  h+='<fieldset><legend>Can a truck and trailer get within about 50 ft of the work?</legend>'+radios('access','access',[['yes','Yes'],['no','No'],['unsure','Not sure']],s.access)+'</fieldset>';
  h+='<div class="fld"><label for="gate">Gate width, if there is one <span class="opt">(optional)</span></label>'+text('gate','gate',s.gate,'type="text" placeholder="For example: 4 ft"')+'</div>';
  return h;
}
const SIZE_TIP={
 'sq ft':'Pace it off if you can. One long step is about 2.5 ft. A 20 by 30 ft area is 600 sq ft.',
 'linear ft':'A rough guess is fine. Google Maps can measure distance: right-click, then Measure distance.',
 'acres':'An acre is about the size of a football field without the end zones. A guess is fine.'
};
const QUICK={
 conversion:[['1500','Part of a yard','about 1,500 sq ft'],['3000','A whole front yard','about 3,000 sq ft'],['8000','Most of the lot','about 8,000 sq ft']],
 beds:[['50','One small bed','about 50 sq ft'],['200','A few beds','about 200 sq ft'],['500','A big planting area','about 500 sq ft']],
 rain:[['100','Small','about 100 sq ft'],['200','Medium','about 200 sq ft'],['400','Large','about 400 sq ft']],
 fence:[['100','One side of a yard','about 100 ft'],['200','A small backyard','about 200 ft'],['400','A big yard or pasture','about 400 ft']],
 deck:[['120','Small','about 10 by 12 ft'],['250','Medium','about 12 by 20 ft'],['400','Large','about 16 by 25 ft']],
 trail:[['200','Short','about 200 ft'],['500','Medium','about 500 ft'],['1000','Long','about 1,000 ft']],
 invasive:[['0.25','A patch','about a quarter acre'],['0.5','A good chunk','about half an acre'],['1','A lot of it','about an acre'],['2','Woods full of it','2 acres or more']],
 remodel:[['60','A small room','bathroom or laundry, about 60 sq ft'],['200','A large room','kitchen or bedroom, about 200 sq ft'],['600','Several rooms','or a small addition, about 600 sq ft']]
};
const PRICED=['conversion','beds','rain','invasive','trail','deck','fence','remodel'];
function sizeField(k,label){
  const t=T[k],x=d(k),q=QUICK[k]||[];
  return '<div class="fld"><label for="sz_'+k+'">'+esc(label)+(PRICED.includes(k)?' <span class="opt">(gives you a price range right away)</span>':'')+'</label>'+
   (q.length?'<div class="choices stack" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px;margin-bottom:6px">'+q.map(o=>'<button type="button" class="ch" data-fill="'+k+'" data-val="'+o[0]+'" aria-pressed="'+(x.preset&&x.size===o[0])+'"'+(x.preset&&x.size===o[0]?' style="border-color:var(--moss);background:color-mix(in srgb,var(--moss) 14%,var(--panel))"':'')+'><span style="text-align:left">'+esc(o[1])+'<small>'+esc(o[2])+'</small></span></button>').join('')+'</div>':'')+
   text('sz_'+k,'det.'+k+'.size',x.size,'type="text" inputmode="decimal" placeholder="Or type a size in '+t.unit+'"')+
   '<div class="tip">'+SIZE_TIP[t.unit]+'</div>'+(SHOW_BALLPARK?'<p class="jobprice" data-price="'+k+'">'+jobRange(k)+'</p>':'')+'</div>';
}
const SUN=[['full','Full sun','6 or more hours'],['part','Part sun','3 to 6 hours'],['shade','Mostly shade','Under trees']];
const WET=[['dry','Dry'],['average','Average'],['wet','Stays wet after rain']];
const NOW=[['lawn','Lawn'],['weeds','Weeds or overgrown'],['beds','Existing beds'],['bare','Bare soil']];
function jobFields(k){
  const x=d(k),r=(f,o,st)=>radios('det.'+k+'.'+f,k+'_'+f,o,x[f],st);
  let h='<div class="job"><h4>'+esc(T[k].label)+'</h4>';
  if(k==='conversion'||k==='beds'||k==='rain'){
    h+=sizeField(k,k==='conversion'?'About how much lawn?':'About how big?');
    h+='<fieldset><legend>Sun</legend>'+r('sun',SUN)+'</fieldset><fieldset><legend>Soil moisture</legend>'+r('moist',WET)+'</fieldset><fieldset><legend>What is there now?</legend>'+r('now',k==='conversion'?[...NOW,['field','Open field or pasture']]:NOW)+'</fieldset>';
    if(k==='beds')h+='<fieldset><legend>Would you like a wood chip path through it? <span class="opt">(beds over '+BED.full+' sq ft)</span></legend>'+r('path',[['yes','Yes'],['no','No'],['unsure','Not sure']])+'</fieldset>';
    if(k==='rain')h+='<fieldset><legend>Where does the water come from?</legend>'+r('source',[['downspout','A downspout'],['runoff','Runoff from a slope, driveway or street'],['lowspot','A low spot that puddles'],['unsure','Not sure']])+'</fieldset>';
  }else if(k==='invasive'){
    h+=sizeField(k,'About how much area?');
    h+='<fieldset><legend>How thick is it?</legend>'+r('density',[['light','Light','Scattered shrubs, easy to walk through'],['medium','Medium','Patches, some spots hard to walk'],['heavy','Heavy','A wall of brush, you can\'t see far']],true)+'</fieldset>';
  }else if(k==='trail'){
    h+=sizeField(k,'About how long?');
    h+='<fieldset><legend>Ground</legend>'+r('terrain',[['flat','Mostly flat'],['rolling','Rolling'],['steep','Steep hillside']])+'</fieldset><fieldset><legend>Surface</legend>'+r('surface',[['natural','Natural dirt'],['gravel','Gravel'],['unsure','Not sure']])+'</fieldset>';
  }else if(k==='deck'){
    h+=sizeField(k,'About how big?');
    h+='<fieldset><legend>Material</legend>'+r('material',[['pt','Pressure-treated wood'],['composite','Composite'],['unsure','Not sure']])+'</fieldset><fieldset><legend>Height</legend>'+r('height',[['ground','At ground level'],['raised','Raised, needs stairs']])+'</fieldset><fieldset><legend>Is there an old deck to remove?</legend>'+r('remove',[['yes','Yes'],['no','No']])+'</fieldset>';
  }else if(k==='pressure'){
    const SURF=[['house','House siding'],['driveway','Driveway'],['walks','Walks and patio'],['deck','Deck'],['fence','Fence']];
    h+='<fieldset><legend>What needs washing?</legend><div class="choices">'+SURF.map(o=>'<label class="ch"><input type="checkbox" data-multi="det.pressure.surfaces" value="'+o[0]+'"'+(x.surfaces.includes(o[0])?' checked':'')+'><span>'+o[1]+'</span></label>').join('')+'</div></fieldset>';
    h+='<fieldset><legend>How many stories is the house?</legend>'+r('stories',[['1','1'],['2','2'],['3','3']])+'</fieldset>';
    h+='<div class="row"><div class="fld"><label for="pw_dw">Driveway and walks <span class="opt">(sq ft, optional)</span></label>'+text('pw_dw','det.pressure.flat',x.flat||'','type="text" inputmode="decimal" placeholder="A two-car driveway is about 500"')+'</div>'+
       '<div class="fld"><label for="pw_dk">Deck or patio <span class="opt">(sq ft, optional)</span></label>'+text('pw_dk','det.pressure.deckArea',x.deckArea||'','type="text" inputmode="decimal"')+'</div></div>';
  }else if(k==='fence'){
    h+=sizeField(k,'About how long?');
    h+='<fieldset><legend>Style</legend>'+r('style',[['privacy','Privacy'],['shadowbox','Shadowbox'],['picket','Picket'],['rail','Split rail or farm'],['wire','Hog wire, deer or livestock'],['unsure','Not sure']])+'</fieldset>';
    h+='<fieldset><legend>Height</legend>'+r('height',[['4','About 4 ft'],['6','About 6 ft'],['8','8 ft or taller'],['unsure','Not sure']])+'</fieldset>';
    h+='<fieldset><legend>Gates</legend>'+r('gates',[['0','None'],['1','One'],['2','Two or more']])+'</fieldset>';
    h+='<fieldset><legend>Is there an old fence to remove?</legend>'+r('remove',[['yes','Yes'],['no','No']])+'</fieldset>';
  }else if(k==='stone'){
    const W=[['creek','Dry creek bed'],['patio','Patio'],['fire','Fire circle'],['steps','Steps'],['wall','Retaining wall'],['edging','Stone edging']];
    h+='<fieldset><legend>What are you thinking? <span class="opt">(pick any)</span></legend><div class="choices">'+W.map(o=>'<label class="ch"><input type="checkbox" data-multi="det.stone.surfaces" value="'+o[0]+'"'+(x.surfaces.includes(o[0])?' checked':'')+'><span>'+o[1]+'</span></label>').join('')+'</div></fieldset>';
    h+='<fieldset><legend>Rough size</legend>'+r('scale',[['small','Small','A short run or a small pad'],['medium','Medium','About the size of a car'],['large','Large','Bigger than a two-car garage']],true)+'</fieldset>';
  }else if(k==='repair'||k==='remodel'){
    if(k==='remodel')h+=sizeField(k,'About how big is the space?');
    const W=k==='repair'?[['shed','Shed or outbuilding'],['roof','Roof'],['siding','Siding or trim'],['deck','Deck or stairs'],['storm','Storm or tree damage'],['other','Something else']]
      :[['addition','Addition'],['framing','Framing'],['roofing','Roofing'],['drywall','Drywall'],['floors','Floors'],['paint','Painting'],['other','Something else']];
    h+='<fieldset><legend>What kind of work? <span class="opt">(pick any)</span></legend><div class="choices">'+W.map(o=>'<label class="ch"><input type="checkbox" data-multi="det.'+k+'.surfaces" value="'+o[0]+'"'+(x.surfaces.includes(o[0])?' checked':'')+'><span>'+o[1]+'</span></label>').join('')+'</div></fieldset>';
    if(k==='repair')h+='<fieldset><legend>Is anything leaking or unsafe right now?</legend>'+r('urgent',[['yes','Yes, it\'s urgent'],['no','No']])+'</fieldset>';
    else h+='<fieldset><legend>Do you have plans or drawings?</legend>'+r('plans',[['yes','Yes'],['no','No'],['partly','Some sketches']])+'</fieldset>';
  }else if(k==='cleanout'){
    h+='<fieldset><legend>How much is there?</legend>'+r('amount',[['truck','A pickup load','About one truck bed'],['trailer','A trailer load','Fills a 12 ft trailer'],['big','Several loads','A whole yard or outbuilding']],true)+'</fieldset>';
    h+='<fieldset><legend>Mostly</legend>'+r('kind',[['brush','Brush and limbs'],['junk','Junk and furniture'],['debris','Building debris'],['mix','A mix']])+'</fieldset>';
  }else if(k==='coop'){
    h+='<fieldset><legend>Which coop?</legend>'+r('model',[['townie','The Townie','3 to 5 hens. Built for Bloomington city lots'],['walkin','The Walk-In','6 to 9 hens. Ellettsville and small county lots'],['homestead','The Homestead','10 to 25 birds. County lots of 1 acre or more'],['biome','The Biome Run','About 20 hens with rotation cells. County lots of 5/8 acre or more'],['retrofit','Fix the coop I have','Predator audit and retrofit of an existing coop'],['unsure','Not sure yet','We will suggest one for your lot']],true)+'</fieldset>';
    h+='<fieldset><legend>Where is the property?</legend>'+r('where',[['city','Bloomington city limits'],['county','Monroe County, outside town'],['ellettsville','Ellettsville'],['unsure','Not sure']])+'</fieldset>';
    h+='<fieldset><legend>Is there an HOA?</legend>'+r('hoa',[['no','No'],['yes','Yes'],['unsure','Not sure']])+'</fieldset>';
  }else if(k==='smallgarden'){
    h+='<fieldset><legend>Which garden?</legend>'+r('plan',Object.keys(PLANS).map(p=>[p,PLANS[p][1],PLANS[p][2]+'. From '+money(PLANS[p][0])]).concat([['unsure','Not sure yet','We will suggest one for your yard']]),true)+'</fieldset>';
    h+='<fieldset><legend>Sun</legend>'+r('sun',SUN)+'</fieldset>';
    h+='<fieldset><legend>Want the first build deal?</legend>'+r('first',[['yes','Yes, if it is still open','10% off for the first of each garden. We take photos over the first year.'],['no','No thanks','']])+'</fieldset>';
  }else if(k==='foodforest'){
    h+='<fieldset><legend>Which size?</legend>'+r('pkg',[['patio','Patio Guild','A fruit tree guild and a raised bed, about 200 sq ft'],['grove','Backyard Grove','2 guilds, 2 raised beds and a berry hedge, about 800 sq ft'],['fulllot','Full Lot Forest','Front and back of a city lot, about 2,000 sq ft'],['homestead','Homestead Food Forest','A quarter acre or more, planted over 3 years'],['unsure','Not sure yet','We will suggest a layout for your yard']],true)+'</fieldset>';
    h+='<fieldset><legend>Sun</legend>'+r('sun',SUN)+'</fieldset>';
    h+='<fieldset><legend>Black walnut trees in or next to the yard?</legend>'+r('walnut',[['no','No'],['yes','Yes'],['unsure','Not sure']])+'</fieldset>';
    h+='<fieldset><legend>Was the house built before 1978?</legend>'+r('pre1978',[['no','No'],['yes','Yes'],['unsure','Not sure']])+'</fieldset>';
  }else if(k==='mowing'){
    h+='<fieldset><legend>Lawn size</legend>'+r('lawn',[['small','Small','A city lot'],['medium','Medium','Up to about half an acre'],['large','Large','An acre or more']],true)+'</fieldset>';
    h+='<fieldset><legend>How often?</legend>'+r('freq',[['weekly','Weekly'],['biweekly','Every two weeks'],['once','Just once']])+'</fieldset>';
  }else{
    h+='<p class="help">Describe it in the box below: how big it is, what\'s there now, and what you want it to be.</p>';
  }
  return h+'</div>';
}
/* Draw my yard: an optional map (yard-map.js, loaded on the first tap). Drawn sizes fill in the matching questions. */
const TOOL_TYPE={lawn:'conversion',bed:'beds',wet:'rain',food:'foodforest',stone:'stone',creek:'stone',wall:'stone',deck:'deck',fence:'fence',trail:'trail',brush:'invasive',drive:'pressure',washdeck:'pressure',mow:'mowing',build:'remodel',coop:'coop'};
/* What to tick on the first step when somebody draws one of these. */
const TOOL_PICK={lawn:'lawn',bed:'beds',wet:'wetspot',food:'foodforest',stone:'patio',creek:'creek',wall:'wall',deck:'deck',fence:'fence',trail:'trail',brush:'invasive',drive:'pressure',washdeck:'pressure',mow:'mowing',build:'remodel',coop:'coop'};
function toolsFor(k){
  const all=Object.keys(TOOL_TYPE).filter(t=>TOOL_TYPE[t]===k);
  if(k==='stone'){const p=all.filter(t=>s.picks.includes(TOOL_PICK[t]));return p.length?p:all}
  if(k==='remodel')return s.picks.includes('remodel')?all:[];
  return all;
}
let yardErr='',yardBusy=false;
const yardTools=()=>{
  const t=s.types.flatMap(toolsFor),drawn=s.yard?s.yard.shapes.map(x=>x.tool):[],last=['other','tree'];
  return [...new Set([...t,...(t.length?[]:s.types.length?['lawn','bed']:['lawn','bed','wet','food','stone','fence','trail']),...drawn].filter(x=>!last.includes(x))),...last];
};
const yardFits=()=>s.types.some(k=>toolsFor(k).length);
/* On the first step: start from the map instead of the list. */
function yardStart(){
  return '<div class="yardbox"><h4>Rather draw it?</h4><p class="help">Find your home on an aerial photo, outline what you\u2019d like to change, and see rough prices as you go.</p>'+
    '<button type="button" class="btn sm" id="yardOpen"'+(yardBusy?' disabled':'')+'>'+(yardBusy?'One moment\u2026':'Draw my yard')+'</button>'+(yardErr?'<p class="help" role="alert">'+esc(yardErr)+'</p>':'')+'</div>';
}
function yardBox(){
  if(!s.yard&&!yardFits())return '';
  const y=s.yard;
  return '<div class="job yardbox"><h4>'+(y?'Your yard drawing':'Draw it on a photo of your yard')+' <span class="opt">(optional)</span></h4>'+
    (y?(y.url?'<img src="'+y.url+'" alt="Your drawing on an aerial photo">':'<p class="help">'+esc(y.text)+'</p>')+'<p class="help">'+(y.address===s.prop.address?'We have your drawing. The sizes are filled in below, and you can still change them.':'You changed the address after drawing this. If it\u2019s the wrong place, remove it and draw again.')+'</p>'
      :'<p class="help">Find your home on an aerial photo and draw the job on it. You\u2019ll see sizes and rough prices as you go.</p>')+
    '<button type="button" class="btn sm'+(y?' ghost':'')+'" id="yardOpen"'+(yardBusy?' disabled':'')+'>'+(yardBusy?'One moment\u2026':y?'Change the drawing':'Draw my yard')+'</button>'+
    (y?' <button type="button" class="btn sm ghost" id="yardDrop">Remove it</button>':'')+
    (yardErr?'<p class="help" role="alert">'+esc(yardErr)+'</p>':'')+'</div>';
}
let yardLoad=null;
function loadYardMap(){
  const js=u=>new Promise((ok,no)=>{const e=document.createElement('script');e.src=u;e.onload=ok;e.onerror=no;document.head.appendChild(e)});
  const css=u=>new Promise((ok,no)=>{const e=document.createElement('link');e.rel='stylesheet';e.href=u;e.onload=ok;e.onerror=no;document.head.appendChild(e)});
  if(!yardLoad)yardLoad=Promise.all([css('/vendor/leaflet.css'),css('/yard-map.css'),js('/vendor/leaflet.js')]).then(()=>Promise.all([js('/yard-map.js'),js('/yard-ground.js')])).catch(e=>{yardLoad=null;throw e});
  return yardLoad;
}
async function openYard(water,saved){
  yardErr='';yardBusy=true;render();
  try{await loadYardMap()}catch(e){yardBusy=false;yardErr='The map didn\u2019t load. Try again, or fill in the form instead.';render();return}
  yardBusy=false;
  const from=saved?window.BoxeYard.fromLink(saved):null;
  if(saved&&!from)yardErr='That link didn\u2019t open. It may have been cut short. Try copying the whole thing, or start a new drawing.';
  if(from&&from.place){s.prop.address=from.place.address;if(from.place.city)s.prop.city=from.place.city}
  render();if(saved&&!from)return;tk(from?'yard-link-open':'yard-map-open');
  window.BoxeYard.open({address:s.prop.address,city:s.prop.city,tools:yardTools(),more:Object.keys(TOOL_TYPE),price:ratePrice,typeOf:t=>TOOL_TYPE[t]||null,isJob,job:jobPrice,water:!!water,perVisit:l=>VISIT[lawnSize(l.n)].map(money).join(' to '),bigBed:BED.full,meadowOver:MEADOW_OVER,bigField:FIELD.acre/4,pathFeet,start:from?from.shapes:s.yard&&s.yard.shapes,lot:from?null:s.yard&&s.yard.lot,place:from?from.place:null,track:tk,onSave:useYard});
}
/* Take sizes that came from a drawing back out. A size the customer typed over stays. */
function clearYardSizes(){
  Object.values(s.det).forEach(x=>{
    if(x.auto)Object.keys(x.auto).forEach(f=>{if(x[f]===x.auto[f])x[f]=''});
    if(x.ticked)x.surfaces=x.surfaces.filter(v=>!x.ticked.includes(v));
    delete x.auto;delete x.ticked;delete x.lines;
  });
  const ff=s.det.foodforest;if(ff&&ff.pkgAuto){if(ff.pkg===ff.pkgAuto)ff.pkg='';delete ff.pkgAuto}Object.keys(s.det).forEach(k=>{const x=s.det[k];if(x.mapped){x.size='';x.mapped=false}if(x.pathFt)x.path='';if(x.field&&x.now==='field')x.now='';delete x.areas;delete x.sunny;delete x.pathFt;delete x.field})}
/* Picking a garden can change what the project is: a pollinator garden drawn on the lawn is a planting bed. */
const GARDEN_PICK={conversion:'lawn',beds:'beds',rain:'raingarden',foodforest:'foodforest'};
function dropYard(){if(s.yard){
  s.yard.added.forEach(id=>togglePick(id,false));s.yard.removed.forEach(id=>togglePick(id,true));
  URL.revokeObjectURL(s.yard.url);s.photos=s.photos.filter(p=>!p.yard)}s.yard=null}
async function useYard(shapes,extra){
  const Y=window.BoxeYard,lot=extra&&extra.lot||null,place=extra&&extra.place;
  /* Started from the map, or searched a different house there: use the address it found. */
  if(place&&(place.typed||!s.prop.address.trim())){s.prop.address=place.address;if(place.city)s.prop.city=place.city}
  yardErr='';yardBusy=true;render();
  await Y.allGround(shapes);
  let blob=null;try{blob=await Y.picture(shapes,[s.prop.address.trim(),s.prop.city.trim()].filter(Boolean).join(', '),lot)}catch(e){}
  yardBusy=false;dropYard();clearYardSizes();
  const fromMap=!s.types.length;
  const tot={},areas={},styles={},paths={ft:0,field:0,sunny:[]},added=[],removed=[],drawnAs={};
  const lines={};
  shapes.forEach(x=>{
    const own=TOOL_TYPE[x.tool],k=x.g?Y.GARDENS[x.g].type:own;if(own)drawnAs[own]=1;if(!k)return;
    /* Something new drawn on the map: tick it on the first step too. */
    if(!x.g&&!s.types.includes(k)){togglePick(TOOL_PICK[x.tool],true);added.push(TOOL_PICK[x.tool])}
    if(isJob(k))(lines[k]=lines[k]||[]).push({tool:x.tool,n:Math.round(Y.measure(x)),o:{...x.o},steep:x.e&&!x.e.none?x.e.steep:undefined,e:x.e});
    const sq=Y.measure(x);tot[k]=(tot[k]||0)+sq;(areas[k]=areas[k]||[]).push(sq);if(x.path&&k==='beds')paths.ft+=pathFeet(sq);if(x.field&&k==='conversion')paths.field+=sq;if(k==='beds'&&x.g!=='shade')paths.sunny.push(sq);
    if(x.g){(styles[k]=styles[k]||[]).push(Y.GARDENS[x.g].label+' ('+Y.sizeText(x)+')');if(!s.types.includes(k)){togglePick(GARDEN_PICK[k],true);added.push(GARDEN_PICK[k])}}
  });
  if(!s.types.length){togglePick('other',true);added.push('other')}
  ['conversion','beds'].forEach(k=>{const id=GARDEN_PICK[k];if(!fromMap&&drawnAs[k]&&!tot[k]&&!num(d(k).size)&&s.picks.includes(id)){togglePick(id,false);removed.push(id)}});
  s.types.forEach(k=>{
    const v=tot[k];if(!v||!T[k].unit)return;
    const x=d(k);x.size=String(T[k].unit==='acres'?Math.max(.01,Math.round(v/435.6)/100):Math.max(1,Math.round(v)));x.preset=false;x.mapped=true;
    if(k==='conversion'&&paths.field){x.field=paths.field;if(paths.field>=v-1)x.now='field'}
    if(k==='rain'||k==='conversion')x.areas=areas[k];
    if(k==='beds'){x.areas=areas[k];x.sunny=paths.sunny;if(paths.ft){x.path='yes';x.pathFt=paths.ft}}
  });
  Object.keys(lines).forEach(k=>{
    const x=d(k),L1=lines[k],auto=x.auto={},same=f=>{const v=[...new Set(L1.map(l=>l.o[f]||''))];return v.length===1?v[0]:''};
    const fill=(f,v)=>{if(v&&!x[f]){x[f]=v;auto[f]=v}},tick=v=>{if(!x.surfaces.includes(v)){x.surfaces.push(v);(x.ticked=x.ticked||[]).push(v)}};
    /* What they chose on the map wins over an earlier answer in the form. */
    (FIELDS[k]||[]).forEach(f=>{const v=same(f);if(v){x[f]=v;auto[f]=v}});
    if(FIELDS[k]||k==='stone')x.lines=L1;
    if(k==='trail'&&!x.terrain){const e=L1.map(l=>l.e).filter(e=>e&&!e.none),n=sum(L1.map(l=>l.n));if(e.length)fill('terrain',sum(L1.map(l=>l.n*(l.steep||0)))/n>=.5?'steep':sum(e.map(v=>v.hill))/e.length>=.08?'rolling':'flat')}
    if(k==='stone')L1.forEach(l=>tick(stoneKind(l)));
    /* Ticking Patio or fire circle assumes a patio. If they only drew a fire circle, drop the patio. */
    if(k==='stone'&&L1.some(l=>l.o.kind==='fire')&&!L1.some(l=>l.tool==='stone'&&l.o.kind!=='fire'))x.surfaces=x.surfaces.filter(v=>v!=='patio');
    if(k==='remodel')tick('addition');
    if(k==='mowing'){x.lawn=auto.lawn=lawnSize(sum(L1.map(l=>l.n)));const f=(L1.find(l=>l.o.freq)||{o:{}}).o.freq;if(f)x.freq=auto.freq=f}
    if(k==='pressure'){[['drive','flat','driveway'],['washdeck','deckArea','deck']].forEach(([t,f,v])=>{const n=sum(L1.filter(l=>l.tool===t).map(l=>l.n));if(n){x[f]=auto[f]=String(n);tick(v)}})}
  });
  if(tot.foodforest){const x=d('foodforest');if(!x.pkg){x.pkg=foodPkg(tot.foodforest);x.pkgAuto=x.pkg}}
  const file=blob&&new File([blob],'yard-drawing.jpg',{type:'image/jpeg'}),url=blob?URL.createObjectURL(blob):'';
  s.yard={shapes,lot,styles,added,removed,address:s.prop.address,text:Y.describe(shapes),data:Y.data(shapes),ground:shapes.map((x,i)=>[i+1,Y.groundText(x)]).filter(x=>x[1]).map(x=>x[0]+' '+x[1]).join('; '),url};
  if(file)s.photos.unshift({name:file.name,size:file.size,type:file.type,caption:'Yard drawing by the customer',file,url,yard:true});
  tk('yard-map-saved');
  if(step===0)step=1;
  render();
  const b=document.querySelector('.yardbox');if(b)b.scrollIntoView({block:'start'});else $('#prog').scrollIntoView({block:'start'});
}
function stepDetails(){
  let h='<h3>Tell us more</h3><p class="help">Your price range is at the bottom and changes as you answer. A rough size is enough to get one, so skip anything you don\u2019t know.</p>';
  h+=yardBox();
  h+=s.types.map(jobFields).join('');
  h+=SHOW_BALLPARK?'<div id="priceNow" class="pricenow" aria-live="polite">'+priceNow()+'</div>':'';
  h+='<div class="job"><h4>Anything else</h4>';
  h+='<div class="fld"><label for="desc">What do you have in mind?</label><textarea id="desc" data-p="desc" placeholder="For example: we want the front yard to be all natives, with a path to the porch. Keep the backyard lawn for the dog.">'+esc(s.desc)+'</textarea></div>';
  h+='</div>';
  return h;
}
function stepPhotos(){
  let h=soFar()+'<h3>Add photos</h3><p class="help">Photos let us price most jobs without a first visit. Take a few wide shots of the whole area, then closer shots of problem spots and the way in for equipment.</p>';
  h+='<div class="drop" id="drop"><label class="btn sm pick" for="photoIn">Choose photos</label><input id="photoIn" type="file" accept="image/*" multiple hidden><div>or drag them here. Up to 10.</div></div>';
  h+='<div class="phs">'+s.photos.map((p,i)=>'<div class="pv"><img src="'+p.url+'" alt="'+esc(p.caption||p.name)+'"><input id="cap_'+i+'" data-cap="'+i+'" value="'+esc(p.caption)+'" placeholder="What is this?" aria-label="Caption for photo '+(i+1)+'"><button type="button" data-rm="'+i+'">Remove</button></div>').join('')+'</div>'+(sending?'<p class="help" role="status">Uploading selected photos securely to the project folder, then sending your request. Leave this page open.</p>':'');
  if(!s.photos.some(p=>!p.yard))h+='<p class="help" style="margin-top:10px">No photos yet. You can skip this, but we may need to visit before we can price the job.</p>';
  return h;
}
function stepContact(){
  const c=s.contact;
  let h=soFar()+'<h3>Timing and how to reach you</h3>';
  h+='<fieldset><legend>When would you like this done?</legend>'+radios('timing','timing',[['asap','As soon as possible'],['season','This season'],['spring','Next spring'],['flexible','Flexible']],s.timing)+'</fieldset>';
  h+='<fieldset><legend>Rough budget <span class="opt">(optional)</span></legend>'+radios('budget','budget',[['u1','Under $1,000'],['1-3','$1,000 to $3,000'],['3-7','$3,000 to $7,500'],['7-15','$7,500 to $15,000'],['15+','Over $15,000'],['unsure','Not sure yet']],s.budget)+'</fieldset>';
  if(s.types.some(k=>['conversion','beds','rain','invasive'].includes(k)))
    h+='<label class="ch" style="margin-bottom:16px;border-radius:6px"><input type="checkbox" id="cs" data-bool="costshare"'+(s.costshare?' checked':'')+'><span>I would like to hear about cost-share programs that can help pay for native plantings and invasive removal</span></label>';
  h+='<div class="fld"><label for="cname">Your name</label>'+text('cname','contact.name',c.name,'type="text" autocomplete="name"')+'</div>';
  h+='<div class="row"><div class="fld"><label for="cemail">Email</label>'+text('cemail','contact.email',c.email,'type="email" autocomplete="email"')+'</div><div class="fld"><label for="cphone">Phone</label>'+text('cphone','contact.phone',c.phone,'type="tel" autocomplete="tel"')+'</div></div>';
  h+='<p class="tip" style="margin:-8px 0 12px">An email or a phone number is enough. Both is better.</p>';
  h+='<fieldset><legend>Best way to reach you</legend>'+radios('contact.pref','pref',[['email','Email'],['call','Call'],['text','Text']],c.pref)+'</fieldset>';
  h+='<div class="fld"><label for="heard">How did you hear about us? <span class="opt">(optional)</span></label>'+text('heard','contact.heard',c.heard)+'</div>';
  return h;
}

function ballpark(){
  const B=s.budget;
  return s.types.map(k=>{
    const x=d(k),sz=num(x.size),t=T[k],pick=x.surfaces||[];
    let lo=0,hi=0,note='';
    const per=(a,b,min,unit)=>{lo=Math.max(min,sz*a);hi=Math.max(min,sz*b);note=fmt(sz)+' '+unit};
    const add=(a,b)=>{lo+=a;hi+=b};
    if(k==='conversion'&&sz){const f=Math.min(sz,fieldSq(x)),r=ratePrice('conversion',drawn(x),0,f>=sz-1?sum(drawn(x)):f);if(r){lo=r.low;hi=r.high}note=(sz>=FIELD.acre/2?fmt(sz/FIELD.acre)+' acres':fmt(sz)+' sq ft')+(f>=sz-1?' of open field, prepped and seeded with natives':f?', part lawn and part open field, seeded with natives':', with the old lawn killed off and native seed')+(f>=sz-1?'. Mowing to keep weeds down in the first two years is extra.':!r?'':'. Care in years 2 and 3 adds about $0.08 to $0.15 per sq ft a year.')+(sz<=MEADOW_OVER&&!f?' Smaller areas sometimes work better as planted beds; we will suggest the best fit.':'')}
    else if(k==='beds'&&sz){
      const b=bedPlan(x),r=ratePrice('beds',b.areas,b.pathFt);if(r){lo=r.low;hi=r.high}
      note=fmt(sz)+' sq ft with plants and mulch'+(b.big?'. Plants sit a bit farther apart in bigger beds, with wood chips where you walk':'')+(b.pathFt?'. Includes about '+b.pathFt+' ft of wood chip path':'');
      const big=(x.mapped&&x.sunny?x.sunny:x.mapped&&x.areas?[]:b.areas).filter(a=>a>MEADOW_OVER);
      if(big.length&&r&&x.sun!=='shade'){const m=ratePrice('conversion',[sum(big)]);if(m)note+='. A seeded meadow would run about '+money(m.low)+' to '+money(m.high)+(b.areas.length>1?' for the biggest part':'')+', if the spot gets sun'}
    }
    else if(k==='rain'&&sz&&ratePrice('rain',drawn(x))){const r=ratePrice('rain',drawn(x));lo=r.low;hi=r.high;note=fmt(sz)+' sq ft';if(x.source==='runoff'||x.source==='lowspot')note+='. Grading or an overflow path can add to this; we check the slope from survey data before we price it.'}
    else if(k==='invasive'&&sz&&jobPrice(k,linesOf(k,x))){const p=jobPrice(k,linesOf(k,x));lo=p.low;hi=p.high;note=fmt(sz)+(sz===1?' acre':' acres')+(x.density?', '+x.density:'. That covers light to heavy. Tell us how thick it is to narrow it down')}
    else if(k==='trail'&&sz){
      const L1=linesOf(k,x),p=jobPrice(k,L1),st=Math.round(sum(L1.map(l=>l.n*(l.steep!==undefined?l.steep:l.o.terrain==='steep'?1:0))));lo=p.low;hi=p.high;
      note=fmt(sz)+' ft of trail'+(st>=sz*.95?', hand-built on a slope':st>=sz*.05?', about '+fmt(st)+' ft of it hand-built on a slope':'')+(x.surface==='gravel'?', with gravel':'');
    }
    else if(k==='deck'&&sz){const p=jobPrice(k,linesOf(k,x));lo=p.low;hi=p.high;note=fmt(sz)+' sq ft'+(x.height==='raised'?', raised with stairs':'')+(x.remove==='yes'?', old deck removed':'')+'. Railing is priced after we see photos.'}
    else if(k==='pressure'&&pick.length){
      const parts=[];
      if(pick.includes('house')){const H={'1':[300,500],'2':[450,800],'3':[650,1100]}[x.stories||'2'];add(H[0],H[1]);parts.push('house')}
      if(pick.includes('driveway')||pick.includes('walks')){const f=num(x.flat);if(f)add(f*0.30,f*0.45);else add(150,350);parts.push('driveway and walks')}
      if(pick.includes('deck')){const f=num(x.deckArea);if(f)add(f*0.40,f*0.60);else add(150,350);parts.push('deck')}
      if(pick.includes('fence')){add(150,450);parts.push('fence')}
      if(lo){lo=Math.max(MIN_PW,lo);hi=Math.max(MIN_PW,hi)}
      note=parts.join(', ');
    }
    else if(k==='fence'&&sz){
      const p=jobPrice(k,linesOf(k,x)),g=num(x.gates);lo=p.low;hi=p.high;
      note=fmt(sz)+' ft of '+(x.style&&x.style!=='unsure'?({privacy:'privacy',shadowbox:'shadowbox',picket:'picket',rail:'split rail or farm',wire:'wire'}[x.style])+' ':'')+'fence'+(g?', '+(g>1?'2 or more gates':'1 gate'):'')+(x.remove==='yes'?', old fence removed':'');
    }
    else if(k==='stone'&&(pick.length||x.scale)){
      const sc=x.scale||'medium';
      const P={creek:{small:[1200,2500],medium:[2500,5000],large:[5000,10000]},
               patio:{small:[1500,3000],medium:[3000,6000],large:[8000,16000]},
               fire:{small:[800,1500],medium:[1500,3000],large:[3000,6000]},
               steps:{small:[900,2000],medium:[2000,4500],large:[4500,9000]},
               wall:{small:[2000,4000],medium:[5000,10000],large:[12000,25000]},
               edging:{small:[720,1200],medium:[1200,2500],large:[2500,5000]}};
      const N={creek:'dry creek bed',patio:'patio',fire:'fire circle',steps:'steps',wall:'retaining wall',edging:'stone edging'};
      /* Drawn pieces are priced by their real size. Anything only ticked in the form uses the rough size. */
      const kind=stoneKind,dl=(x.lines||[]).filter(l=>pick.includes(kind(l))),dk=[...new Set(dl.map(kind))];
      const items=(pick.length?pick:['creek']).filter(p=>!dk.includes(p));
      items.forEach(p=>{const r=P[p]&&P[p][sc];if(r)add(r[0],r[1])});
      if(items.length>1){lo*=0.9;hi*=0.9}
      const dp=dl.length?jobPrice(k,dl):null;if(dp){lo+=dp.low;hi+=dp.high}
      if(items.length||dp){lo=Math.max(MIN_INSTALL,lo);hi=Math.max(MIN_INSTALL,hi)}
      note=dl.map(l=>fmt(l.n)+(l.tool==='stone'?' sq ft ':' ft ')+(l.o.kind==='flag'?'flagstone ':'')+N[kind(l)]).concat(items.map(p=>sc+' '+N[p])).join(', ')+(dp&&dp.part||dl.length&&!dp?'. The tall wall is priced separately':'')+(pick.includes('creek')||pick.includes('wall')?'. We check the slope and drainage from survey data before the final price.':'');
    }
    else if(k==='cleanout'&&x.amount){
      const R={truck:[250,500],trailer:[800,1300],big:[1500,4000]}[x.amount];add(R[0],R[1]);
      if(x.kind==='debris'||x.kind==='mix'){lo*=1.15;hi*=1.25}
      note={truck:'about a pickup load',trailer:'about a trailer load',big:'several loads'}[x.amount]+(x.kind?', '+({brush:'brush and limbs',junk:'junk and furniture',debris:'building debris',mix:'a mix'}[x.kind]):'')+'. Includes hauling and dump fees.';
    }
    else if(k==='mowing'&&x.lawn){
      const V=VISIT[x.lawn],m=mowPrice(x.lawn,x.freq);lo=m.low;hi=m.high;
      if(x.freq==='once'){note='one-time mow, '+x.lawn+' lawn. Overgrown grass can run higher.'}
      else{const n=x.freq==='biweekly'?15:28;note=money(V[0])+' to '+money(V[1])+' a visit, about '+n+(x.freq==='biweekly'?' every-other-week':' weekly')+' visits April through October'}
    }
    else if(k==='coop'&&x.model&&x.model!=='unsure'){
      const C={townie:[4295,'The Townie'],walkin:[7495,'The Walk-In'],homestead:[13795,'The Homestead'],biome:[27395,'The Biome Run']}[x.model];
      if(x.model==='retrofit'){add(150,250);note='predator audit and retrofit of your existing coop. Bigger fixes are priced on site.'}
      else{add(C[0],C[0]*1.2);note=C[1]+', installed and ready for birds. Siting work like grading, clearing, a long haul or screening can cost extra; we pick the spot on your lot first.'}
    }
    else if(k==='smallgarden'&&PLANS[x.plan]){
      const G=PLANS[x.plan];add(G[0],G[0]*1.25);note=G[1]+', '+G[2].charAt(0).toLowerCase()+G[2].slice(1)+', installed and planted. Slopes, long hauls, tight access or a bigger size can cost extra.'+(x.first==='yes'?' If nobody has bought this one yet, 10% comes off your written estimate.':'');
    }
    else if(k==='foodforest'&&x.pkg&&FOOD[x.pkg]){
      const F=FOOD[x.pkg];
      add(F[0],F[1]);note=F[2]+'. A general range: slopes, poor soil, tree removal, deer fencing or hard access can cost extra.';
    }
    else if(k==='repair'&&pick.length){
      const R={shed:[500,3000],roof:[500,3500],siding:[400,2000],deck:[500,2500],storm:[500,3000],other:[300,1500]};
      pick.forEach(p=>{const r=R[p];if(r)add(r[0],r[1])});
      lo=Math.max(300,lo);hi=Math.max(lo*2,hi);
      note='typical range for '+pick.length+(pick.length>1?' repairs':' repair')+' like this. Photos narrow it down a lot.';
    }
    else if(k==='remodel'&&(sz||pick.length)){
      const area=sz||150;
      /* per sq ft of floor low, high, then the smallest job of that kind low, high */
      const R={addition:[160,275,20000,45000],framing:[15,30,800,2000],roofing:[11,18,1500,4000],drywall:[8,14,1000,2000],
               floors:[8,18,800,2000],paint:[3,6,400,900],other:[10,30,1000,3000]};
      const items=pick.length?pick:['other'];
      items.forEach(p=>{const r=R[p];if(r)add(Math.max(r[2],area*r[0]),Math.max(r[3],area*r[1]))});
      note=(sz?fmt(sz)+' sq ft of floor':'a typical room')+', '+items.map(p=>({addition:'addition',framing:'framing',roofing:'roofing',drywall:'drywall',floors:'floors',paint:'painting',other:'other work'}[p])).join(', ')+'. Fixtures, permits and surprises behind the walls are extra.';
    }
    const fallback=k==='homestead'?'Homestead projects vary too much to range from a form. We will call you to talk it through, usually within two business days.'
      :k==='other'?'We will send a range after reading your description, usually within two business days.'
      :(k==='beds'||k==='rain')&&sz>HAND_MAX?'That is a lot of ground to plant by hand, so we will price it with you. A seeded meadow covers this much space for far less.'
      :k==='conversion'&&sz>LAWN_MAX?'At this size we work with tractors and price it by the acre, which costs a lot less per sq ft than a small yard. We\u2019ll price it with you.'
      :k==='smallgarden'?'These run from about $1,100 to $2,800. We will suggest one after we look over your yard.'
      :k==='foodforest'?'Packages start around $2,400. We will suggest a size and a price after we look over your yard.'
      :'We will price this one after we look over your answers and photos.';
    const byHand=(k==='beds'||k==='rain')&&sz>HAND_MAX||k==='conversion'&&sz>LAWN_MAX;
    return {type:k,label:t.label,big:!lo&&byHand,low:lo?r50(lo):null,high:hi?r50(hi):null,note:lo?note.replace(/([^.])$/,'$1.'):fallback};
  });
}
/* The range shown while they fill in the details, before any address or name. */
let priceSeen=false;
function priceNow(){
  const bp=ballpark();
  if(!bp.some(r=>r.low)){
    const big=bp.find(r=>r.big);
    if(big)return '<div class="bp"><div class="h">Let\u2019s talk</div><p class="wait">'+big.note+'</p></div>';
    const wait=s.types.some(k=>k!=='other'&&k!=='homestead');
    return '<div class="bp"><div class="h">Your price range</div><p class="wait">'+(wait?'Pick a rough size above and it shows up here.':'We\u2019ll price this one with you. Tell us about it below.')+'</p></div>';
  }
  if(!priceSeen){priceSeen=true;tk('estimate-price-shown')}
  return bpHTML(bp).split('We will price this one after we look over your answers and photos.').join('Answer the questions above to see a range.');
}
function soFar(){
  const pr=SHOW_BALLPARK?ballpark().filter(r=>r.low):[];if(!pr.length)return '';
  return '<p class="sofar">Your range so far: <b>'+span(sum(pr.map(r=>r.low)),sum(pr.map(r=>r.high)))+'</b></p>';
}
const span=(lo,hi)=>lo===hi?'about '+money(lo):money(lo)+' to '+money(hi);
function jobRange(k){const b=ballpark().find(r=>r.type===k);return b&&b.low?(b.low===b.high?'About <b>'+money(b.low):'Roughly <b>'+span(b.low,b.high))+'</b>':''}
function refreshPrice(){document.querySelectorAll('[data-price]').forEach(e=>{e.innerHTML=jobRange(e.dataset.price)});const b=$('#priceNow');if(b){const h=priceNow();if(b.innerHTML!==h)b.innerHTML=h}}

/* Keep the answers in this tab, so a reload doesn't wipe them. Photos, drawings and contact details are not kept. */
const DRAFT='boxe_form';let backNote='';
function keep(){try{if(sent)sessionStorage.removeItem(DRAFT);else if(s.types.length)sessionStorage.setItem(DRAFT,JSON.stringify({step,s:{...s,photos:[],yard:null,contact:undefined},lost:!!(s.yard||s.photos.length)}));else sessionStorage.removeItem(DRAFT)}catch(e){}}
function restore(){
  try{
    const q=new URLSearchParams(location.search),nav=(performance.getEntriesByType('navigation')[0]||{}).type;
    /* A link that opens a certain project or the map starts fresh, unless the page was reloaded. */
    if(/^#yard=/.test(location.hash)||(nav!=='reload'&&nav!=='back_forward'&&['type','cat','draw','pick'].some(k=>q.has(k))))return false;
    const o=JSON.parse(sessionStorage.getItem(DRAFT)||'null');if(!o||!o.s||!Array.isArray(o.s.types)||!o.s.types.length)return false;
    const b=blank();s={...b,...o.s,prop:{...b.prop,...o.s.prop},photos:[],yard:null,contact:b.contact};
    s.types=s.types.filter(k=>T[k]);s.picks=(s.picks||[]).filter(id=>OPT[id]);if(!s.types.length){s=blank();return false}
    step=Math.min(4,Math.max(0,o.step|0));
    backNote='Your answers are still here.'+(o.lost?' Photos and drawings need to be added again.':'');return true;
  }catch(e){s=blank();step=0;return false}
}
function payload(){
  const bp=ballpark();
  return {
    submitted_at:new Date().toISOString(),source:'BOXE Gardens website',
    projects:s.types.map(k=>{const x=d(k),out={type:k,label:T[k].label,estimator_type:T[k].est};
      const ans={};Object.keys(x).forEach(f=>{if(f!=='size'&&f!=='surfaces'&&f!=='preset'&&f!=='mapped'&&f!=='areas'&&f!=='sunny'&&f!=='field'&&f!=='pkgAuto'&&f!=='lines'&&f!=='auto'&&f!=='ticked'&&f!=='pathFt'&&x[f]!=='')ans[f]=x[f]});if(x.preset&&num(x.size)>0)ans.size_from='quick pick, rough';if(x.mapped&&num(x.size)>0)ans.size_from='drawn on the aerial map';if(s.yard&&s.yard.styles[k])ans.garden_picked=s.yard.styles[k].join(', ');
      if(k==='beds'&&num(x.size)>0){const b=bedPlan(x);if(b.big)ans.wood_chips='about '+fmt(b.chips)+' sq ft of walking space';if(b.pathFt)ans.path='yes, about '+b.pathFt+' ft of wood chips, 3 ft wide'}
      if(k==='conversion'&&num(x.size)>0&&fieldSq(x))ans.open_field=fmt(Math.round(Math.min(num(x.size),fieldSq(x))))+' sq ft';
      if(x.surfaces.length)ans[k==='pressure'?'surfaces':'picked']=x.surfaces.slice();
      if(T[k].unit)out.size=num(x.size)>0?{value:num(x.size),unit:T[k].unit}:null;
      out.answers=ans;const b=bp.find(r=>r.type===k);out.ballpark=b&&b.low?{low:b.low,high:b.high,note:b.note}:null;return out}),
    property:{address:s.prop.address.trim(),city:s.prop.city.trim(),zip:s.prop.zip.trim(),property_type:s.prop.kind||null,is_owner:s.prop.owner||null,truck_access:s.access||null,gate_width:s.gate.trim()||null},
    picked:s.picks.map(id=>OPT[id][1]),description:s.desc.trim(),yard:s.yard?{text:s.yard.text,data:s.yard.data,ground:s.yard.ground,lot:s.yard.lot}:null,timing:s.timing||null,budget:s.budget||null,cost_share_interest:!!s.costshare,
    photos:s.photos.map((p,i)=>({field:'photo'+(i+1),filename:p.name,caption:p.caption,bytes:p.size,type:p.type})),
    contact:{name:s.contact.name.trim(),email:s.contact.email.trim(),phone:s.contact.phone.trim(),preferred:s.contact.pref||null,heard_from:s.contact.heard.trim()||null},
    traffic:SRC
  };
}
function bpHTML(bp){
  const priced=bp.filter(r=>r.low),left=bp.filter(r=>!r.low).map(r=>r.label.toLowerCase());
  let h='<div class="bp"><div class="h">Ballpark from what you told us</div><table><tbody>'+bp.map(r=>'<tr><td>'+esc(r.label)+'<small>'+esc(r.note)+'</small></td><td class="n">'+(r.low?(r.low===r.high?'About '+money(r.low):money(r.low)+' to '+money(r.high)):'')+'</td></tr>').join('');
  if(priced.length>1){const lo=priced.reduce((a,r)=>a+r.low,0),hi=priced.reduce((a,r)=>a+r.high,0);h+='<tr class="t"><td>Together'+(left.length?'<small>Not counting: '+esc(left.join(', '))+'</small>':'')+'</td><td class="n">'+money(lo)+' to '+money(hi)+'</td></tr>'}
  return h+'</tbody></table></div><p class="tip">This is a rough range, not a quote. The final price comes after we see your photos, and sometimes the site.</p>';
}

function renderProg(){
  $('#prog').innerHTML=STEPS.map((n,i)=>'<li class="'+(sent?'done':i===step?'on':i<step?'done':'')+'"'+(i===step&&!sent?' aria-current="step"':'')+'>'+(i<step&&!sent&&!sending?'<button type="button" data-step="'+i+'" aria-label="Go back to '+n+'">'+(i+1)+' '+n+'</button>':'<span>'+(i+1)+' '+n+'</span>')+'</li>').join('');
}
function render(){
  renderProg();$('#err').hidden=!!sending||sent;
  if(sent){keep();renderDone();return}
  $('#stepBody').innerHTML=[stepProject,stepDetails,stepProperty,stepPhotos,stepContact][step]();
  if(sending&&step!==3)$('#stepBody').insertAdjacentHTML('afterbegin','<p class="help" role="status">Uploading your selected photos securely, then sending your request. Leave this page open.</p>');
  $('#nav').innerHTML=(step?'<button class="btn ghost" type="button" id="back">Back</button>':'<span></span>')+'<button class="btn" type="submit" id="next"'+(sending?' disabled':'')+'>'+(step===4?(sending?'Uploading photos and sending...':'Send request'):'Continue')+'</button>';
  if(backNote){$('#stepBody').insertAdjacentHTML('afterbegin','<p class="help" role="status">'+esc(backNote)+' <button type="button" class="linkbtn" id="restart">Start over</button></p>');backNote=''}
  if(step===3)bindDrop();keep();
}
/* The one-page yard plan: a picture they can save, print or share. Made in the browser after the request is sent. */
let planFile=null,planUrl='';
let planMade=null;
/* Draws the plan once per drawing. A second call waits for the same one. */
function makePlan(p,bp){
  const yard=s.yard;if(!yard||!window.BoxeYard)return Promise.reject(new Error('no drawing'));
  const range=r=>r.low===r.high?'About '+money(r.low):money(r.low)+' to '+money(r.high),priced=bp.filter(r=>r.low);
  const o={shapes:yard.shapes,lot:yard.lot,address:p.property.address+(p.property.city?', '+p.property.city:''),rows:bp.map(r=>[r.label,r.low?range(r):'Let\u2019s talk']),
    total:priced.length>1?range({low:sum(priced.map(r=>r.low)),high:sum(priced.map(r=>r.high))}):''},key=JSON.stringify([yard.data,o.address,o.rows]);
  if(!planMade||planMade.key!==key){const job=window.BoxeYard.plan(o);planMade={key,job};job.catch(()=>{planMade=null})}
  return planMade.job;
}
/* A copy for Drive, so the crew sees what the customer has. Never holds up or fails the request. */
async function filePlan(p){
  if(!s.yard)return null;if(s.yard.planPhoto)return s.yard.planPhoto;
  const yard=s.yard;
  const go=(async()=>{const b=await makePlan(p,ballpark()),url=URL.createObjectURL(b);
    try{yard.planPhoto={photo:await uploadPhoto({name:'yard-plan.jpg',type:'image/jpeg',size:b.size,file:b,url,caption:'Yard plan the customer can save'}),caption:'Yard plan the customer can save'}}finally{URL.revokeObjectURL(url)}
    return yard.planPhoto})().catch(()=>null);
  return Promise.race([go,new Promise(z=>setTimeout(()=>z(null),15000))]);
}
async function showPlan(p,bp){
  const yard=s.yard,put=h=>{const b=$('#planBox');if(b&&s.yard===yard)b.innerHTML='<h4>Your yard plan</h4>'+h};
  try{
    const blob=await makePlan(p,bp);
    if(s.yard!==yard)return;
    if(planUrl)URL.revokeObjectURL(planUrl);
    planFile=new File([blob],'BOXE yard plan.jpg',{type:'image/jpeg'});planUrl=URL.createObjectURL(blob);
    let share=false;try{share=!!(navigator.canShare&&navigator.canShare({files:[planFile]}))}catch(e){}
    put('<p class="help">Keep it, print it, or show it to whoever else gets a vote.</p><img src="'+planUrl+'" alt="Your one-page yard plan"><a class="btn sm" id="planSave" href="'+planUrl+'" download="BOXE yard plan.jpg">Save my yard plan</a>'+(share?' <button type="button" class="btn sm ghost" id="planShare">Share it</button>':''));
  }catch(e){put('<p class="help">We couldn\u2019t make the picture just now, but we have your drawing.</p>')}
}
function renderDone(){
  const p=lastPayload,bp=ballpark();
  let h='<h3>Thanks'+(/^owner\s*-/i.test(p.contact.name)?'':', '+esc(p.contact.name.split(' ')[0]||'we got it'))+'. We have your request.</h3><p class="help">We will reach you at '+esc(p.contact.email||p.contact.phone)+'.'+(p.copied?' We also emailed you a copy. If you don\u2019t see it, check your spam folder.':'')+'</p>';
  if(SHOW_BALLPARK)h+=bpHTML(bp);
  h+='<h4 style="font-family:var(--serif);font-size:19px;margin:18px 0 6px">What happens next</h4><ol class="next"><li>We review your request, usually within two business days.</li><li>If we need a closer look, we set up a short site visit.</li><li>You get a written estimate with a link to accept it.</li></ol>';
  if(p.photos.length)h+='<p class="demo">Your photos were added to your project request. We store them privately in our Google Drive project folder.</p>';
  if(s.yard)h=h.replace('<h4 style',()=>'<div class="yardbox" id="planBox"><h4>Your yard plan</h4><p class="help" role="status">Drawing it up\u2026</p></div><h4 style');
  $('#stepBody').innerHTML=h;
  if(s.yard)showPlan(p,bp);
  $('#nav').innerHTML='<button class="btn ghost" type="button" id="restart">Start a new request</button>';
}
function validate(){
  if(step===0&&!s.types.length)return 'Pick at least one kind of project.';
  if(step===2&&!s.prop.address.trim())return 'Add the street address for the work.';
  if(step===4){
    const c=s.contact;
    if(!c.name.trim())return 'Add your name.';
    if(!c.email.trim()&&!c.phone.trim())return 'Add an email or a phone number so we can reach you.';
    if(c.email.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim()))return 'Check the email address. It should look like name@example.com.';
  }
  return '';
}
function loadBitmap(ph){return new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=rej;im.src=ph.url})}
async function shrinkPhoto(ph){
  /* Resize to 1600 px on the long side as a JPEG, so ten phone photos stay well under the upload limit. */
  try{
    const im=await loadBitmap(ph);
    for(const [max,q] of [[1600,.82],[1400,.72],[1100,.65]]){
      const sc=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight));
      const cv=document.createElement('canvas');cv.width=Math.round(im.naturalWidth*sc);cv.height=Math.round(im.naturalHeight*sc);
      cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);
      const b=await new Promise(r=>cv.toBlob(r,'image/jpeg',q));
      if(b&&b.size<=700000)return b;
      if(b&&max===1100)return b;
    }
  }catch(e){}
  return ph.file.size<=1500000?ph.file:null;
}
const L=(arr,v)=>{const f=arr.find(x=>x[0]===v);return f?f[1]:v};
function summaryText(p){
  const c=p.contact,pr=p.property,out=[];
  out.push('NEW PROJECT REQUEST','');
  out.push('Name: '+c.name,'Email: '+(c.email||'none'),'Phone: '+(c.phone||'none'),'Best way to reach: '+(c.preferred||'not given'),'');
  out.push('Address: '+pr.address+', '+pr.city+(pr.zip?' '+pr.zip:''),'Property: '+(pr.property_type||'not given')+', owner: '+(pr.is_owner||'not given'),'Truck access: '+(pr.truck_access||'not given')+(pr.gate_width?', gate '+pr.gate_width:''),'');
  if(p.picked&&p.picked.length)out.push('Picked: '+p.picked.join(', '),'');
  p.projects.forEach(x=>{
    out.push('== '+x.label+' ==');
    if(x.unit!==undefined||x.size!==undefined)out.push('Size: '+(x.size?x.size.value+' '+x.size.unit:'not given'));
    Object.keys(x.answers).forEach(k=>out.push(k+': '+(Array.isArray(x.answers[k])?x.answers[k].join(', '):x.answers[k])));
    out.push('Ballpark: '+(x.ballpark?'$'+x.ballpark.low.toLocaleString()+' to $'+x.ballpark.high.toLocaleString():'none'),'');
  });
  if(p.description)out.push('Description: '+p.description,'');
  /* Drawing corners are [latitude, longitude], for the site plan tools. */
  if(p.yard)out.push('Yard drawing: '+p.yard.text,'Yard drawing points: '+p.yard.data,...(p.yard.ground?['Ground (state lidar): '+p.yard.ground]:[]),...(p.yard.lot?['Lot size: about '+window.BoxeYard.lotText(p.yard.lot)+' (county records, approximate)','Lot line points: '+JSON.stringify(p.yard.lot.map(q=>[+q[0].toFixed(6),+q[1].toFixed(6)]))]:[]),'');
  out.push('Timing: '+(p.timing||'not given'),'Budget: '+(p.budget||'not given'),'Cost-share interest: '+(p.cost_share_interest?'yes':'no'),'Heard about us: '+(c.heard_from||'not given'));
  out.push('Photos: '+p.photos.length);
  const tr=p.traffic||{};out.push('Came from: '+([tr.src,tr.campaign,tr.medium].filter(Boolean).join(' / ')||'no tag')+(tr.referrer?' (linked from '+tr.referrer+')':'')+', started on '+(tr.page||'?'));
  return out.join('\n');
}
function ballparkText(){
  if(!SHOW_BALLPARK)return '';
  const pr=ballpark().filter(r=>r.low);
  if(!pr.length)return 'We will price your project after we review your answers and photos.';
  let t='Based on what you told us, here is a rough range. It is not a quote; your written estimate comes after we review your photos.\n'+pr.map(r=>'- '+r.label+': '+money(r.low)+' to '+money(r.high)).join('\n');
  if(pr.length>1)t+='\n- Together: '+money(pr.reduce((a,r)=>a+r.low,0))+' to '+money(pr.reduce((a,r)=>a+r.high,0));
  return t;
}
async function uploadPhoto(ph){
  if(ph.drivePhoto)return ph.drivePhoto;
  const image=await shrinkPhoto(ph);
  if(!image)throw new Error('One of the photos could not be prepared. Please remove it or choose a smaller image.');
  if(image.size>1500000)throw new Error('One photo is still too large after resizing. Please remove it or choose a smaller image.');
  const filename=image.type==='image/jpeg'?ph.name.replace(/\.[^.]*$/, '')+'.jpg':ph.name;
  const data=new FormData();
  data.append('file',image,filename);
  data.append('caption',ph.caption||'');
  const response=await fetch('/api/uploadPhoto',{method:'POST',body:data});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||!result.success||!result.photo)throw new Error(result.error||'A photo could not be uploaded. Please try again.');
  ph.drivePhoto=result.photo;
  return ph.drivePhoto;
}
async function send(p){
  const uploadedPhotos=[];
  for(const ph of s.photos)uploadedPhotos.push({photo:await uploadPhoto(ph),caption:ph.caption||''});
  if(uploadedPhotos.length<10){const plan=await filePlan(p);if(plan)uploadedPhotos.push(plan)}
  const body={
    company_website:'',
    name:p.contact.name,
    email:p.contact.email,
    phone:p.contact.phone,
    address:p.property.address+', '+p.property.city+(p.property.zip?' '+p.property.zip:''),
    projects:p.projects.map(x=>x.label).join(', '),
    summary:summaryText(p),
    ballpark:ballparkText(),
    photoLinks:uploadedPhotos.map(({photo,caption})=>({id:photo.id,name:photo.name,webViewLink:photo.webViewLink,caption})),
  };
  const response=await fetch(FORM_ENDPOINT,{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body),
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok||!result.success)throw new Error(result.error||'Your request could not be sent. Please try again.');
  p.copied=!!result.customerCopy;
}

function setPath(path,v){const k=path.split('.');let o=s;for(let i=0;i<k.length-1;i++){if(k[i]==='det'){o=d(k[++i]);continue}o=o[k[i]]}o[k[k.length-1]]=v}
function getPath(path){const k=path.split('.');let o=s;for(let i=0;i<k.length;i++){if(k[i]==='det'){o=d(k[++i]);continue}o=o[k[i]]}return o}
const form=$('#form');
form.addEventListener('input',ev=>{
  const el=ev.target;
  if(el.dataset.opt){const id=el.dataset.opt,box=el.closest('.ec-copts'),at=box?box.id:'';if(at)s.under[id]=at.slice(4);togglePick(id,el.checked);render();const nx=document.querySelector((at?'#'+at+' ':'')+'[data-opt="'+id+'"]');if(nx)nx.focus();return}
  if(el.dataset.type){const k=el.dataset.type;if(el.checked&&!s.types.includes(k))s.types.push(k);if(!el.checked)s.types=s.types.filter(x=>x!==k);s.types.sort((a,b)=>TYPES.findIndex(t=>t.k===a)-TYPES.findIndex(t=>t.k===b));return}
  if(el.dataset.multi){const arr=getPath(el.dataset.multi),i=arr.indexOf(el.value);if(el.checked&&i<0)arr.push(el.value);if(!el.checked&&i>=0)arr.splice(i,1);return}
  if(el.dataset.bool){s[el.dataset.bool]=el.checked;return}
  if(el.dataset.cap!==undefined){s.photos[+el.dataset.cap].caption=el.value;return}
  if(el.id==='photoIn')return;
  if(el.dataset.p){if(el.type==='radio'&&!el.checked)return;setPath(el.dataset.p,el.value);if(el.dataset.p==='det.conversion.now')delete d('conversion').field;{const m=/^det\.(\w+)\.(\w+)$/.exec(el.dataset.p),x=m&&d(m[1]);if(x&&x.lines&&(FIELDS[m[1]]||[]).includes(m[2]))x.lines.forEach(l=>{l.o[m[2]]=el.value;if(m[2]==='terrain')l.steep=undefined})}if(/^det\.\w+\.size$/.test(el.dataset.p))d(el.dataset.p.split('.')[1]).preset=d(el.dataset.p.split('.')[1]).mapped=false}
});
form.addEventListener('input',()=>{refreshPrice();keep()});
$('#prog').addEventListener('click',ev=>{const b=ev.target.closest('[data-step]');if(b&&!sending&&!sent&&+b.dataset.step<step){step=+b.dataset.step;$('#err').textContent='';render()}});
form.addEventListener('change',ev=>{if(ev.target.id==='photoIn'){addPhotos(ev.target.files);ev.target.value=''}});
form.addEventListener('submit',async ev=>{
  ev.preventDefault();
  if(sending)return;
  if($('#company_website').value)return;
  const e=validate();
  if(e){const b=$('#err');b.textContent=e;b.hidden=false;return}
  $('#err').textContent='';
  if(step<4){step++;tk('estimate-step-'+(step+1)+'-'+STEPS[step].toLowerCase());render();$('#prog').scrollIntoView({block:'start'});return}
  lastPayload=payload();sending=true;render();
  try{await send(lastPayload);sending=false;sent=true;if(window.BoxeYard)window.BoxeYard.clear();tk('estimate-sent');render();$('#prog').scrollIntoView({block:'start'})}
  catch(err){sending=false;const b=$('#err');b.textContent=(err&&err.message?err.message:'Your request didn\'t go through. Please try again.')+' You can also call us at 812-955-0627.';b.hidden=false;render()}
});
form.addEventListener('click',ev=>{
  const t=ev.target;
  if(t.id==='back'){step--;render();return}
  if(t.id==='yardOpen'){openYard();return}
  if(t.id==='planSave'){tk('yard-plan-save');return}
  if(t.id==='planShare'){tk('yard-plan-share');navigator.share({files:[planFile],title:'Our yard plan'}).catch(()=>{});return}
  if(t.id==='yardDrop'){clearYardSizes();dropYard();if(window.BoxeYard)window.BoxeYard.clear();render();return}
  if(t.closest&&t.closest('[data-cat]')){const k=t.closest('[data-cat]').dataset.cat;if(s.open.includes(k))s.open=s.open.filter(x=>x!==k);else{s.open.push(k);tk('estimate-cat-'+k)}render();const nb=document.querySelector('[data-cat="'+k+'"]');if(nb)nb.focus();return}
  if(t.id==='restart'){s.photos.forEach(p=>URL.revokeObjectURL(p.url));if(window.BoxeYard)window.BoxeYard.clear();s=blank();step=0;sent=false;priceSeen=false;render();return}
  if(t.closest&&t.closest('[data-fill]')){const b=t.closest('[data-fill]'),k=b.dataset.fill;d(k).size=b.dataset.val;d(k).preset=true;d(k).mapped=false;render();return}
  if(t.dataset.rm!==undefined){const p=s.photos.splice(+t.dataset.rm,1)[0];if(p&&p.yard&&s.yard)s.yard.url='';if(p)URL.revokeObjectURL(p.url);render()}
});
function addPhotos(files){
  let skipped=0;
  Array.from(files||[]).forEach(f=>{
    if(!/^image\//.test(f.type)||s.photos.length>=10){skipped++;return}
    s.photos.push({name:f.name,size:f.size,type:f.type,caption:'',file:f,url:URL.createObjectURL(f)});
  });
  render();
  if(skipped){const b=$('#err');b.textContent=skipped+' file'+(skipped>1?'s were':' was')+' left out. Photos only, up to 10.';b.hidden=false}
}
function bindDrop(){
  const z=$('#drop');if(!z)return;
  z.addEventListener('dragover',e=>{e.preventDefault();z.classList.add('over')});
  z.addEventListener('dragleave',()=>z.classList.remove('over'));
  z.addEventListener('drop',e=>{e.preventDefault();z.classList.remove('over');addPhotos(e.dataTransfer.files)});
}
const restored=restore();
if(!restored)try{const q=new URLSearchParams(location.search).get('type');if(q)q.split(',').forEach(k=>{if(T[k]&&!s.types.includes(k))s.types.push(k)});s.types.sort((a,b)=>TYPES.findIndex(t=>t.k===a)-TYPES.findIndex(t=>t.k===b))}catch(e){}
/* Open a category from ?cat= or a known ?src= tag, and turn any ?type= picks into category picks. */
if(!restored)try{const q=new URLSearchParams(location.search);const c=q.get('cat')||CAT_FROM_SRC[SRC.src];if(c&&CATS.some(x=>x.k===c))s.open=[c];
  s.types.slice().forEach(k=>{const id=Object.keys(OPT).find(i=>OPT[i][0]===k);if(id&&!s.picks.includes(id))s.picks.push(id);const cat=CATS.find(x=>x.opts.includes(id));if(cat&&!s.open.includes(cat.k))s.open.push(cat.k)});syncTypes()}catch(e){}
/* Price buttons on the service pages: ?pick=fence ticks that job and opens its questions. &pkg= and &model= pick a food forest size or a coop. */
if(!restored)try{const q=new URLSearchParams(location.search),id=q.get('pick');if(id&&Object.prototype.hasOwnProperty.call(OPT,id)){togglePick(id,true);const c=homeCat(id);if(c&&!s.open.includes(c))s.open.push(c);
  const k=OPT[id][0],set=(f,ok)=>{const v=q.get(f);if(v&&ok.includes(v))d(k)[f]=v};if(k==='foodforest')set('pkg',['patio','grove','fulllot','homestead']);if(k==='coop')set('model',['townie','walkin','homestead','biome','retrofit']);step=1}}catch(e){}
/* /gardens.html links here with ?type=smallgarden&plan=spiral and so on. */
if(!restored)try{const q=new URLSearchParams(location.search).get('plan');if(q&&Object.prototype.hasOwnProperty.call(PLANS,q)&&s.types.includes('smallgarden')){d('smallgarden').plan=q;step=1}if(new URLSearchParams(location.search).get('first')==='yes'&&s.types.includes('smallgarden')){d('smallgarden').first='yes';step=1}}catch(e){}
render();
/* The Draw your yard buttons on other pages link here with ?draw=1, or ?draw=trail, fence, creek and so on. */
/* A saved drawing opens from the part of the address after #. It comes off the address bar once read. */
/* The water page hands the address over in this tab's storage, so it never sits in a web address. */
try{const q=new URLSearchParams(location.search).get('draw'),link=/^#yard=/.test(location.hash)?location.hash:'';
if(link){history.replaceState(null,'',location.pathname);openYard(false,link)}
else if(q&&!restored){const to=sessionStorage.getItem('boxe_addr');if(to){sessionStorage.removeItem('boxe_addr');s.prop.address=to.slice(0,120)}if(q!=='water'&&TOOL_PICK[q]){togglePick(TOOL_PICK[q],true);render()}openYard(q==='water')}}catch(e){}
})();
