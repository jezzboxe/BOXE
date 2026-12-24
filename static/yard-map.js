/* Draw my yard: find a house on the state's aerial photos, outline areas, get square feet.
   Opened by estimator.js with BoxeYard.open({address, city, tools, start, onSave}).
   Free public services, no keys: Indiana Geographic Information Office imagery (CC0) and address points. */
(function(){
'use strict';
const IMG='https://di-ingov.img.arcgis.com/arcgis/rest/services/DynamicWebMercator/Indiana_Current_Imagery/ImageServer/exportImage?';
const ADDR='https://gisdata.in.gov/server/rest/services/Hosted/Address_Points_of_Indiana_Current/FeatureServer/0/query?';
const LOTS='https://gisdata.in.gov/server/rest/services/Hosted/Parcel_Boundaries_of_Indiana_Current/FeatureServer/0/query?';
const CREDIT='Aerial photo: Indiana Geographic Information Office';
const KEY='boxe_yard_draft',KEEP_DAYS=14;
const HOME=[39.1653,-86.5264],R=6378137,FT=3.28084;
/* unit: area (outline), line, or pin. */
const TOOLS={
 lawn:{label:'Lawn to replace',unit:'area',color:'#F2C230'},
 bed:{label:'Garden bed',unit:'area',color:'#E8743B'},
 wet:{label:'Wet spot',unit:'area',color:'#4FC3F7'},
 stone:{label:'Patio or stonework',unit:'area',color:'#E0D3B8'},
 deck:{label:'Deck',unit:'area',color:'#D9A066'},
 food:{label:'Food garden',unit:'area',color:'#FF8A80'},
 brush:{label:'Overgrown area',unit:'area',color:'#CE93D8'},
 fence:{label:'Fence line',unit:'line',color:'#FFFFFF'},
 trail:{label:'Trail',unit:'line',color:'#FFE082'},
 other:{label:'Other area',unit:'area',color:'#B0BEC5'},
 creek:{label:'Dry creek bed',unit:'line',color:'#4DD0E1'},
 wall:{label:'Retaining wall',unit:'line',color:'#D7CCC8'},
 drive:{label:'Driveway or walk to wash',unit:'area',color:'#90CAF9'},
 washdeck:{label:'Deck or patio to wash',unit:'area',color:'#80CBC4'},
 mow:{label:'Lawn to mow',unit:'area',color:'#AED581'},
 build:{label:'Addition',unit:'area',color:'#FFAB91'},
 coop:{label:'Coop spot',unit:'pin',color:'#FF8A65'},
 tree:{label:'Tree',unit:'pin',color:'#9CCC65'}
};
/* Choices for the building jobs. f = the form's field, v = [value, label, small print]. The first group shows a price on each choice. */
const CHOICES={
 fence:[{f:'style',ask:'What kind of fence?',v:[['privacy','Privacy'],['shadowbox','Shadowbox'],['picket','Picket'],['rail','Split rail or farm'],['wire','Hog wire or deer']]},
  {f:'height',ask:'How tall?',v:[['4','About 4 ft'],['6','About 6 ft'],['8','8 ft']]},{f:'gates',ask:'Gates',v:[['0','None'],['1','One'],['2','Two']]},{f:'remove',ask:'Old fence to take out?',v:[['yes','Yes'],['no','No']]}],
 trail:[{f:'surface',ask:'What should it be made of?',v:[['natural','Natural dirt'],['gravel','Gravel']]}],
 deck:[{f:'material',ask:'What should it be made of?',v:[['pt','Pressure-treated wood'],['composite','Composite']]},{f:'height',ask:'How high off the ground?',v:[['ground','At ground level'],['raised','Raised, needs stairs']]},{f:'remove',ask:'Old deck to take out?',v:[['yes','Yes'],['no','No']]}],
 brush:[{f:'density',ask:'How thick is it?',v:[['light','Light','Easy to walk through'],['medium','Medium','Some spots hard to walk'],['heavy','Heavy','You can\u2019t see far']]}],
 stone:[{f:'kind',ask:'What would you like here?',v:[['patio','Paver patio'],['flag','Flagstone patio'],['fire','Fire circle']]}],
 wall:[{f:'tall',ask:'About how tall?',v:[['2','2 ft'],['3','3 ft'],['4','4 ft or more']]}],
 mow:[{f:'freq',ask:'How often?',v:[['weekly','Weekly'],['biweekly','Every two weeks'],['once','Just once']]}]
};
/* If the hill data is down, ask instead. */
const TERRAIN={f:'terrain',ask:'What\u2019s the ground like?',v:[['flat','Mostly flat'],['rolling','Rolling'],['steep','Steep hillside']]};
const choicesFor=s=>(CHOICES[s.tool]||[]).concat(s.tool==='trail'&&(!s.e||s.e.none)?[TERRAIN]:[]);
const choiceText=s=>{const o=s.o||{};return choicesFor(s).map(c=>{const v=c.v.find(x=>x[0]===o[c.f]);if(!v)return '';
  return c.f==='gates'?(v[0]==='0'?'':v[0]==='1'?'1 gate':v[0]+' gates'):c.f==='remove'?(v[0]==='yes'?'old one removed':''):v[1].toLowerCase()}).filter(Boolean).join(', ')};
/* Garden types to pick from. `type` is the estimate form's project type, which also sets the price. */
const GARDENS={
 meadow:{label:'Seeded meadow',sub:'Bare soil, then grown in',type:'conversion',img:'meadow.webp'},
 pollinator:{label:'Pollinator garden',sub:'Tall, full, good for monarchs',type:'beds',img:'pollinator.webp'},
 border:{label:'Flower border',sub:'Bee balm and other bright blooms',type:'beds',img:'border.webp'},
 shade:{label:'Shade garden',sub:'Ferns and woodland plants',type:'beds',img:'shade.webp'},
 rain:{label:'Rain garden',sub:'A low bed that soaks up runoff',type:'rain',img:'rain.svg'},
 food:{label:'Food garden',sub:'Raised beds, fruit and berries',type:'foodforest',img:'food.webp'}
};
const CAN_PICK=['lawn','bed','wet','food','other'],FIRST={wet:'rain',food:'food',bed:'pollinator'};
const gardenOrder=t=>Object.keys(GARDENS).sort((a,b)=>(b===FIRST[t])-(a===FIRST[t]));
const nameOf=s=>TOOLS[s.tool].label+(s.g?', '+GARDENS[s.g].label.toLowerCase()+(s.path?' with a path':'')+(s.field?' on open field':''):choiceText(s)?', '+choiceText(s):'');
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n0=n=>Math.round(n).toLocaleString('en-US');
const rad=d=>d*Math.PI/180;

/* ---- measuring: points are [lat, lng] ---- */
function areaSqFt(p){
  if(p.length<3)return 0;let a=0;
  for(let i=0;i<p.length;i++){const q=p[(i+1)%p.length];a+=rad(q[1]-p[i][1])*(2+Math.sin(rad(p[i][0]))+Math.sin(rad(q[0])))}
  return Math.abs(a*R*R/2)*FT*FT;
}
function lengthFt(p){
  let t=0;for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i],h=Math.sin(rad(b[0]-a[0])/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(rad(b[1]-a[1])/2)**2;t+=2*R*Math.asin(Math.sqrt(h))}
  return t*FT;
}
const money=p=>p.low===p.high?'About $'+n0(p.low):'$'+n0(p.low)+' to $'+n0(p.high);
const measure=s=>TOOLS[s.tool].unit==='area'?areaSqFt(s.pts):TOOLS[s.tool].unit==='line'?lengthFt(s.pts):0;
function sizeText(s){
  const u=TOOLS[s.tool].unit,m=measure(s);
  if(s.tool==='coop')return 'spot';
  if(u==='pin')return s.remove?'remove':'keep';
  if(u==='line')return n0(m)+' ft';
  return m>=21780?(m/43560).toFixed(2)+' acres':n0(m)+' sq ft';
}
/* An outline that crosses itself (a figure eight) measures wrong, so we warn. */
function crosses(p){
  const c=(a,b,d)=>(b[1]-a[1])*(d[0]-a[0])-(b[0]-a[0])*(d[1]-a[1]),n=p.length;
  for(let i=0;i<n;i++)for(let j=i+2;j<n;j++){
    if(i===0&&j===n-1)continue;
    const a=p[i],b=p[(i+1)%n],d=p[j],e=p[(j+1)%n];
    if(c(a,b,d)*c(a,b,e)<0&&c(d,e,a)*c(d,e,b)<0)return true;
  }
  return false;
}
const merc=(lat,lng)=>[rad(lng)*R,Math.log(Math.tan(Math.PI/4+rad(lat)/2))*R];
const photoURL=(b,w,h)=>IMG+new URLSearchParams({bbox:b.join(','),bboxSR:'3857',imageSR:'3857',size:w+','+h,format:'jpg',f:'image'});

/* The state's photo server hands back a solid black picture about one time in four. Asking again fixes it. */
async function isBlank(blob,w,h){
  if(blob.size>w*h*.04)return false;
  const im=await createImageBitmap(blob),c=document.createElement('canvas');c.width=c.height=8;
  const g=c.getContext('2d');g.drawImage(im,0,0,8,8);im.close();
  return g.getImageData(0,0,8,8).data.every((v,i)=>i%4===3||v<6);
}
async function photo(b,w,h,signal){
  const u=photoURL(b,w,h);
  for(let i=0;i<5;i++){
    if(i)await new Promise(z=>setTimeout(z,250*i));
    try{
      const r=await fetch(i?u+'&_='+i:u,{signal});if(!r.ok)continue;
      const blob=await r.blob();if(!/^image\//.test(blob.type)||await isBlank(blob,w,h))continue;
      return blob;
    }catch(e){if(signal&&signal.aborted)throw e}
  }
  throw new Error('photo');
}

/* ---- address lookup ---- */
const DIR={N:'North',S:'South',E:'East',W:'West',NORTH:'North',SOUTH:'South',EAST:'East',WEST:'West'};
const TYPE=new Set('ST STREET RD ROAD AVE AVENUE DR DRIVE LN LANE CT COURT CIR CIRCLE BLVD BOULEVARD PL PLACE WAY PIKE TRL TRAIL TER TERRACE PKWY PARKWAY'.split(' '));
const ORD={FIRST:'1ST',SECOND:'2ND',THIRD:'3RD',FOURTH:'4TH',FIFTH:'5TH',SIXTH:'6TH',SEVENTH:'7TH',EIGHTH:'8TH',NINTH:'9TH',TENTH:'10TH',ELEVENTH:'11TH',TWELFTH:'12TH'};
const NEAR="county IN ('Monroe County','Brown County','Greene County','Owen County','Lawrence County','Morgan County')";
function parseAddress(raw){
  const t=String(raw||'').split(',')[0].toUpperCase().replace(/\./g,'').replace(/(#|\b(APT|UNIT|STE|SUITE|LOT)\b).*$/,'').replace(/[^A-Z0-9' -]/g,' ').trim().split(/\s+/);
  const num=/^\d+/.exec(t.shift()||'');if(!num||!t.length)return null;
  let dir='',type='';
  if(t.length>1&&DIR[t[0]]&&!(t.length===2&&TYPE.has(t[1])))dir=DIR[t.shift()];
  const road=t.join(' ').match(/\b(?:STATE ROAD|STATE RD|STATE HWY|STATE HIGHWAY|SR|HWY|HIGHWAY|IN|INDIANA) (\d+)\b/);
  if(road)return {num:+num[0],dir,name:road[1],type:''};
  if(t.length>1&&DIR[t[t.length-1]])t.pop();
  if(t.length>1&&TYPE.has(t[t.length-1]))type=t.pop();
  return {num:+num[0],dir,name:t.map(w=>ORD[w]||w).join(' '),type};
}
async function lookup(raw,city){
  const a=parseAddress(raw);if(!a)return [];
  const ask=async area=>{
    const w='add_number='+a.num+" AND UPPER(st_name) LIKE '"+a.name.replace(/'/g,"''")+"%'"+(area?' AND '+area:'');
    const r=await fetch(ADDR+new URLSearchParams({where:w,outFields:'geofulladdress,st_predir,st_name,st_postyp,post_comm,inc_muni,post_code,county',returnGeometry:'true',outSR:'4326',resultRecordCount:'200',f:'json'}));
    const o=await r.json();if(!r.ok||o.error)throw new Error('lookup');
    return o.features||[];
  };
  let f=await ask(NEAR);if(!f.length)f=await ask('');
  const seen={},town=String(city||'').trim().toUpperCase();
  f.forEach(x=>{
    const p=x.attributes,g=x.geometry;if(!g)return;
    const place=p.post_comm||p.inc_muni||'',k=p.geofulladdress+'|'+place;if(seen[k])return;
    let score=0;
    if(String(p.st_name).toUpperCase()===a.name)score+=8;
    if(a.dir)score+=p.st_predir===a.dir?6:-6;
    if(town&&String(place).toUpperCase()===town)score+=3;
    if(a.type&&p.st_postyp&&p.st_postyp[0].toUpperCase()===a.type[0])score+=2;
    if(p.county==='Monroe County')score+=1;
    seen[k]={label:nice(p.geofulladdress)+(place?', '+nice(place):''),lat:g.y,lng:g.x,score};
  });
  const all=Object.values(seen).sort((x,y)=>y.score-x.score);
  return all.length>1&&all[0].score-all[1].score>=5?all.slice(0,1):all.slice(0,5);
}
/* The lot around a point, as [[lat, lng], ...], or null. We ask for the outline only, nothing about the owner. */
async function lotAt(lat,lng){
  try{
    const r=await fetch(LOTS+new URLSearchParams({geometry:lng+','+lat,geometryType:'esriGeometryPoint',inSR:'4326',outSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:'objectid',returnGeometry:'true',f:'json'}));
    const o=await r.json(),rings=((o.features||[])[0]||{geometry:{rings:[]}}).geometry.rings.map(g=>g.map(p=>[p[1],p[0]]));
    return rings.sort((a,b)=>areaSqFt(b)-areaSqFt(a))[0]||null;
  }catch(e){return null}
}
const lotText=l=>{const a=areaSqFt(l)/43560;return a<.1?n0(areaSqFt(l))+' sq ft':a.toFixed(2)+' acres'};
const nice=s=>String(s||'').toLowerCase().replace(/(^|[\s-])([a-z])/g,(m,a,b)=>a+b.toUpperCase());

/* ---- the ground under a shape (yard-ground.js). s.e holds the answer, or {none:1} if the service didn't have one. ---- */
const groundKey=s=>s.pts.map(p=>p[0].toFixed(6)+','+p[1].toFixed(6)).join(' ');
const wantsWater=s=>s.tool==='wet'||s.tool==='creek'||s.g==='rain';
const landText=v=>v>=21780?(v/43560).toFixed(1)+' acres':n0(Math.round(v/50)*50)+' sq ft';
async function measureGround(s){
  if(s.tool==='tree')return;const k=groundKey(s),wet=wantsWater(s);if(s.e&&s.e.k===k&&!s.e.none&&(!wet||s.e.feeds!==undefined))return;
  const G=window.BoxeGround,isLine=TOOLS[s.tool].unit==='line';let e;
  try{e=await G[isLine?'line':'area'](s.pts);if(wet)try{Object.assign(e,G.feeds(await G.water(s.pts,250),s.pts,isLine))}catch(x){}}catch(x){e={none:1}}
  if(groundKey(s)===k)s.e={...e,k};
}
/* Fill in any that are missing before sending, but never hold the form up for long. */
const allGround=shapes=>Promise.race([Promise.all(shapes.map(measureGround)),new Promise(z=>setTimeout(z,6000))]);
const pc=v=>Math.round(v*100)+'%';
/* For the crew: what the ground does at each shape. */
const drains=e=>e.feeds?', '+(e.feedsOpen?'at least ':'about ')+landText(e.feeds)+' of ground drains through it':'';
function groundText(s){
  const e=s.e;if(!e||e.none||s.tool==='tree')return '';
  return TOOLS[s.tool].unit==='line'?'climbs '+e.up+' ft, drops '+e.down+' ft, average grade '+pc(e.avg)+', steepest '+pc(e.max)+', hillside averages '+pc(e.hill)+(s.tool==='trail'?', '+pc(e.steep)+' of it on steep hillside, '+e.badFt+' ft steeper than 15%':'')
    +drains(e):'slopes '+pc(e.slope)+', falls '+e.fall+' ft across, toward the '+e.falls+drains(e);
}
/* For the customer: only when it matters to the job. */
function groundNote(s){
  const e=s.e,p=t=>'<p class="ym-p ym-ground">'+t+'</p>';if(!e||e.none)return '';
  if(s.tool==='trail'){
    const lo=Math.min(...e.prof),hi=Math.max(...e.prof),top=Math.max(8,hi-lo),n=e.prof.length-1||1,xy=e.prof.map((z,i)=>(i/n*300).toFixed(1)+' '+(52-(z-lo)/top*44).toFixed(1)).join('L');
    return '<svg class="ym-prof" viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label="Side view of the hill along the trail"><path class="f" d="M0 60L'+xy+'L300 60Z"/><path class="l" d="M'+xy+'"/></svg>'+
      p((e.up<5&&e.down<5?'Pretty flat the whole way.':(e.up&&e.down?'Climbs about '+e.up+' ft and drops about '+e.down+' ft.':e.up?'Climbs about '+e.up+' ft.':'Drops about '+e.down+' ft.')+' Steepest stretch: '+pc(e.max)+'.')+(e.steep>=.15?' About '+n0(s_len(s)*e.steep)+' ft of it crosses steep hillside, which we cut in by hand.':''))+
      (e.badFt>=30?p('<b>The orange stretches are steep for a trail.</b> A route that angles across the hill is easier to walk and washes out less. Drag the dots to try one.'):'');
  }
  if(s.tool==='creek')return p(Math.max(e.up,e.down)<1.5||e.avg<.01?'The ground is nearly flat here, so water may sit in it.':Math.min(e.up,e.down)>=1.5?'<b>Water would have to run uphill partway.</b> Try following the ground down to a low spot.':'It falls about '+Math.max(e.up,e.down)+' ft from end to end, so water will move.');
  if(s.tool==='fence'&&Math.max(e.up,e.down)>=4)return p('The ground changes about '+Math.max(e.up,e.down)+' ft along this line. We step or slope the fence to match.');
  if(s.tool==='deck'&&e.fall>=2.5)return p('The ground falls about '+Math.round(e.fall)+' ft across this spot, so one side would sit higher and may need stairs and a railing.');
  if((s.tool==='stone'||s.tool==='build')&&e.fall>=1.5)return p('The ground falls about '+Math.round(e.fall)+' ft across this spot. Leveling it, or a low wall, can add cost.');
  if(s.tool==='coop')return p(e.fall<=1?'Nice and level. Good spot for a coop.':'The ground falls about '+e.fall+' ft across a coop here, so it would need some leveling.');
  if(s.g==='rain'&&e.slope<.12&&e.feeds!==undefined)return p(e.feeds<600?'<b>Not much ground drains to this spot.</b> Tap \u201cWater\u201d and try somewhere on a blue line.':(e.feedsOpen?'At least ':'About ')+landText(e.feeds)+' of ground drains to this spot'+(e.feeds>=43560?', which is a lot. We\u2019d plan a safe way for the extra to spill over.':'.'));
  if(s.g==='rain'&&e.slope>=.12)return p('<b>This spot is steep for a rain garden</b> (about '+pc(e.slope)+'). A flatter spot nearby would hold water better.');
  return '';
}
const s_len=s=>lengthFt(s.pts);

/* ---- saved progress ---- */
const store={
  get(){try{const v=JSON.parse(localStorage.getItem(KEY)||'null');return v&&Date.now()-v.at<KEEP_DAYS*864e5&&Array.isArray(v.shapes)?v:null}catch(e){return null}},
  set(v){try{localStorage.setItem(KEY,JSON.stringify({...v,at:Date.now()}))}catch(e){}},
  clear(){try{localStorage.removeItem(KEY)}catch(e){}}
};

/* ---- a link that reopens a drawing on any phone or computer ----
   The drawing rides in the part of the address after #, which browsers never send to a server. */
const IN_STATE=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>37.6&&p[0]<41.9&&p[1]>-88.3&&p[1]<-84.6;
const b64=t=>btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=t=>new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)));
function toLink(shapes,place){
  const list=shapes.map(s=>{
    const x={};if(s.g)x.g=s.g;if(s.path)x.p=1;if(s.field)x.f=1;if(s.remove)x.r=1;if(s.o&&Object.keys(s.o).length)x.o=s.o;
    let a=0,b=0;const n=[];s.pts.forEach(p=>{const c=Math.round(p[0]*1e8),d=Math.round(p[1]*1e8);n.push(c-a,d-b);a=c;b=d});
    return Object.keys(x).length?[s.tool,n,x]:[s.tool,n];
  });
  return location.origin+location.pathname.replace(/[^/]*$/,'')+'estimate.html#yard='+b64(JSON.stringify([1,place&&place.address||'',place&&place.city||'',list]));
}
/* Read one back. Links can be edited by anyone, so only known tools, choices and Indiana points get through. */
function fromLink(hash){
  const m=/^#yard=([\w-]{8,20000})$/.exec(hash||'');if(!m)return null;
  try{
    const [v,address,city,list]=JSON.parse(unb64(m[1]));if(v!==1||!Array.isArray(list))return null;
    const shapes=list.slice(0,60).map(([tool,n,x])=>{
      if(!Object.prototype.hasOwnProperty.call(TOOLS,tool)||!Array.isArray(n)||n.length>400||n.length%2)return null;
      let a=0,b=0;const pts=[];for(let i=0;i<n.length;i+=2){a+=n[i];b+=n[i+1];pts.push([a/1e8,b/1e8])}
      const u=TOOLS[tool].unit;if(!pts.every(IN_STATE)||pts.length<(u==='area'?3:u==='line'?2:1))return null;
      const s={tool,pts};x=x||{};
      if(Object.prototype.hasOwnProperty.call(GARDENS,x.g)&&CAN_PICK.includes(tool))s.g=x.g;if(x.p&&s.g)s.path=true;if(x.f&&s.g==='meadow')s.field=true;if(u==='pin'&&tool==='tree')s.remove=!!x.r;
      if(x.o)(CHOICES[tool]||[]).concat(tool==='trail'?[TERRAIN]:[]).forEach(c=>{if(c.v.some(k=>k[0]===x.o[c.f]))(s.o=s.o||{})[c.f]=x.o[c.f]});
      return s;
    }).filter(Boolean);
    const say=t=>String(t||'').replace(/[<>"]/g,'').slice(0,80);
    return shapes.length?{shapes,place:address?{address:say(address),city:say(city),typed:true}:null}:null;
  }catch(e){return null}
}

function open(opts){
  const L=window.L,tools=opts.tools.filter(t=>TOOLS[t]),extra=(opts.more||[]).filter(t=>TOOLS[t]&&!tools.includes(t));
  const addrKey=String(opts.address||'').trim().toLowerCase();
  let shapes=[],draw=null,sel=-1,placed=false,found=[],pin=null,busy=false,msg='',tileFails=0,confirmClear=false,closed=false,lot=null,lotOn=true,lotAsk=0,place=null,typed=false,moreOn=false,hillsOn=false,hillAsk=0,lastKey='',waterOn=!!opts.water,waterAsk=0,wetInfo=null,wetFor='',linkOn=false,linkMsg='';
  const dlg=document.createElement('dialog');
  dlg.className='ym';dlg.setAttribute('aria-label','Draw my yard');
  dlg.innerHTML='<div class="ym-top"><b>Draw my yard</b><button type="button" class="ym-x" data-a="close" aria-label="Close the map">&times;</button></div>'+
    '<div class="ym-map" id="ymMap"></div><div class="ym-sheet" id="ymSheet"></div>';
  document.body.appendChild(dlg);dlg.showModal();document.documentElement.style.overflow='hidden';
  const sheet=dlg.querySelector('#ymSheet');

  const map=L.map(dlg.querySelector('#ymMap'),{center:HOME,zoom:15,minZoom:8,maxZoom:22,zoomControl:false,doubleClickZoom:false,maxBounds:[[37.6,-88.3],[41.9,-84.6]]});
  L.control.zoom({position:'topright'}).addTo(map);
  L.control.scale({metric:false,position:'topright'}).addTo(map);
  map.attributionControl.setPrefix('').addAttribution(CREDIT);
  const Aerial=L.GridLayer.extend({createTile(c,done){
    const img=document.createElement('img'),world=2*Math.PI*R,span=2*world/Math.pow(2,c.z),x=-world/2+c.x*span,y=world/2-c.y*span,stop=new AbortController();
    img.alt='';img._stop=stop;
    photo([x,y-span,x+span,y],512,512,stop.signal).then(blob=>{
      const u=URL.createObjectURL(blob);img.onload=()=>{URL.revokeObjectURL(u);done(null,img)};img.src=u;
    }).catch(e=>{if(!stop.signal.aborted)done(e,img)});
    return img;
  }});
  /* Zoom 21 is as sharp as the photos get, so zoom 22 enlarges it. */
  const aerial=new Aerial({tileSize:512,maxNativeZoom:21,maxZoom:22,minZoom:8,keepBuffer:1}).addTo(map);
  aerial.on('tileunload',e=>{if(e.tile._stop)e.tile._stop.abort()});
  aerial.on('tileerror',()=>{if(++tileFails===3){wait.remove();msg='The aerial photo isn\u2019t loading right now. You can close this and type a size instead.';paint()}});
  /* Say something while the first photo is on its way, instead of a blank green box. */
  const wait=document.createElement('p');wait.className='ym-wait';wait.setAttribute('role','status');wait.textContent='Loading the aerial photo\u2026';dlg.querySelector('#ymMap').appendChild(wait);
  aerial.on('tileload',()=>{wait.remove();if(tileFails>=3){msg='';paint()}tileFails=0});
  const waterLayer=L.layerGroup().addTo(map),hillLayer=L.layerGroup().addTo(map),lotLayer=L.layerGroup().addTo(map),group=L.layerGroup().addTo(map);

  /* Property line: a dashed outline of their lot, with a button to hide it. */
  const ctl=L.DomUtil.create('div','ym-ctl',dlg.querySelector('#ymMap')),lotBtn=L.DomUtil.create('button','ym-lot',ctl);lotBtn.type='button';lotBtn.dataset.a='lot';lotBtn.hidden=true;
  L.DomEvent.disableClickPropagation(lotBtn);lotBtn.addEventListener('click',()=>{lotOn=!lotOn;drawLot()});
  /* Hills: contour lines for whatever part of the map is showing. */
  const hillBtn=L.DomUtil.create('button','ym-hill',ctl);hillBtn.type='button';hillBtn.hidden=true;L.DomEvent.disableClickPropagation(hillBtn);
  const hillName=t=>{hillBtn.textContent=t||'Hills';hillBtn.setAttribute('aria-pressed',hillsOn)};hillName();
  hillBtn.addEventListener('click',()=>{hillsOn=!hillsOn;drawHills()});
  async function drawHills(){
    const ask=++hillAsk;if(!hillsOn){hillLayer.clearLayers();hillName();return}
    if(map.getZoom()<15){hillLayer.clearLayers();hillName('Zoom in for hills');return}
    hillName('Reading hills\u2026');const b=map.getBounds();let c=null;
    try{c=await window.BoxeGround.contours([[b.getSouth(),b.getWest()],[b.getNorth(),b.getEast()]],110)}catch(e){}
    if(closed||ask!==hillAsk)return;hillLayer.clearLayers();
    if(!c){hillsOn=false;hillName('Hills not available');return}
    hillName();
    c.lines.forEach(l=>{
      const major=l.z%(c.step*5)===0;
      L.polyline(l.segs,{color:'#FFF3C4',weight:major?2.6:1.3,opacity:major?.95:.7,interactive:false,smoothFactor:0}).addTo(hillLayer);
      if(major||c.lines.length<5){const m=l.segs[Math.floor(l.segs.length/2)][0];L.marker(m,{interactive:false,keyboard:false,icon:L.divIcon({className:'ym-elev',iconSize:null,html:'<span>'+l.z+' ft</span>'})}).addTo(hillLayer)}
    });
  }
  /* Water: blue lines where rain runs, blue patches where it sits. Worked out once for the lot, or for the view if there's no lot. */
  const wetBtn=L.DomUtil.create('button','ym-hill ym-wetbtn',ctl);wetBtn.type='button';wetBtn.hidden=true;L.DomEvent.disableClickPropagation(wetBtn);
  const wetName=t=>{wetBtn.textContent=t||'Water';wetBtn.setAttribute('aria-pressed',waterOn)};wetName();
  wetBtn.addEventListener('click',()=>{waterOn=!waterOn;if(waterOn&&sel>=0&&!draw){sel=-1;redraw()}drawWater()});
  async function drawWater(){
    const ask=++waterAsk;if(!waterOn){waterLayer.clearLayers();wetInfo=null;wetFor='';wetName();if(!draw)paint();return}
    if(!lot&&map.getZoom()<16){waterOn=false;wetName('Zoom in for water');return}
    const v=map.getBounds(),ring=lot||[[v.getSouth(),v.getWest()],[v.getSouth(),v.getEast()],[v.getNorth(),v.getEast()],[v.getNorth(),v.getWest()]],key=JSON.stringify(ring);
    if(key===wetFor&&wetInfo)return;wetName('Tracing water\u2026');
    let w=null;try{const r=await window.BoxeGround.water(ring,250);w={r,ring,...window.BoxeGround.advise(r,ring,pin)}}catch(e){}
    if(closed||ask!==waterAsk)return;waterLayer.clearLayers();
    if(!w){waterOn=false;wetInfo=null;wetName('Water not available');if(!draw)paint();return}
    wetInfo=w;wetFor=key;wetName();
    L.imageOverlay(pondPicture(w.r),[unmerc(w.r.b[0],w.r.b[1]),unmerc(w.r.b[2],w.r.b[3])],{interactive:false}).addTo(waterLayer);
    streams(w.r,ring,w.min).forEach(q=>{
      L.polyline(q.pts,{color:'#0B3D66',weight:4+q.size*1.4,opacity:.55,interactive:false,smoothFactor:0}).addTo(waterLayer);
      L.polyline(q.pts,{color:'#40C4FF',weight:2+q.size*1.4,interactive:false,smoothFactor:0}).addTo(waterLayer);
      L.polyline(q.pts,{color:'#FFFFFF',weight:1.6,opacity:.9,dashArray:'3 15',className:'ym-flow',interactive:false,smoothFactor:0}).addTo(waterLayer);
    });
    if(!draw)paint();
  }
  function waterPanel(){
    if(!waterOn)return '';if(!wetInfo)return '<p class="ym-p">Tracing where rain runs\u2026</p>';
    const w=wetInfo,here=lot?'your lot':'this area',deep=w.ponds.length?Math.max(...w.ponds.map(p=>p.deep)):0;
    return '<div class="ym-wet"><p class="ym-h">Where the water goes</p><p class="ym-p">'+
      (w.most<w.min?'Rain mostly spreads out here instead of running in one place.':'Blue lines show where rain runs across '+here+'. The busiest one carries water from '+(w.open?'at least ':'about ')+landText(w.most)+' of ground.')+
      (w.ponds.length?' Blue patches are low spots where it may sit.':'')+'</p>'+
      (deep>=3?'<p class="ym-p"><b>One low spot is about '+Math.round(deep)+' ft deep.</b> Around here that can be a sinkhole, so we\u2019d look at it before anyone digs.</p>':'')+
      (w.byHouse?'<p class="ym-p">The ground seems to lead water toward the house. Worth a look next time it rains hard.</p>':'')+
      (w.spot||w.creek?'<div class="ym-tools">'+(w.spot?btn('sugrain','Put a rain garden here','chip'):'')+(w.creek?btn('sugcreek','Run a dry creek here','chip'):'')+'</div>':'')+
      '<p class="ym-fine">This is worked out from the shape of the bare ground. It can\u2019t see gutters, drains, pipes or buildings, so trust what you see when it rains.</p></div>';
  }
  function drawLot(){
    lotLayer.clearLayers();lotBtn.hidden=!lot;if(!lot)return;
    lotBtn.textContent='Lot line';lotBtn.setAttribute('aria-pressed',lotOn);
    if(!lotOn)return;
    L.polygon(lot,{color:'#1F241C',weight:5,opacity:.6,fill:false,interactive:false}).addTo(lotLayer);
    L.polygon(lot,{color:'#FFFFFF',weight:2.5,dashArray:'9 7',fill:false,interactive:false}).addTo(lotLayer);
  }
  async function findLot(lat,lng,fit){
    const ask=++lotAsk,l=await lotAt(lat,lng);if(closed||ask!==lotAsk)return;
    lot=l;drawLot();if(placed&&waterOn)drawWater();
    if(lot&&fit&&!placed){const z=map.getBoundsZoom(L.latLngBounds(lot).pad(.12));map.setView(z>=17?L.latLngBounds(lot).getCenter():[lat,lng],Math.max(17,Math.min(20,z)),{animate:false})}
    save();paint();
  }
  const dot=(cls,size)=>L.divIcon({className:'ym-dot '+cls,iconSize:[size,size],html:'<i></i>'});
  function save(){store.set({addrKey,shapes,placed,lot,place,view:[map.getCenter().lat,map.getCenter().lng,map.getZoom()]})}
  const price=opts.price||(()=>null);
  const isBig=s=>s.g&&GARDENS[s.g].type==='beds'&&measure(s)>opts.bigBed;
  const pathOf=s=>s.path&&isBig(s)?opts.pathFeet(measure(s)):0;
  const isField=s=>s.g==='meadow'&&measure(s)>opts.bigField;
  const fieldOf=s=>s.field&&isField(s)?measure(s):0;
  /* The form's project type for a shape, and one shape's own price. */
  const typeOf=s=>s.g?GARDENS[s.g].type:opts.typeOf(s.tool);
  const asLine=s=>({tool:s.tool,n:Math.round(measure(s)),o:s.o||{},steep:s.e&&!s.e.none?s.e.steep:undefined});
  const jobPrice=s=>opts.job(typeOf(s),[asLine(s)]);
  /* One range for the whole drawing, added up the way the form does it. */
  function together(){
    const by={};shapes.forEach(s=>{const k=typeOf(s);if(k&&s.tool!=='coop')(by[k]=by[k]||[]).push(s)});
    const ps=Object.keys(by).map(k=>opts.isJob(k)?opts.job(k,by[k].map(asLine)):price(k,by[k].map(measure),by[k].reduce((t,s)=>t+pathOf(s),0),by[k].reduce((t,s)=>t+fieldOf(s),0)));
    const ok=ps.filter(Boolean);
    return ok.length?{low:ok.reduce((a,p)=>a+p.low,0),high:ok.reduce((a,p)=>a+p.high,0),part:ok.length<ps.length||ok.some(p=>p.part)}:null;
  }
  /* The choices for a fence, trail, deck and so on. The first group carries prices. */
  function choices(s){
    const list=choicesFor(s),o=s.o||{};
    return list.map((c,n)=>'<p class="ym-p ym-ask">'+c.ask+'</p><div class="ym-opts" role="group" aria-label="'+esc(c.ask)+'">'+c.v.map(v=>{
      const p=n===0&&c.f!=='terrain'?opts.job(typeOf(s),[{...asLine(s),o:{...o,[c.f]:v[0]}}]):null;
      return '<button type="button" class="ym-opt" data-a="opt" data-f="'+c.f+'" data-v="'+v[0]+'" aria-pressed="'+(o[c.f]===v[0])+'"><b>'+esc(v[1])+'</b>'+(v[2]?'<small>'+esc(v[2])+'</small>':'')+(n===0&&c.f!=='terrain'?'<em>'+(p?money(p):'Let\u2019s talk')+'</em>':'')+'</button>';
    }).join('')+'</div>').join('');
  }
  const PLAIN=['creek','drive','washdeck','build'];
  function jobPanel(s){
    if(s.tool==='coop')return groundNote(s);
    if(!opts.isJob(opts.typeOf(s.tool)))return '';
    const p=jobPrice(s);
    return groundNote(s)+choices(s)+(PLAIN.includes(s.tool)?'<p class="ym-sum">Rough price: <strong>'+(p?money(p):'Let\u2019s talk')+'</strong></p>':'')+
      (s.tool==='mow'&&p?'<p class="ym-fine">'+(s.o&&s.o.freq==='once'?'One visit.':'For the whole season, April through October. About '+opts.perVisit(asLine(s))+' a visit.')+'</p>':'')+
      (s.tool==='wall'&&s.o&&s.o.tall==='4'?'<p class="ym-p">Walls this tall often need an engineer, so we price them with you.</p>':'')+'<p class="ym-fine">'+FINE+'</p>';
  }
  async function readGround(s){
    if(s.tool==='tree')return;const k=s.e&&s.e.k;await measureGround(s);if(closed||!shapes.includes(s))return;
    if(!s.e||s.e.k!==k||wantsWater(s)){save();if(shapes[sel]===s)redraw();if(!draw)paint()}
  }
  /* Bigger planted beds: say what changes, and offer a path. */
  const tooBig=s=>s.g&&s.g!=='meadow'&&!price(GARDENS[s.g].type,[measure(s)]);
  function bigBed(s){
    const swap='<button type="button" class="ym-b chip" data-a="garden" data-g="meadow">Make it a seeded meadow</button>',shady=s.g==='shade';
    if(tooBig(s))return '<div class="ym-big"><p class="ym-p">That\u2019s a lot of ground to plant by hand, so we\u2019d price it with you.'+(shady?'':' A seeded meadow covers this much space for far less.')+'</p>'+(shady?'':swap)+'</div>';
    if(isField(s))return '<div class="ym-big"><p class="ym-p">Is this mowed lawn, or open ground like a field or pasture? Open ground costs a lot less.</p>'+
      '<button type="button" class="ym-b chip" data-a="field" aria-pressed="'+!!s.field+'">'+(s.field?'\u2713 Open field or pasture':'It\u2019s open field or pasture')+'</button></div>';
    if(!isBig(s))return '';
    const ft=opts.pathFeet(measure(s));
    /* Past this size, seed makes more sense than plants. Not for shade: meadows need sun. */
    const m=!shady&&measure(s)>opts.meadowOver?price('conversion',[measure(s)]):null;
    return '<div class="ym-big">'+(m?'<p class="ym-p"><b>For a space this big, think about a meadow.</b> It\u2019s grown from seed, so it runs about '+money(m).replace(/^About /,'')+'. It needs sun and takes about three years to fill in.</p>'+swap:'')+'<p class="ym-p">At this size the plants sit a bit farther apart, with wood chips where you walk.</p>'+
      '<button type="button" class="ym-b chip" data-a="path" aria-pressed="'+!!s.path+'">'+(s.path?'\u2713 Path through it':'+ Add a path through it')+' <small>about '+ft+' ft</small></button></div>';
  }
  function cards(s){
    return '<p class="ym-p ym-ask">What would you like here?</p><div class="ym-cards" role="group" aria-label="Garden types">'+gardenOrder(s.tool).map(k=>{
      const g=GARDENS[k],p=price(g.type,[measure(s)],g.type==='beds'&&s.path&&measure(s)>opts.bigBed?opts.pathFeet(measure(s)):0,k==='meadow'&&s.field&&measure(s)>opts.bigField?measure(s):0);
      return '<button type="button" class="ym-card" data-a="garden" data-g="'+k+'" aria-pressed="'+(s.g===k)+'"><img src="/images/plans/'+g.img+'" alt="" width="150" height="100"><b>'+esc(g.label)+'</b><small>'+esc(g.sub)+'</small><em>'+(p?money(p):'Let\u2019s talk')+'</em></button>';
    }).join('')+'</div>';
  }
  /* Finish later, on this device or another. No account and nothing sent to us. */
  const myLink=()=>toLink(shapes,place||(opts.address?{address:opts.address,city:opts.city}:null));
  function linkPanel(){
    if(!linkOn)return '<div class="ym-tools">'+btn('link','Save it for later','chip')+'</div>';
    const u=myLink(),mail='mailto:?subject='+encodeURIComponent('My yard drawing')+'&body='+encodeURIComponent('Open my yard drawing:\n\n'+u+'\n');
    return '<div class="ym-big ym-link"><p class="ym-p"><b>This link opens your drawing on any phone or computer.</b> Send it to yourself, or to whoever you\u2019re planning with.</p><div class="ym-tools">'+
      (navigator.share?btn('sharelink','Share the link','chip'):'')+btn('copylink','Copy the link','chip')+'<a class="ym-b chip" href="'+esc(mail)+'">Email it</a></div>'+
      '<p class="ym-p" role="status">'+esc(linkMsg)+'</p><p class="ym-fine">Anyone with the link can see your address and drawing.</p></div>';
  }
  const FINE='A rough range, not a quote. Slopes, soil and access can add cost.';
  function redraw(){
    group.clearLayers();
    if(pin&&!placed)L.marker(pin,{icon:dot('house',34),keyboard:false,interactive:false}).addTo(group);
    shapes.forEach((s,i)=>{
      const t=TOOLS[s.tool],on=i===sel;
      if(t.unit==='pin'){
        const m=L.marker(s.pts[0],{icon:dot('tree'+(s.tool==='coop'?' coop':s.remove?' cut':'')+(on?' on':''),36),draggable:on&&!draw,title:t.label}).addTo(group);
        m.on('click',e=>{if(draw)tap(e.latlng);else pick(i)});
        m.on('dragend',()=>{const p=m.getLatLng();s.pts[0]=[p.lat,p.lng];save();paint();readGround(s)});
        return;
      }
      const st={color:t.color,weight:on?5:3,fillColor:t.color,fillOpacity:on?.38:.26,bubblingMouseEvents:false};
      const casing=(t.unit==='line'?L.polyline:L.polygon)(s.pts,{color:'#1F241C',weight:(on?5:3)+3,fill:false,interactive:false,opacity:.75}).addTo(group);
      const lay=(t.unit==='line'?L.polyline(s.pts,{...st,weight:on?6:4}):L.polygon(s.pts,st)).addTo(group);
      lay.on('click',e=>{if(draw)tap(e.latlng);else pick(i)});
      /* Stretches too steep for a trail. */
      if(s.tool==='trail'&&s.e&&s.e.bad&&s.e.k===groundKey(s))s.e.bad.forEach(b=>L.polyline(b,{color:'#FF5A1F',weight:on?7:5,interactive:false}).addTo(group));
      const half=Math.max(0,Math.floor(s.pts.length/2)-1),mid=t.unit==='line'?[0,1].map(q=>(s.pts[half][q]+s.pts[half+1][q])/2):null;
      const at=mid||lay.getBounds().getCenter();
      const tag=L.marker(at,{interactive:false,keyboard:false,icon:L.divIcon({className:'ym-tag',iconSize:null,html:'<span>'+esc(sizeText(s))+'</span>'})}).addTo(group);
      if(on&&!draw)s.pts.forEach((p,j)=>{
        const h=L.marker(p,{icon:dot('corner',44),draggable:true,keyboard:false}).addTo(group);
        h.on('drag',()=>{const q=h.getLatLng();s.pts[j]=[q.lat,q.lng];lay.setLatLngs(s.pts);casing.setLatLngs(s.pts);
          tag.getElement().innerHTML='<span>'+esc(sizeText(s))+'</span>'});
        h.on('dragend',()=>{if(s.path&&measure(s)<=opts.bigBed)delete s.path;if(s.field&&!isField(s))delete s.field;save();redraw();paint();readGround(s)});
      });
    });
    if(draw&&draw.pts.length){
      const t=TOOLS[draw.tool];
      L.polyline(draw.pts,{color:'#1F241C',weight:7,opacity:.75,interactive:false}).addTo(group);
      (t.unit==='area'&&draw.pts.length>2?L.polygon:L.polyline)(draw.pts,{color:t.color,weight:4,fillOpacity:.25,interactive:false}).addTo(group);
      draw.pts.forEach((p,j)=>{
        const first=j===0&&t.unit==='area'&&draw.pts.length>2;
        const m=L.marker(p,{icon:dot('corner'+(first?' first':''),first?44:22),interactive:first,keyboard:false}).addTo(group);
        if(first)m.on('click',finish);
      });
    }
  }
  /* The panel grows after drawing, so keep the shape in the part of the map still showing. */
  function show(list){
    const pts=list.flatMap(x=>x.pts);if(!pts.length)return;
    const b=L.latLngBounds(pts);if(!map.getBounds().pad(-.06).contains(b))map.fitBounds(b.pad(.25),{maxZoom:Math.min(21,map.getZoom()),animate:false});
  }
  function tap(ll){
    if(!draw)return;
    const p=[ll.lat,ll.lng];
    if(TOOLS[draw.tool].unit==='pin'){if(draw.tool==='coop'){shapes=shapes.filter(x=>x.tool!=='coop');const c={tool:'coop',pts:[p]};shapes.push(c);sel=shapes.length-1;draw=null;readGround(c)}else shapes.push({tool:draw.tool,pts:[p],remove:false});save()}
    else draw.pts.push(p);
    msg='';redraw();paint();
  }
  function finish(){
    if(!draw)return;
    const t=TOOLS[draw.tool],need=t.unit==='area'?3:2;
    if(t.unit!=='pin'){
      if(draw.pts.length<need)return;
      shapes.push({tool:draw.tool,pts:draw.pts});sel=shapes.length-1;
      msg=t.unit==='area'&&crosses(draw.pts)?'This outline crosses itself, so the size may be off. Drag the corners to fix it.':'';
    }
    draw=null;save();redraw();paint();show(sel>=0?[shapes[sel]]:shapes);if(sel>=0)readGround(shapes[sel]);
  }
  function pick(i){sel=sel===i?-1:i;msg='';redraw();paint();show(sel>=0?[shapes[sel]]:shapes)}
  map.on('click',e=>{if(draw)tap(e.latlng);else if(sel>=0)pick(sel)});
  map.on('moveend',()=>{if(placed)save();if(hillsOn)drawHills()});

  function goTo(h){if(closed)return;pin=[h.lat,h.lng];found=[];msg='';map.setView(pin,19);place=h.label?{address:h.label.split(', ')[0],city:h.label.split(', ')[1]||'',typed}:null;lot=null;drawLot();findLot(h.lat,h.lng,true);redraw();paint()}
  async function search(q){
    q=String(q||'').trim();typed=q.toLowerCase()!==addrKey;if(!q){msg='Type a street address first.';paint();return}
    busy=true;msg='';found=[];pin=null;place=null;lot=null;lotAsk++;drawLot();redraw();paint(q);
    try{
      const r=await lookup(q,opts.city);busy=false;
      if(r.length===1){goTo(r[0]);return}
      if(r.length)found=r;else msg='We couldn\u2019t find that address. Drag and zoom the map to your place, then tap \u201cStart drawing\u201d.';
    }catch(e){busy=false;msg='The address search isn\u2019t answering. Drag and zoom the map to your place, then tap \u201cStart drawing\u201d.'}
    paint(q);
  }
  function locate(){
    if(!navigator.geolocation){msg='This phone or browser can\u2019t share its location.';paint();return}
    busy=true;msg='';paint();
    navigator.geolocation.getCurrentPosition(p=>{busy=false;goTo({lat:p.coords.latitude,lng:p.coords.longitude})},
      ()=>{busy=false;msg='We couldn\u2019t get your location. Search the address or drag the map instead.';paint()},{enableHighAccuracy:true,timeout:12000});
  }
  const btn=(a,label,cls,attr)=>'<button type="button" class="ym-b '+(cls||'')+'" data-a="'+a+'" '+(attr||'')+'>'+label+'</button>';
  function paint(q){
    if(closed)return;
    const wasCards=sheet.querySelector('.ym-cards'),slid=wasCards?wasCards.scrollLeft:0,down=sheet.scrollTop;
    const note=msg?'<p class="ym-msg" role="alert">'+esc(msg)+'</p>':'';
    const key=placed+'|'+(draw?draw.tool:'')+'|'+sel,same=key===lastKey;lastKey=key;hillBtn.hidden=wetBtn.hidden=!placed;
    let h;
    if(!placed){
      const cur=dlg.querySelector('#ymQ'),val=q!==undefined?q:cur?cur.value:(opts.address||'');
      h='<form class="ym-find"><label for="ymQ">1. Find your home</label><div class="ym-row"><input id="ymQ" type="text" value="'+esc(val)+'" placeholder="Street address" autocomplete="street-address">'+
        '<button class="ym-b" type="submit"'+(busy?' disabled':'')+'>'+(busy?'Looking\u2026':'Find')+'</button></div></form>'+note+(busy&&!note?'<p class="ym-p" role="status">Finding your address on the map.</p>':'')+
        (found.length?'<p class="ym-p">Which one is it?</p><div class="ym-list">'+found.map((f,i)=>btn('hit',esc(f.label),'line','data-i="'+i+'"')).join('')+'</div>':'')+
        (pin?'<p class="ym-p">Is this your place? You can drag the map if it\u2019s a little off.'+(lot?' The lot is about '+lotText(lot)+'.':'')+'</p>'+(lot?'<p class="ym-fine">The dashed property line is approximate, from county records. It isn\u2019t a survey.</p>':''):'')+
        '<div class="ym-row end">'+btn('locate','Use my location','ghost',busy?'disabled':'')+btn('place','Start drawing',pin?'':'ghost')+'</div>';
    }else if(draw){
      const t=TOOLS[draw.tool],n=draw.pts.length,need=t.unit==='area'?3:2,live=n>=need?sizeText({tool:draw.tool,pts:draw.pts}):'';
      const pins=shapes.filter(s=>s.tool===draw.tool).length;
      h='<p class="ym-h">'+esc(t.label)+(live?' <strong>'+live+'</strong>':'')+'</p><p class="ym-p">'+
        (draw.tool==='coop'?'Tap where the coop would go.':t.unit==='pin'?'Tap each tree that matters.'+(pins?' '+pins+' so far.':''):n===0?(t.unit==='area'?'Tap each corner of the area.':'Tap along the line, from one end to the other.'):
         n<need?'Keep going. Tap the next '+(t.unit==='area'?'corner.':'point.'):t.unit==='area'?'Tap more corners, or tap Done.':'Tap more points, or tap Done.')+' Drag to move the map.</p>'+note+
        '<div class="ym-row end">'+btn('cancel',t.unit==='pin'?'Back':'Cancel','ghost')+btn('undo','Undo','ghost',(t.unit==='pin'?pins:n)?'':'disabled')+btn('done','Done','',t.unit==='pin'||n>=need?'':'disabled')+'</div>';
    }else if(sel>=0&&shapes[sel]){
      const s=shapes[sel],t=TOOLS[s.tool];
      h='<p class="ym-h">'+esc(t.label)+' <strong>'+esc(s.tool==='coop'?'':t.unit==='pin'?(s.remove?'Remove it':'Keep it'):sizeText(s))+'</strong></p><p class="ym-p">'+(t.unit==='pin'?'Drag the pin to move it.':t.unit==='line'?'Drag any white dot to move the line.':'Drag any white dot to fix a corner.')+'</p>'+note+(CAN_PICK.includes(s.tool)?cards(s)+groundNote(s)+bigBed(s)+(s.g?'<p class="ym-fine">'+FINE+'</p>':''):jobPanel(s))+
        '<div class="ym-row end stick">'+btn('del','Delete','ghost')+(s.tool==='tree'?btn('cut',s.remove?'Keep this tree':'Remove this tree','ghost'):'')+btn('ok',(CAN_PICK.includes(s.tool)&&!s.g)||(CHOICES[s.tool]&&!(s.o||{})[CHOICES[s.tool][0].f])?'Not sure yet':'Looks good')+'</div>';
    }else{
      const sum=together();
      h=waterPanel()+'<p class="ym-h">'+(shapes.length?'2. Add another, or finish up':'2. What do you want to draw?')+'</p><div class="ym-tools">'+
        (moreOn?tools.concat(extra):tools).map(k=>btn('tool','<i style="background:'+TOOLS[k].color+'"></i>'+esc(TOOLS[k].label),'chip','data-t="'+k+'"')).join('')+(extra.length&&!moreOn?btn('more','More\u2026','chip'):'')+'</div>'+note+
        (shapes.length?'<div class="ym-list two">'+shapes.map((s,i)=>btn('pick','<span>'+esc(nameOf(s))+'</span><span>'+esc(sizeText(s))+'</span>','line','data-i="'+i+'"')).join('')+'</div>':'')+
        (sum?'<p class="ym-sum">So far: <strong>'+money(sum)+'</strong></p><p class="ym-fine">'+(sum.part?'Areas marked \u201cLet\u2019s talk\u201d aren\u2019t in this total. ':'')+FINE+'</p>':'')+
        '<div class="ym-row end stick">'+btn(shapes.length?'clear':'back',shapes.length?(confirmClear?'Tap again to erase it all':'Start over'):'Different address','ghost')+btn('save','Use this drawing','',shapes.length?'':'disabled')+'</div>';
      if(shapes.length)h=h.replace('<div class="ym-row end stick">',()=>linkPanel()+'<div class="ym-row end stick">');
    }
    sheet.innerHTML=h;
    const nowCards=sheet.querySelector('.ym-cards');if(nowCards&&wasCards)nowCards.scrollLeft=slid;if(same)sheet.scrollTop=down;
    dlg.classList.toggle('drawing',!!draw);
    map.invalidateSize({pan:false});
  }
  sheet.addEventListener('submit',e=>{e.preventDefault();search(dlg.querySelector('#ymQ').value)});
  dlg.addEventListener('click',e=>{
    const b=e.target.closest('[data-a]');if(!b)return;
    const a=b.dataset.a;if(a!=='clear')confirmClear=false;
    if(a==='close')close();
    else if(a==='hit')goTo(found[+b.dataset.i]);
    else if(a==='locate')locate();
    else if(a==='place'){placed=true;msg='';const c=map.getCenter();if(!pin||!map.getBounds().contains(pin)){place=null;pin=null;findLot(c.lat,c.lng)}else if(waterOn)drawWater();if(map.getZoom()<17)map.setZoom(18);save();redraw();paint()}
    else if(a==='back'){placed=false;msg='';redraw();paint()}
    else if(a==='more'){moreOn=true;paint()}
    else if(a==='sugrain'||a==='sugcreek'){const rain=a==='sugrain',from=rain?wetInfo.spot:wetInfo.creek;shapes.push({tool:rain?'wet':'creek',...(rain?{g:'rain'}:{}),pts:from.pts.map(p=>[p[0],p[1]])});sel=shapes.length-1;msg='';save();redraw();paint();show([shapes[sel]]);readGround(shapes[sel])}
    else if(a==='opt'){const x=shapes[sel],f=b.dataset.f,v=b.dataset.v;x.o=x.o||{};if(x.o[f]===v)delete x.o[f];else x.o[f]=v;save();paint();const again=sheet.querySelector('[data-f="'+f+'"][data-v="'+v+'"]');if(again)again.focus({preventScroll:true})}
    else if(a==='tool'){draw={tool:b.dataset.t,pts:[]};sel=-1;msg='';redraw();paint();if(/^(trail|creek|wall)$/.test(draw.tool)&&!hillsOn){hillsOn=true;drawHills()}}
    else if(a==='undo'){
      if(TOOLS[draw.tool].unit==='pin'){for(let i=shapes.length-1;i>=0;i--)if(shapes[i].tool===draw.tool){shapes.splice(i,1);break}save()}else draw.pts.pop();
      redraw();paint()}
    else if(a==='cancel'){draw=null;msg='';redraw();paint()}
    else if(a==='done')finish();
    else if(a==='pick'){sel=+b.dataset.i;const s=shapes[sel];if(TOOLS[s.tool].unit==='pin')map.panTo(s.pts[0]);else map.fitBounds(L.latLngBounds(s.pts).pad(.4),{maxZoom:21});redraw();paint()}
    else if(a==='ok'){sel=-1;msg='';redraw();paint();show(shapes)}
    else if(a==='del'){shapes.splice(sel,1);sel=-1;msg='';save();redraw();paint()}
    else if(a==='garden'){const x=shapes[sel],k=b.dataset.g;if(x.g===k)delete x.g;else x.g=k;if(!x.g||GARDENS[x.g].type!=='beds')delete x.path;if(x.g!=='meadow')delete x.field;save();paint();if(x.g==='rain')readGround(x);const again=sheet.querySelector('[data-g="'+k+'"]');if(again)again.focus({preventScroll:true});if(isBig(x)||isField(x)||tooBig(x))sheet.scrollTop=sheet.scrollHeight}
    else if(a==='path'||a==='field'){const x=shapes[sel];if(x[a])delete x[a];else x[a]=true;save();paint();const again=sheet.querySelector('[data-a='+a+']');if(again)again.focus({preventScroll:true})}
    else if(a==='cut'){shapes[sel].remove=!shapes[sel].remove;save();redraw();paint()}
    else if(a==='clear'){if(!confirmClear){confirmClear=true;paint();return}confirmClear=false;shapes=[];sel=-1;save();redraw();paint()}
    else if(a==='link'){linkOn=true;linkMsg='';paint();if(opts.track)opts.track('yard-link');sheet.scrollTop=sheet.scrollHeight}
    else if(a==='sharelink')navigator.share({title:'My yard drawing',url:myLink()}).catch(()=>{});
    else if(a==='copylink'){const u=myLink(),say=t=>{linkMsg=t;if(!closed)paint()};
      (navigator.clipboard?navigator.clipboard.writeText(u):Promise.reject()).then(()=>say('Copied. Paste it into a text or email.')).catch(()=>{const i=document.createElement('input');i.value=u;dlg.appendChild(i);i.select();let ok=false;try{ok=document.execCommand('copy')}catch(e){}i.remove();say(ok?'Copied. Paste it into a text or email.':'Copying didn\u2019t work here. Try Email it instead.')})}
    else if(a==='save'){const out=JSON.parse(JSON.stringify(shapes));const found={place,lot};close();opts.onSave(out,found)}
  });
  /* The map is torn down a moment later, so a zoom that is still moving can finish. */
  function close(){closed=true;document.documentElement.style.overflow='';dlg.close();dlg.remove();setTimeout(()=>map.remove(),600)}
  dlg.addEventListener('cancel',e=>{e.preventDefault();if(draw){draw=null;redraw();paint()}else close()});

  /* Pick up where they left off, if it's the same address. */
  const old=store.get(),mine=old&&(!addrKey||!old.addrKey||old.addrKey===addrKey)&&old.shapes.length?old:null;
  const back=opts.start&&opts.start.length?{shapes:opts.start,view:mine&&mine.view}:mine;
  if(back){
    shapes=JSON.parse(JSON.stringify(back.shapes)).filter(s=>TOOLS[s.tool]).map(s=>{if(s.g&&!GARDENS[s.g])delete s.g;return s});placed=true;
    if(back.view)map.setView([back.view[0],back.view[1]],back.view[2]);else map.fitBounds(L.latLngBounds(shapes.flatMap(s=>s.pts)).pad(.4),{maxZoom:20});
  }
  if(back){place=opts.place||mine&&mine.place||null;lot=opts.lot||mine&&mine.lot||null;if(lot)drawLot();else if(shapes.length)findLot(shapes[0].pts[0][0],shapes[0].pts[0][1])}
  redraw();paint();if(back&&waterOn&&lot)drawWater();
  if(!back&&opts.address)search(opts.address);
}

/* Low spots as a small see-through picture, one pixel per cell. */
function pondPicture(r){
  const c=document.createElement('canvas');c.width=r.w;c.height=r.h;const g=c.getContext('2d'),d=g.createImageData(r.w,r.h);
  r.ponds.forEach(p=>p.cells.forEach(k=>{d.data.set([41,121,255,Math.min(190,90+r.deep(k)*80)],k*4)}));g.putImageData(d,0,0);return c.toDataURL();
}
/* The stream pieces on or near a lot. */
function streams(r,ring,min){
  const la=ring.map(p=>p[0]),ln=ring.map(p=>p[1]),k=110/FT/R*180/Math.PI,b=[Math.min(...la)-k,Math.min(...ln)-k*1.3,Math.max(...la)+k,Math.max(...ln)+k*1.3];
  return r.runs(min).filter(q=>q.pts.length>1&&q.pts.some(p=>p[0]>b[0]&&p[0]<b[2]&&p[1]>b[1]&&p[1]<b[3]));
}
async function paintWater(g,b,res,ring){
  const r=await window.BoxeGround.water(ring,250),px=p=>{const m=merc(p[0],p[1]);return [(m[0]-b[0])/res,(b[3]-m[1])/res]},min=window.BoxeGround.advise(r,ring).min;
  const im=new Image();await new Promise(ok=>{im.onload=im.onerror=ok;im.src=pondPicture(r)});
  g.drawImage(im,(r.b[0]-b[0])/res,(b[3]-r.b[3])/res,(r.b[2]-r.b[0])/res,(r.b[3]-r.b[1])/res);g.lineCap='round';
  streams(r,ring,min).forEach(q=>[['rgba(11,61,102,.6)',6],['#40C4FF',3]].forEach(([c,w])=>{g.beginPath();q.pts.map(px).forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.strokeStyle=c;g.lineWidth=w+q.size*1.8;g.stroke()}));
}
/* Contour lines painted on a picture. */
async function paintHills(g,b,res){
  const c=await window.BoxeGround.contours([unmerc(b[0],b[1]),unmerc(b[2],b[3])],130);
  c.lines.forEach(l=>{const major=l.z%(c.step*5)===0;g.strokeStyle='#FFF3C4';g.globalAlpha=major?.95:.6;g.lineWidth=major?3.5:1.8;g.beginPath();
    l.segs.forEach(q=>q.forEach((p,i)=>{const m=merc(p[0],p[1]),x=(m[0]-b[0])/res,y=(b[3]-m[1])/res;i?g.lineTo(x,y):g.moveTo(x,y)}));g.stroke();g.globalAlpha=1;
    if(major||c.lines.length<5){const p=l.segs[Math.floor(l.segs.length/2)][0],m=merc(p[0],p[1]);g.font='700 20px "Archivo Narrow",Arial,sans-serif';g.textAlign='center';g.fillStyle='#1F241C';g.fillText(l.z+' ft',(m[0]-b[0])/res+1.5,(b[3]-m[1])/res+1.5);g.fillStyle='#FFF3C4';g.fillText(l.z+' ft',(m[0]-b[0])/res,(b[3]-m[1])/res)}});
}
const unmerc=(x,y)=>[(2*Math.atan(Math.exp(y/R))-Math.PI/2)*180/Math.PI,x/R*180/Math.PI];

/* ---- the picture that goes to Drive with the request ---- */
let last={key:'',cv:null};
/* The aerial with the drawing on it, 1400 x 1050. Kept so the yard plan doesn't fetch it twice. */
async function drawMap(shapes,lot){
  const key=JSON.stringify([shapes,lot]);if(last.key===key)return last.cv;
  const drawnPts=shapes.flatMap(s=>s.pts).map(p=>merc(p[0],p[1]));
  /* Show the whole lot too, unless it's so big that the drawing would get lost. */
  const wide1=q=>Math.max(...q.map(p=>p[0]))-Math.min(...q.map(p=>p[0]))+Math.max(...q.map(p=>p[1]))-Math.min(...q.map(p=>p[1])),lotPts=(lot||[]).map(p=>merc(p[0],p[1])),pts=lot&&wide1(drawnPts.concat(lotPts))<Math.max(90,wide1(drawnPts)*3)?drawnPts.concat(lotPts):drawnPts;
  let x0=Math.min(...pts.map(p=>p[0])),x1=Math.max(...pts.map(p=>p[0])),y0=Math.min(...pts.map(p=>p[1])),y1=Math.max(...pts.map(p=>p[1]));
  const cx=(x0+x1)/2,cy=(y0+y1)/2,W=1400,H=1050,wide=Math.max((x1-x0)*1.35,(y1-y0)*1.35*W/H,45);
  const res=Math.max(wide/W,.04),b=[cx-res*W/2,cy-res*H/2,cx+res*W/2,cy+res*H/2];
  /* Ask for no finer than the photos really are, then enlarge. */
  const k=Math.min(1,res/.075),src=URL.createObjectURL(await photo(b,Math.round(W*k),Math.round(H*k)));
  const im=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=src});
  const cv=document.createElement('canvas');cv.width=W;cv.height=H;const g=cv.getContext('2d');
  g.drawImage(im,0,0,W,H);URL.revokeObjectURL(src);
  const px=p=>{const m=merc(p[0],p[1]);return [(m[0]-b[0])/res,(b[3]-m[1])/res]};
  g.lineJoin='round';
  if(shapes.some(s=>/^(trail|creek|wall)$/.test(s.tool)))await paintHills(g,b,res).catch(()=>{});
  if(shapes.some(wantsWater))await paintWater(g,b,res,lot||[unmerc(b[0],b[1]),unmerc(b[2],b[1]),unmerc(b[2],b[3]),unmerc(b[0],b[3])]).catch(()=>{});
  if(lot){const line=(w,c,d)=>{g.beginPath();lot.map(px).forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.closePath();g.setLineDash(d);g.lineWidth=w;g.strokeStyle=c;g.stroke()};line(7,'rgba(31,36,28,.6)',[]);line(3,'#FFFFFF',[16,12]);g.setLineDash([])}
  shapes.forEach(s=>{
    const t=TOOLS[s.tool],q=s.pts.map(px);
    if(t.unit==='pin'){g.beginPath();g.arc(q[0][0],q[0][1],15,0,7);g.fillStyle=s.remove?'#D2602F':t.color;/* trees and the coop spot */g.fill();g.lineWidth=4;g.strokeStyle='#1F241C';g.stroke();return}
    g.beginPath();q.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));
    if(t.unit==='area'){g.closePath();g.globalAlpha=.28;g.fillStyle=t.color;g.fill();g.globalAlpha=1}
    g.lineWidth=9;g.strokeStyle='#1F241C';g.stroke();g.lineWidth=5;g.strokeStyle=t.color;g.stroke();
    if(s.tool==='trail'&&s.e&&s.e.bad)s.e.bad.forEach(l=>{g.beginPath();l.map(px).forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));g.lineWidth=6;g.strokeStyle='#FF5A1F';g.stroke()});
  });
  g.textAlign='center';g.textBaseline='middle';g.font='700 24px "Archivo Narrow",Arial,sans-serif';
  shapes.forEach((s,i)=>{
    const u=TOOLS[s.tool].unit,q=s.pts.map(px),c=u==='area'?[q.reduce((a,p)=>a+p[0],0)/q.length,q.reduce((a,p)=>a+p[1],0)/q.length]:u==='line'?[0,1].map(k=>(q[Math.floor(q.length/2)-1][k]+q[Math.floor(q.length/2)][k])/2):[q[0][0],q[0][1]-34];
    g.fillStyle='#1F241C';g.beginPath();g.arc(c[0],c[1],19,0,7);g.fill();g.fillStyle='#FFFFFF';g.fillText(i+1,c[0],c[1]+1);
  });
  /* scale bar in true ground feet */
  const lat=shapes[0].pts[0][0],ftPx=res*Math.cos(rad(lat))*FT,bar=[10,20,50,100,200,500,1000].filter(f=>f/ftPx<W*.3).pop()||10,bw=bar/ftPx;
  g.fillStyle='rgba(31,36,28,.8)';g.fillRect(20,H-142,bw+40,44);g.fillStyle='#FFFFFF';g.fillRect(40,H-110,bw,4);g.fillText(bar+' ft',40+bw/2,H-126);
  g.fillStyle='rgba(31,36,28,.8)';g.fillRect(W-88,84,56,76);g.fillStyle='#FFFFFF';g.fillText('N',W-60,104);g.beginPath();g.moveTo(W-60,118);g.lineTo(W-72,150);g.lineTo(W-48,150);g.fill();
  last={key,cv};return cv;
}
const toJpeg=async(cv,max)=>{for(const q of [.88,.75,.6,.45]){const o=await new Promise(z=>cv.toBlob(z,'image/jpeg',q));if(o&&o.size<max)return o}throw new Error('photo')};
async function picture(shapes,address,lot){
  const map=await drawMap(shapes,lot),W=map.width,H=map.height,cols=2,lh=34;
  const rows=shapes.map((s,i)=>(i+1)+'  '+nameOf(s)+': '+sizeText(s));if(shapes.some(wantsWater))rows.push('Blue lines: where rain runs, from lidar');if(lot)rows.push('Dashed line: property line, approximate ('+lotText(lot)+')');
  const cv=document.createElement('canvas');cv.width=W;cv.height=H+70+Math.ceil(rows.length/cols)*lh;const g=cv.getContext('2d');
  g.fillStyle='#FBF8F0';g.fillRect(0,0,cv.width,cv.height);g.drawImage(map,0,0);g.textBaseline='middle';
  g.textAlign='left';g.fillStyle='#1F241C';g.font='700 28px "Archivo Narrow",Arial,sans-serif';g.fillText('Drawn by the customer: '+address,24,H+30);
  g.font='24px "Archivo Narrow",Arial,sans-serif';rows.forEach((t,i)=>g.fillText(t,24+(i%cols)*W/cols,H+68+Math.floor(i/cols)*lh));
  return toJpeg(cv,1300000);
}

