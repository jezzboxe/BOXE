/* Draw my yard: find a house on the state's aerial photos, outline areas, get square feet.
   Opened by estimator.js with BoxeYard.open({address, city, tools, start, onSave}).
   Free public services, no keys: Indiana Geographic Information Office imagery (CC0) and address points. */
(function(){
'use strict';
const IMG='https://di-ingov.img.arcgis.com/arcgis/rest/services/DynamicWebMercator/Indiana_Current_Imagery/ImageServer/exportImage?';
const ADDR='https://gisdata.in.gov/server/rest/services/Hosted/Address_Points_of_Indiana_Current/FeatureServer/0/query?';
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
 tree:{label:'Tree',unit:'pin',color:'#9CCC65'}
};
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
const nameOf=s=>TOOLS[s.tool].label+(s.g?', '+GARDENS[s.g].label.toLowerCase()+(s.path?' with a path':'')+(s.field?' on open field':''):'');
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
const nice=s=>String(s||'').toLowerCase().replace(/(^|[\s-])([a-z])/g,(m,a,b)=>a+b.toUpperCase());

/* ---- saved progress ---- */
const store={
  get(){try{const v=JSON.parse(localStorage.getItem(KEY)||'null');return v&&Date.now()-v.at<KEEP_DAYS*864e5&&Array.isArray(v.shapes)?v:null}catch(e){return null}},
  set(v){try{localStorage.setItem(KEY,JSON.stringify({...v,at:Date.now()}))}catch(e){}},
  clear(){try{localStorage.removeItem(KEY)}catch(e){}}
};

function open(opts){
  const L=window.L,tools=opts.tools.filter(t=>TOOLS[t]);
  const addrKey=String(opts.address||'').trim().toLowerCase();
  let shapes=[],draw=null,sel=-1,placed=false,found=[],pin=null,busy=false,msg='',tileFails=0,confirmClear=false,closed=false;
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
  aerial.on('tileerror',()=>{if(++tileFails===3){msg='The aerial photo isn\u2019t loading right now. You can close this and type a size instead.';paint()}});
  aerial.on('tileload',()=>{if(tileFails>=3){msg='';paint()}tileFails=0});
  const group=L.layerGroup().addTo(map);

  const dot=(cls,size)=>L.divIcon({className:'ym-dot '+cls,iconSize:[size,size],html:'<i></i>'});
  function save(){store.set({addrKey,shapes,placed,view:[map.getCenter().lat,map.getCenter().lng,map.getZoom()]})}
  const price=opts.price||(()=>null);
  const isBig=s=>s.g&&GARDENS[s.g].type==='beds'&&measure(s)>opts.bigBed;
  const pathOf=s=>s.path&&isBig(s)?opts.pathFeet(measure(s)):0;
  const isField=s=>s.g==='meadow'&&measure(s)>opts.bigField;
  const fieldOf=s=>s.field&&isField(s)?measure(s):0;
  /* One range for all the picked gardens, added up the way the form does it. */
  function together(){
    const by={},ft={},open={};shapes.forEach(s=>{if(!s.g)return;const k=GARDENS[s.g].type;(by[k]=by[k]||[]).push(measure(s));ft[k]=(ft[k]||0)+pathOf(s);open[k]=(open[k]||0)+fieldOf(s)});
    const ps=Object.keys(by).map(k=>price(k,by[k],ft[k],open[k])).filter(Boolean);
    return ps.length?{low:ps.reduce((a,p)=>a+p.low,0),high:ps.reduce((a,p)=>a+p.high,0),part:ps.length<Object.keys(by).length}:null;
  }
  /* Bigger planted beds: say what changes, and offer a path. */
  function bigBed(s){
    if(isField(s))return '<div class="ym-big"><p class="ym-p">Is this mowed lawn, or open ground like a field or pasture? Open ground costs a lot less.</p>'+
      '<button type="button" class="ym-b chip" data-a="field" aria-pressed="'+!!s.field+'">'+(s.field?'\u2713 Open field or pasture':'It\u2019s open field or pasture')+'</button></div>';
    if(!isBig(s))return '';
    const ft=opts.pathFeet(measure(s));
    return '<div class="ym-big"><p class="ym-p">At this size the plants sit a bit farther apart, with wood chips where you walk.</p>'+
      '<button type="button" class="ym-b chip" data-a="path" aria-pressed="'+!!s.path+'">'+(s.path?'\u2713 Path through it':'+ Add a path through it')+' <small>about '+ft+' ft</small></button></div>';
  }
  function cards(s){
    return '<p class="ym-p ym-ask">What would you like here?</p><div class="ym-cards" role="group" aria-label="Garden types">'+gardenOrder(s.tool).map(k=>{
      const g=GARDENS[k],p=price(g.type,[measure(s)],g.type==='beds'&&s.path&&measure(s)>opts.bigBed?opts.pathFeet(measure(s)):0,k==='meadow'&&s.field&&measure(s)>opts.bigField?measure(s):0);
      return '<button type="button" class="ym-card" data-a="garden" data-g="'+k+'" aria-pressed="'+(s.g===k)+'"><img src="/images/plans/'+g.img+'" alt="" width="150" height="100"><b>'+esc(g.label)+'</b><small>'+esc(g.sub)+'</small><em>'+(p?money(p):'We\u2019ll price it with you')+'</em></button>';
    }).join('')+'</div>';
  }
  const FINE='A rough range, not a quote. Slopes, soil and access can add cost.';
  function redraw(){
    group.clearLayers();
    if(pin&&!placed)L.marker(pin,{icon:dot('house',34),keyboard:false,interactive:false}).addTo(group);
    shapes.forEach((s,i)=>{
      const t=TOOLS[s.tool],on=i===sel;
      if(t.unit==='pin'){
        const m=L.marker(s.pts[0],{icon:dot('tree'+(s.remove?' cut':'')+(on?' on':''),36),draggable:on&&!draw,title:'Tree'}).addTo(group);
        m.on('click',e=>{if(draw)tap(e.latlng);else pick(i)});
        m.on('dragend',()=>{const p=m.getLatLng();s.pts[0]=[p.lat,p.lng];save();paint()});
        return;
      }
      const st={color:t.color,weight:on?5:3,fillColor:t.color,fillOpacity:on?.38:.26,bubblingMouseEvents:false};
      const casing=(t.unit==='line'?L.polyline:L.polygon)(s.pts,{color:'#1F241C',weight:(on?5:3)+3,fill:false,interactive:false,opacity:.75}).addTo(group);
      const lay=(t.unit==='line'?L.polyline(s.pts,{...st,weight:on?6:4}):L.polygon(s.pts,st)).addTo(group);
      lay.on('click',e=>{if(draw)tap(e.latlng);else pick(i)});
      const mid=t.unit==='line'?s.pts[Math.floor((s.pts.length-1)/2)]:null;
      const at=mid||lay.getBounds().getCenter();
      const tag=L.marker(at,{interactive:false,keyboard:false,icon:L.divIcon({className:'ym-tag',iconSize:null,html:'<span>'+esc(sizeText(s))+'</span>'})}).addTo(group);
      if(on&&!draw)s.pts.forEach((p,j)=>{
        const h=L.marker(p,{icon:dot('corner',44),draggable:true,keyboard:false}).addTo(group);
        h.on('drag',()=>{const q=h.getLatLng();s.pts[j]=[q.lat,q.lng];lay.setLatLngs(s.pts);casing.setLatLngs(s.pts);
          tag.getElement().innerHTML='<span>'+esc(sizeText(s))+'</span>'});
        h.on('dragend',()=>{if(s.path&&measure(s)<=opts.bigBed)delete s.path;if(s.field&&!isField(s))delete s.field;save();redraw();paint()});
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
    if(TOOLS[draw.tool].unit==='pin'){shapes.push({tool:draw.tool,pts:[p],remove:false});save()}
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
    draw=null;save();redraw();paint();show(sel>=0?[shapes[sel]]:shapes);
  }
  function pick(i){sel=sel===i?-1:i;msg='';redraw();paint();show(sel>=0?[shapes[sel]]:shapes)}
  map.on('click',e=>{if(draw)tap(e.latlng);else if(sel>=0)pick(sel)});
  map.on('moveend',()=>{if(placed)save()});

  function goTo(h){if(closed)return;pin=[h.lat,h.lng];found=[];msg='';map.setView(pin,19);redraw();paint()}
  async function search(q){
    q=String(q||'').trim();if(!q){msg='Type a street address first.';paint();return}
    busy=true;msg='';found=[];pin=null;redraw();paint(q);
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
    let h;
    if(!placed){
      const cur=dlg.querySelector('#ymQ'),val=q!==undefined?q:cur?cur.value:(opts.address||'');
      h='<form class="ym-find"><label for="ymQ">1. Find your home</label><div class="ym-row"><input id="ymQ" type="text" value="'+esc(val)+'" placeholder="Street address" autocomplete="street-address">'+
        '<button class="ym-b" type="submit"'+(busy?' disabled':'')+'>'+(busy?'Looking\u2026':'Find')+'</button></div></form>'+note+
        (found.length?'<p class="ym-p">Which one is it?</p><div class="ym-list">'+found.map((f,i)=>btn('hit',esc(f.label),'line','data-i="'+i+'"')).join('')+'</div>':'')+
        (pin?'<p class="ym-p">Is this your place? You can drag the map if it\u2019s a little off.</p>':'')+
        '<div class="ym-row end">'+btn('locate','Use my location','ghost',busy?'disabled':'')+btn('place','Start drawing',pin?'':'ghost')+'</div>';
    }else if(draw){
      const t=TOOLS[draw.tool],n=draw.pts.length,need=t.unit==='area'?3:2,live=n>=need?sizeText({tool:draw.tool,pts:draw.pts}):'';
      const pins=shapes.filter(s=>s.tool===draw.tool).length;
      h='<p class="ym-h">'+esc(t.label)+(live?' <strong>'+live+'</strong>':'')+'</p><p class="ym-p">'+
        (t.unit==='pin'?'Tap each tree that matters.'+(pins?' '+pins+' so far.':''):n===0?(t.unit==='area'?'Tap each corner of the area.':'Tap along the line, from one end to the other.'):
         n<need?'Keep going. Tap the next '+(t.unit==='area'?'corner.':'point.'):t.unit==='area'?'Tap more corners, or tap Done.':'Tap more points, or tap Done.')+' Drag to move the map.</p>'+note+
        '<div class="ym-row end">'+btn('cancel',t.unit==='pin'?'Back':'Cancel','ghost')+btn('undo','Undo','ghost',(t.unit==='pin'?pins:n)?'':'disabled')+btn('done','Done','',t.unit==='pin'||n>=need?'':'disabled')+'</div>';
    }else if(sel>=0&&shapes[sel]){
      const s=shapes[sel],t=TOOLS[s.tool];
      h='<p class="ym-h">'+esc(t.label)+' <strong>'+esc(t.unit==='pin'?(s.remove?'Remove it':'Keep it'):sizeText(s))+'</strong></p><p class="ym-p">'+(t.unit==='pin'?'Drag the pin to move it.':'Drag any white dot to fix a corner.')+'</p>'+note+(CAN_PICK.includes(s.tool)?cards(s)+bigBed(s)+(s.g?'<p class="ym-fine">'+FINE+'</p>':''):'')+
        '<div class="ym-row end stick">'+btn('del','Delete','ghost')+(t.unit==='pin'?btn('cut',s.remove?'Keep this tree':'Remove this tree','ghost'):'')+btn('ok',CAN_PICK.includes(s.tool)&&!s.g?'Not sure yet':'Looks good')+'</div>';
    }else{
      const sum=together();
      h='<p class="ym-h">'+(shapes.length?'2. Add another, or finish up':'2. What do you want to outline?')+'</p><div class="ym-tools">'+
        tools.map(k=>btn('tool','<i style="background:'+TOOLS[k].color+'"></i>'+esc(TOOLS[k].label),'chip','data-t="'+k+'"')).join('')+'</div>'+note+
        (shapes.length?'<div class="ym-list two">'+shapes.map((s,i)=>btn('pick','<span>'+esc(nameOf(s))+'</span><span>'+esc(sizeText(s))+'</span>','line','data-i="'+i+'"')).join('')+'</div>':'')+
        (sum?'<p class="ym-sum">Gardens so far: <strong>'+money(sum)+'</strong></p><p class="ym-fine">'+(sum.part?'We price large food gardens after a visit, so that one isn\u2019t in this total. ':'')+FINE+'</p>':'')+
        '<div class="ym-row end stick">'+btn(shapes.length?'clear':'back',shapes.length?(confirmClear?'Tap again to erase it all':'Start over'):'Different address','ghost')+btn('save','Use this drawing','',shapes.length?'':'disabled')+'</div>';
    }
    sheet.innerHTML=h;
    const nowCards=sheet.querySelector('.ym-cards');if(nowCards&&wasCards){nowCards.scrollLeft=slid;sheet.scrollTop=down}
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
    else if(a==='place'){placed=true;msg='';if(map.getZoom()<18)map.setZoom(18);save();redraw();paint()}
    else if(a==='back'){placed=false;msg='';redraw();paint()}
    else if(a==='tool'){draw={tool:b.dataset.t,pts:[]};sel=-1;msg='';redraw();paint()}
    else if(a==='undo'){
      if(TOOLS[draw.tool].unit==='pin'){for(let i=shapes.length-1;i>=0;i--)if(shapes[i].tool===draw.tool){shapes.splice(i,1);break}save()}else draw.pts.pop();
      redraw();paint()}
    else if(a==='cancel'){draw=null;msg='';redraw();paint()}
    else if(a==='done')finish();
    else if(a==='pick'){sel=+b.dataset.i;const s=shapes[sel];if(TOOLS[s.tool].unit==='pin')map.panTo(s.pts[0]);else map.fitBounds(L.latLngBounds(s.pts).pad(.4),{maxZoom:21});redraw();paint()}
    else if(a==='ok'){sel=-1;msg='';redraw();paint();show(shapes)}
    else if(a==='del'){shapes.splice(sel,1);sel=-1;msg='';save();redraw();paint()}
    else if(a==='garden'){const x=shapes[sel],k=b.dataset.g;if(x.g===k)delete x.g;else x.g=k;if(!x.g||GARDENS[x.g].type!=='beds')delete x.path;if(x.g!=='meadow')delete x.field;save();paint();const again=sheet.querySelector('[data-g="'+k+'"]');if(again)again.focus({preventScroll:true});if(isBig(x)||isField(x))sheet.scrollTop=sheet.scrollHeight}
    else if(a==='path'||a==='field'){const x=shapes[sel];if(x[a])delete x[a];else x[a]=true;save();paint();const again=sheet.querySelector('[data-a='+a+']');if(again)again.focus({preventScroll:true})}
    else if(a==='cut'){shapes[sel].remove=!shapes[sel].remove;save();redraw();paint()}
    else if(a==='clear'){if(!confirmClear){confirmClear=true;paint();return}confirmClear=false;shapes=[];sel=-1;save();redraw();paint()}
    else if(a==='save'){const out=JSON.parse(JSON.stringify(shapes));close();opts.onSave(out)}
  });
  /* The map is torn down a moment later, so a zoom that is still moving can finish. */
  function close(){closed=true;document.documentElement.style.overflow='';dlg.close();dlg.remove();setTimeout(()=>map.remove(),600)}
  dlg.addEventListener('cancel',e=>{e.preventDefault();if(draw){draw=null;redraw();paint()}else close()});

  /* Pick up where they left off, if it's the same address. */
  const old=store.get(),mine=old&&old.addrKey===addrKey&&old.shapes.length?old:null;
  const back=opts.start&&opts.start.length?{shapes:opts.start,view:mine&&mine.view}:mine;
  if(back){
    shapes=JSON.parse(JSON.stringify(back.shapes)).filter(s=>TOOLS[s.tool]).map(s=>{if(s.g&&!GARDENS[s.g])delete s.g;return s});placed=true;
    if(back.view)map.setView([back.view[0],back.view[1]],back.view[2]);else map.fitBounds(L.latLngBounds(shapes.flatMap(s=>s.pts)).pad(.4),{maxZoom:20});
  }
  redraw();paint();
  if(!back&&opts.address)search(opts.address);
}

/* ---- the picture that goes to Drive with the request ---- */
async function picture(shapes,address){
  const pts=shapes.flatMap(s=>s.pts).map(p=>merc(p[0],p[1]));
  let x0=Math.min(...pts.map(p=>p[0])),x1=Math.max(...pts.map(p=>p[0])),y0=Math.min(...pts.map(p=>p[1])),y1=Math.max(...pts.map(p=>p[1]));
  const cx=(x0+x1)/2,cy=(y0+y1)/2,W=1400,H=1050,wide=Math.max((x1-x0)*1.35,(y1-y0)*1.35*W/H,45);
  const res=Math.max(wide/W,.04),b=[cx-res*W/2,cy-res*H/2,cx+res*W/2,cy+res*H/2];
  /* Ask for no finer than the photos really are, then enlarge. */
  const k=Math.min(1,res/.075),src=URL.createObjectURL(await photo(b,Math.round(W*k),Math.round(H*k)));
  const im=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=src});
  const rows=shapes.map((s,i)=>(i+1)+'  '+nameOf(s)+': '+sizeText(s)),cols=2,lh=34,foot=70+Math.ceil(rows.length/cols)*lh;
  const cv=document.createElement('canvas');cv.width=W;cv.height=H+foot;const g=cv.getContext('2d');
  g.fillStyle='#FBF8F0';g.fillRect(0,0,W,H+foot);g.drawImage(im,0,0,W,H);URL.revokeObjectURL(src);
  const px=p=>{const m=merc(p[0],p[1]);return [(m[0]-b[0])/res,(b[3]-m[1])/res]};
  g.lineJoin='round';
  shapes.forEach(s=>{
    const t=TOOLS[s.tool],q=s.pts.map(px);
    if(t.unit==='pin'){g.beginPath();g.arc(q[0][0],q[0][1],15,0,7);g.fillStyle=s.remove?'#D2602F':t.color;g.fill();g.lineWidth=4;g.strokeStyle='#1F241C';g.stroke();return}
    g.beginPath();q.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));
    if(t.unit==='area'){g.closePath();g.globalAlpha=.28;g.fillStyle=t.color;g.fill();g.globalAlpha=1}
    g.lineWidth=9;g.strokeStyle='#1F241C';g.stroke();g.lineWidth=5;g.strokeStyle=t.color;g.stroke();
  });
  g.textAlign='center';g.textBaseline='middle';g.font='700 24px "Archivo Narrow",Arial,sans-serif';
  shapes.forEach((s,i)=>{
    const u=TOOLS[s.tool].unit,q=s.pts.map(px),c=u==='area'?[q.reduce((a,p)=>a+p[0],0)/q.length,q.reduce((a,p)=>a+p[1],0)/q.length]:u==='line'?q[Math.floor((q.length-1)/2)]:[q[0][0],q[0][1]-34];
    g.fillStyle='#1F241C';g.beginPath();g.arc(c[0],c[1],19,0,7);g.fill();g.fillStyle='#FFFFFF';g.fillText(i+1,c[0],c[1]+1);
  });
  /* scale bar in true ground feet */
  const lat=shapes[0].pts[0][0],ftPx=res*Math.cos(rad(lat))*FT,bar=[10,20,50,100,200,500,1000].filter(f=>f/ftPx<W*.3).pop()||10,bw=bar/ftPx;
  g.fillStyle='rgba(31,36,28,.8)';g.fillRect(20,H-62,bw+40,44);g.fillStyle='#FFFFFF';g.fillRect(40,H-30,bw,4);g.fillText(bar+' ft',40+bw/2,H-46);
  g.fillStyle='rgba(31,36,28,.8)';g.fillRect(W-68,12,56,76);g.fillStyle='#FFFFFF';g.fillText('N',W-40,32);g.beginPath();g.moveTo(W-40,46);g.lineTo(W-52,78);g.lineTo(W-28,78);g.fill();
  g.textAlign='left';g.fillStyle='#1F241C';g.font='700 28px "Archivo Narrow",Arial,sans-serif';g.fillText('Drawn by the customer: '+address,24,H+30);
  g.font='24px "Archivo Narrow",Arial,sans-serif';rows.forEach((t,i)=>g.fillText(t,24+(i%cols)*W/cols,H+68+Math.floor(i/cols)*lh));
  for(const q of [.85,.7,.5]){const o=await new Promise(z=>cv.toBlob(z,'image/jpeg',q));if(o&&o.size<1300000)return o}
  throw new Error('photo');
}
/* Short text for the request email, and the corner points for the site plan tools. */
function describe(shapes){return shapes.map((s,i)=>(i+1)+' '+nameOf(s)+' ('+sizeText(s)+')').join('; ')}
function data(shapes){return JSON.stringify(shapes.map(s=>({t:s.tool,...(s.g?{g:s.g}:{}),...(s.path?{path:1}:{}),...(s.field?{field:1}:{}),...(s.remove?{remove:1}:{}),p:s.pts.map(p=>[+p[0].toFixed(6),+p[1].toFixed(6)])})))}
window.BoxeYard={open,picture,measure,sizeText,GARDENS,describe,data,clear:store.clear,_test:{areaSqFt,lengthFt,parseAddress,crosses,lookup}};
})();