/* ---- the one-page yard plan the customer keeps: letter size, 1700 x 2200 ---- */
const loadImg=u=>new Promise(ok=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>ok(null);i.src=u});
async function plan(o){
  const W=1700,H=2200,M=90,A='"Archivo Narrow",Arial,sans-serif',mono='"IBM Plex Mono",monospace',ink='#1F241C',rust='#C2491B',soft='#4F5246';
  const gardens=[...new Set(o.shapes.map(s=>s.g).filter(Boolean))].slice(0,4);
  const fonts=document.fonts?Promise.all(['700 40px "Archivo Narrow"','400 30px "Archivo Narrow"','400 24px "IBM Plex Mono"','400 50px Kalam'].map(f=>document.fonts.load(f).catch(()=>0))):0;
  const [map,logo]=await Promise.all([drawMap(o.shapes,o.lot),loadImg('/images/boxe-logo-600.png'),fonts]);
  const pics=await Promise.all(gardens.map(k=>loadImg('/images/plans/'+GARDENS[k].img)));
  const cv=document.createElement('canvas');cv.width=W;cv.height=H;const g=cv.getContext('2d');
  const text=(t,x,y,font,color,align,max)=>{g.font=font;g.fillStyle=color||ink;g.textAlign=align||'left';g.textBaseline='alphabetic';if(max)while(t.length>4&&g.measureText(t).width>max)t=t.slice(0,-2).trimEnd()+'\u2026';g.fillText(t,x,y)};
  const wrap=(t,x,y,font,color,max,lh,lines)=>{g.font=font;let l='',n=0;t.split(' ').forEach(w=>{if(l&&g.measureText(l+' '+w).width>max){if(n<lines-1){text(l,x,y,font,color);y+=lh;n++;l=w}else l+=' '+w}else l=l?l+' '+w:w});text(l,x,y,font,color,'left',max);return y+lh};
  g.fillStyle='#F2EDE0';g.fillRect(0,0,W,H);g.strokeStyle='rgba(47,74,44,.09)';g.lineWidth=2;g.beginPath();for(let x=0;x<W;x+=50){g.moveTo(x,0);g.lineTo(x,H)}for(let y=0;y<H;y+=50){g.moveTo(0,y);g.lineTo(W,y)}g.stroke();
  /* heading */
  if(logo)g.drawImage(logo,W-M-190,54,190,190*logo.height/logo.width);
  text('YARD PLAN  /  '+new Date().toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}).toUpperCase(),M,104,'24px '+mono,soft);
  text(o.address,M,184,'700 76px '+A,ink,'left',W-2*M-230);
  if(o.lot)text('Lot is about '+lotText(o.lot),M,232,'32px '+A,soft);
  /* map */
  const mw=W-2*M,mh=Math.round(mw*.66),sy=(map.height-map.width*.66)/2;let y=280;
  /* The map keeps its 4:3 shape; only spare edge above and below is trimmed. */
  g.fillStyle='#FFFFFF';g.fillRect(M-14,y-14,mw+28,mh+28);g.drawImage(map,0,Math.max(0,sy),map.width,map.width*mh/mw,M,y,mw,mh);g.strokeStyle=ink;g.lineWidth=3;g.strokeRect(M,y,mw,mh);y+=mh+70;
  /* two columns: what's on the plan, and what it costs */
  const cw=(mw-70)/2,rx=M+cw+70,max=gardens.length?9:14;let ly=y,ry=y;
  text('On the plan',M,ly,'700 42px '+A);ly+=16;
  const trees=o.shapes.filter(s=>s.tool==='tree'),list=o.shapes.map((s,i)=>[i+1,s]).filter(x=>x[1].tool!=='tree');
  const rows=list.map(([n,s])=>[String(n),s.g?GARDENS[s.g].label+(s.path?' with a path':''):TOOLS[s.tool].label+(choiceText(s)?', '+choiceText(s):''),sizeText(s)]);
  if(trees.length){const cut=trees.filter(t=>t.remove).length;rows.push(['',trees.length+(trees.length>1?' trees marked':' tree marked'),cut?cut+' to remove':'keep'])}
  const shown=rows.length>max?rows.slice(0,max-1).concat([['','and '+(rows.length-max+1)+' more','']]):rows;
  shown.forEach(x=>{ly+=44;text(x[0],M,ly,'700 30px '+A,rust);text(x[1],M+44,ly,'32px '+A,ink,'left',cw-250);text(x[2],M+cw,ly,'32px '+A,ink,'right');g.fillStyle='#B9B6A6';g.fillRect(M,ly+13,cw,2)});
  text('Rough price',rx,ry,'700 42px '+A);ry+=16;
  o.rows.slice(0,max).forEach(x=>{ry+=44;text(x[0],rx,ry,'32px '+A,ink,'left',cw-330);text(x[1],rx+cw,ry,'700 32px '+A,ink,'right');g.fillStyle='#B9B6A6';g.fillRect(rx,ry+13,cw,2)});
  if(o.total){ry+=56;text('Together',rx,ry,'700 36px '+A,rust);text(o.total,rx+cw,ry,'700 36px '+A,rust,'right')}
  ry=wrap('A range, not a quote. Slopes, soil and access can add cost. Your written estimate comes after we look it over.',rx,ry+48,'26px '+A,soft,cw,33,3);
  /* photos of the picked gardens */
  if(gardens.length){
    const n=Math.max(3,gardens.length),pw=(mw-(n-1)*30)/n,ph=Math.min(pw*2/3,300),py=Math.min(Math.max(ly,ry)+44,H-200-ph-60);
    gardens.forEach((k,i)=>{const x=M+i*(pw+30),im=pics[i];g.fillStyle='#FFFFFF';g.fillRect(x-8,py-8,pw+16,ph+64);
      if(im){const iw=im.naturalWidth||600,ih=im.naturalHeight||400,k2=Math.max(pw/iw,ph/ih),w=pw/k2,h=ph/k2;g.drawImage(im,(iw-w)/2,(ih-h)/2,w,h,x,py,pw,ph)}
      text(GARDENS[k].label,x,py+ph+40,'700 30px '+A)});
  }
  /* foot */
  g.fillStyle=ink;g.fillRect(0,H-150,W,150);
  text('We plant it. We build it.',M,H-82,'700 44px '+A,'#F2EDE0');text('BOXE Gardens, Bloomington, Indiana',M,H-40,'28px '+A,'#D9D4C4');
  text('812-955-0627',W-M,H-82,'700 44px '+A,'#F2EDE0','right');text('boxegardensllc.com',W-M,H-40,'28px '+A,'#D9D4C4','right');
  if(o.lot)text('Dashed line is the approximate property line from county records, not a survey. '+CREDIT+'.',M,H-172,'22px '+A,soft);else text(CREDIT+'.',M,H-172,'22px '+A,soft);
  return toJpeg(cv,3000000);
}
/* Short text for the request email, and the corner points for the site plan tools. */
function describe(shapes){return shapes.map((s,i)=>(i+1)+' '+nameOf(s)+' ('+sizeText(s)+')').join('; ')}
function data(shapes){return JSON.stringify(shapes.map(s=>({t:s.tool,...(s.g?{g:s.g}:{}),...(s.o&&Object.keys(s.o).length?{o:s.o}:{}),...(s.path?{path:1}:{}),...(s.field?{field:1}:{}),...(s.remove?{remove:1}:{}),p:s.pts.map(p=>[+p[0].toFixed(6),+p[1].toFixed(6)])})))}
window.BoxeYard={open,toLink,fromLink,allGround,groundText,TOOLS,picture,plan,lotText,measure,sizeText,GARDENS,describe,data,clear:store.clear,_test:{areaSqFt,lengthFt,parseAddress,crosses,lookup,lotAt}};
})();
