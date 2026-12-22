/* Ground shape for Draw my yard: hills, slopes and trail climbs from the state's bare-ground lidar.
   Free public service, no key: Indiana Geographic Information Office, 2016-2020 DEM, values in feet. */
(function(){
'use strict';
const DEM='https://di-ingov.img.arcgis.com/arcgis/rest/services/DynamicWebMercator/Indiana_2016_2020_DEM/ImageServer/exportImage?';
const R=6378137,FT=3.28084,rad=d=>d*Math.PI/180,deg=r=>r*180/Math.PI;
const merc=(lat,lng)=>[rad(lng)*R,Math.log(Math.tan(Math.PI/4+rad(lat)/2))*R];
const unmerc=(x,y)=>[deg(2*Math.atan(Math.exp(y/R))-Math.PI/2),deg(x/R)];
const recent=[];

/* A square-celled grid of ground heights over some points. pad is in feet. max is cells on the long side. */
async function grid(pts,pad,max){
  const m=pts.map(p=>merc(p[0],p[1])),k=1/Math.cos(rad(pts[0][0])),q=(pad||60)/FT*k;
  const b=[Math.min(...m.map(p=>p[0]))-q,Math.min(...m.map(p=>p[1]))-q,Math.max(...m.map(p=>p[0]))+q,Math.max(...m.map(p=>p[1]))+q];
  const had=recent.find(g=>g.max>=(max||160)&&g.b[0]<=b[0]&&g.b[1]<=b[1]&&g.b[2]>=b[2]&&g.b[3]>=b[3]&&(g.b[2]-g.b[0])<(b[2]-b[0])*1.6);if(had)return had;
  /* No finer than about 3 ft a cell: smaller only adds noise. */
  const cell=Math.max(Math.max(b[2]-b[0],b[3]-b[1])/(max||160),1*k),w=Math.max(4,Math.round((b[2]-b[0])/cell)),h=Math.max(4,Math.round((b[3]-b[1])/cell));
  const u=DEM+new URLSearchParams({bbox:b.join(','),bboxSR:'3857',imageSR:'3857',size:w+','+h,format:'bsq',pixelType:'F32',interpolation:'RSP_BilinearInterpolation',f:'image'});
  let best=null,gaps=1;
  /* Like the photos, this service sometimes sends back holes. Ask again, and keep the fullest answer. */
  for(let i=0;i<4&&gaps>.01;i++){
    if(i)await new Promise(z=>setTimeout(z,250*i));
    try{
      const r=await fetch(i?u+'&_='+i:u,{signal:AbortSignal.timeout?AbortSignal.timeout(9000):undefined});if(!r.ok)continue;
      const a=await r.arrayBuffer();if(a.byteLength<w*h*4)continue;
      const f=new Float32Array(a.slice(0,w*h*4));let n=0;for(let j=0;j<f.length;j++)if(!(f[j]>250&&f[j]<1300)){f[j]=NaN;n++}
      if(n/f.length<gaps){gaps=n/f.length;best=f}
    }catch(e){}
  }
  if(!best||gaps>.2)throw new Error('ground');
  const g={b,w,h,f:best,max:max||160,cell};
  g.at=(lat,lng)=>{
    const p=merc(lat,lng),x=(p[0]-b[0])/(b[2]-b[0])*w-.5,y=(b[3]-p[1])/(b[3]-b[1])*h-.5,x0=Math.max(0,Math.min(w-2,Math.floor(x))),y0=Math.max(0,Math.min(h-2,Math.floor(y))),dx=Math.max(0,Math.min(1,x-x0)),dy=Math.max(0,Math.min(1,y-y0)),v=(i,j)=>best[j*w+i];
    return (v(x0,y0)*(1-dx)+v(x0+1,y0)*dx)*(1-dy)+(v(x0,y0+1)*(1-dx)+v(x0+1,y0+1)*dx)*dy;
  };
  recent.unshift(g);recent.length=Math.min(recent.length,6);
  return g;
}
const step=(lat,lng,east,north)=>[lat+deg(north/FT/R),lng+deg(east/FT/R/Math.cos(rad(lat)))];
/* Slope of the hillside itself at a spot, as a share (0.2 = 20%), and which way it falls. Measured over 24 ft. */
function hill(g,lat,lng){
  const e=g.at(...step(lat,lng,12,0))-g.at(...step(lat,lng,-12,0)),n=g.at(...step(lat,lng,0,12))-g.at(...step(lat,lng,0,-12));
  const s=Math.hypot(e,n)/24;return {slope:isNaN(s)?0:s,falls:(deg(Math.atan2(-e,-n))+360)%360};
}
const COMPASS=['north','northeast','east','southeast','south','southwest','west','northwest'];
const toward=a=>COMPASS[Math.round(a/45)%8];
const dist=(a,b)=>{const h=Math.sin(rad(b[0]-a[0])/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(rad(b[1]-a[1])/2)**2;return 2*R*Math.asin(Math.sqrt(h))*FT};

/* Walk a line about every 10 ft. steep = share of the line on a hillside of 20% or more, where a trail has to be cut in by hand. */
const HILLSIDE=.20,TOO_STEEP=.15;
async function line(pts){
  const g=await grid(pts,60,200),spots=[];let along=0;
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],d=dist(a,b),n=Math.max(1,Math.round(d/10));
    for(let j=i===1?0:1;j<=n;j++){const t=j/n,p=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];spots.push({p,d:along+d*t,z:g.at(p[0],p[1]),h:hill(g,p[0],p[1]).slope})}
    along+=d;
  }
  if(spots.some(s=>isNaN(s.z)))throw new Error('ground');
  /* Smooth over about 30 ft, so a log or a ditch doesn't read as a cliff. */
  const z=spots.map((s,i)=>{const w=spots.slice(Math.max(0,i-1),i+2);return w.reduce((t,x)=>t+x.z,0)/w.length});
  let up=0,down=0,ref=z[0];z.forEach(v=>{if(v-ref>=1){up+=v-ref;ref=v}else if(ref-v>=1){down+=ref-v;ref=v}});
  const back=Math.max(1,Math.min(3,spots.length-1)),grade=spots.map((s,i)=>{const a=Math.max(0,i-back),b=Math.min(spots.length-1,i+back);return Math.abs(z[b]-z[a])/Math.max(1,spots[b].d-spots[a].d)});
  const len=Math.max(1,along),rise=z.slice(1).reduce((t,v,i)=>t+Math.abs(v-z[i]),0);
  /* Stretches steeper than a trail should run, for the map. */
  const bad=[];let run=null;spots.forEach((s,i)=>{if(grade[i]>=TOO_STEEP){if(!run)bad.push(run=[]);run.push(s.p.map(v=>+v.toFixed(6)))}else run=null});
  return {len:Math.round(len),up:Math.round(up),down:Math.round(down),net:Math.round(z[z.length-1]-z[0]),max:+Math.max(...grade).toFixed(3),avg:+(rise/len).toFixed(3),
    hill:+(spots.reduce((t,s)=>t+s.h,0)/spots.length).toFixed(3),steep:+(spots.filter(s=>s.h>=HILLSIDE).length/spots.length).toFixed(2),
    badFt:Math.round(grade.filter(v=>v>=TOO_STEEP).length/spots.length*len),bad:bad.filter(b=>b.length>1),
    prof:Array.from({length:Math.min(60,z.length)},(_,i)=>{const t=i/(Math.min(60,z.length)-1||1)*(z.length-1),a=Math.floor(t);return +(z[a]+(z[Math.min(z.length-1,a+1)]-z[a])*(t-a)).toFixed(1)})};
}
/* An outline (or a single spot, looked at as a 12 ft circle): how much the ground falls across it and which way. */
async function area(pts){
  const g=await grid(pts,60,160),n=pts.length,c=[pts.reduce((t,p)=>t+p[0],0)/n,pts.reduce((t,p)=>t+p[1],0)/n];
  const look=n>1?pts.concat([c]):[0,45,90,135,180,225,270,315].map(a=>step(c[0],c[1],6*Math.sin(rad(a)),6*Math.cos(rad(a)))).concat([c]);
  const z=look.map(p=>g.at(p[0],p[1]));if(z.some(isNaN))throw new Error('ground');
  /* Best flat plane through the points gives a steadier slope than any one spot. */
  const k=look.map(p=>[(p[1]-c[1])*rad(1)*R*Math.cos(rad(c[0]))*FT,(p[0]-c[0])*rad(1)*R*FT]),mz=z.reduce((a,b)=>a+b,0)/z.length,mx=k.reduce((a,p)=>a+p[0],0)/k.length,my=k.reduce((a,p)=>a+p[1],0)/k.length;
  let xx=0,yy=0,xy=0,xz=0,yz=0;k.forEach((p,i)=>{const x=p[0]-mx,y=p[1]-my,v=z[i]-mz;xx+=x*x;yy+=y*y;xy+=x*y;xz+=x*v;yz+=y*v});
  const det=xx*yy-xy*xy;let s=hill(g,c[0],c[1]);
  if(Math.abs(det)>1e-3){const a=(xz*yy-yz*xy)/det,b=(yz*xx-xz*xy)/det;s={slope:Math.hypot(a,b),falls:(deg(Math.atan2(-a,-b))+360)%360}}
  return {fall:+(Math.max(...z)-Math.min(...z)).toFixed(1),slope:+s.slope.toFixed(3),falls:toward(s.falls)};
}
/* Contour lines for a view: {step, lines:[{z, segs:[[a,b],...]}]} */
async function contours(pts,max){
  const g=await grid(pts,0,max||110),{w,h,b}=g;let f=g.f;
  for(let k=0;k<2;k++){const o=new Float32Array(f.length);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let t=0,n=0;for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){const v=f[Math.min(h-1,Math.max(0,y+j))*w+Math.min(w-1,Math.max(0,x+i))];if(!isNaN(v)){t+=v;n++}}o[y*w+x]=n?t/n:NaN}f=o}
  let lo=Infinity,hi=-Infinity;f.forEach(v=>{if(v<lo)lo=v;if(v>hi)hi=v});
  const st=[1,2,5,10,20,50].find(s=>(hi-lo)/s<=16)||100,out=[];
  const ll=(x,y)=>unmerc(b[0]+(x+.5)/w*(b[2]-b[0]),b[3]-(y+.5)/h*(b[3]-b[1]));
  for(let z=Math.ceil(lo/st)*st;z<hi;z+=st){
    const segs=[];
    for(let y=0;y<h-1;y++)for(let x=0;x<w-1;x++){
      const q=[f[y*w+x],f[y*w+x+1],f[(y+1)*w+x+1],f[(y+1)*w+x]];if(q.some(isNaN))continue;
      const c=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]],hit=[];
      for(let i=0;i<4;i++){const j=(i+1)%4;if((q[i]<z)!==(q[j]<z)){const t=(z-q[i])/(q[j]-q[i]);hit.push(ll(c[i][0]+(c[j][0]-c[i][0])*t,c[i][1]+(c[j][1]-c[i][1])*t))}}
      if(hit.length>=2)segs.push([hit[0],hit[1]]);if(hit.length===4)segs.push([hit[2],hit[3]]);
    }
    if(segs.length)out.push({z,segs});
  }
  return {step:st,lines:out};
}
/* ---- water: where rain runs and where it sits ----
   Fills every dip to the point where it would spill, sends each cell's rain to its steepest neighbor, and counts how much ground drains
   through each spot. It only knows the bare ground: no gutters, pipes, culverts or buildings. */
const N8=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
const POND=.25;
async function water(pts,pad){
  const g=await grid(pts,pad===undefined?250:pad,220),{w,h,b}=g,n=w*h,z=new Float64Array(n);
  /* Light smoothing takes out lidar speckle but keeps ditches. */
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let t=0,k=0;for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){const X=x+i,Y=y+j;if(X<0||Y<0||X>=w||Y>=h)continue;const v=g.f[Y*w+X];if(isNaN(v))continue;const q=i||j?1:4;t+=v*q;k+=q}z[y*w+x]=k?t/k:NaN}
  const mid=unmerc((b[0]+b[2])/2,(b[1]+b[3])/2),cell=(b[2]-b[0])/w*Math.cos(rad(mid[0]))*FT,sq=cell*cell;
  /* Priority flood, lowest first, from the edges in. */
  const full=new Float64Array(n).fill(NaN),done=new Uint8Array(n),hk=[],hv=[];
  const push=(v,k)=>{let i=hk.length;hk.push(k);hv.push(v);while(i){const q=(i-1)>>1;if(hv[q]<=v)break;hk[i]=hk[q];hv[i]=hv[q];i=q}hk[i]=k;hv[i]=v};
  const pop=()=>{const k=hk[0],lk=hk.pop(),lv=hv.pop(),m=hk.length;if(m){let i=0;for(;;){let c=2*i+1;if(c>=m)break;if(c+1<m&&hv[c+1]<hv[c])c++;if(hv[c]>=lv)break;hk[i]=hk[c];hv[i]=hv[c];i=c}hk[i]=lk;hv[i]=lv}return k};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=y*w+x;if(isNaN(z[k])){done[k]=1;continue}
    const edge=!x||!y||x===w-1||y===h-1||N8.some(d=>isNaN(z[(y+d[1])*w+x+d[0]]));if(edge){done[k]=1;full[k]=z[k];push(z[k],k)}}
  const order=[];
  while(hk.length){const k=pop(),x=k%w,y=(k-x)/w;order.push(k);
    for(const d of N8){const X=x+d[0],Y=y+d[1];if(X<0||Y<0||X>=w||Y>=h)continue;const q=Y*w+X;if(done[q])continue;done[q]=1;full[q]=Math.max(z[q],full[k]+1e-5);push(full[q],q)}}
  /* Steepest way down, then add up the ground draining through each cell, highest first. open = some of it comes from past the edge of what we read. */
  const to=new Int32Array(n).fill(-1),acc=new Float64Array(n),open=new Uint8Array(n);
  for(const k of order){const x=k%w,y=(k-x)/w;acc[k]=sq;let best=0;
    /* Water at the edge of the data just leaves. Otherwise it would slide along the edge and draw a line that isn't there. */
    if(!x||!y||x===w-1||y===h-1){open[k]=1;continue}
    N8.forEach((d,i)=>{const X=x+d[0],Y=y+d[1];if(X<0||Y<0||X>=w||Y>=h)return;const q=Y*w+X,s=(full[k]-full[q])/(i%2?1.4142:1);if(s>best){best=s;to[k]=q}})}
  for(let i=order.length-1;i>=0;i--){const k=order[i],q=to[k];if(q>=0){acc[q]+=acc[k];if(open[k])open[q]=1}}
  const deep=k=>full[k]-z[k],ll=(x,y)=>unmerc(b[0]+(x+.5)/w*(b[2]-b[0]),b[3]-(y+.5)/h*(b[3]-b[1])),at=k=>ll(k%w,Math.floor(k/w));
  const cellAt=(lat,lng)=>{const p=merc(lat,lng),x=Math.floor((p[0]-b[0])/(b[2]-b[0])*w),y=Math.floor((b[3]-p[1])/(b[3]-b[1])*h);return x<0||y<0||x>=w||y>=h?-1:y*w+x};
  /* Low spots: joined cells where water would stand at least 3 in. deep before it spills. */
  const id=new Int32Array(n),ponds=[];
  for(let k=0;k<n;k++){if(id[k]||!(deep(k)>=POND))continue;const cells=[k],no=ponds.length+1;id[k]=no;let max=0,low=k;
    for(let i=0;i<cells.length;i++){const c=cells[i],x=c%w,y=(c-x)/w;if(deep(c)>max){max=deep(c);low=c}for(const d of N8){const X=x+d[0],Y=y+d[1];if(X<0||Y<0||X>=w||Y>=h)continue;const q=Y*w+X;if(!id[q]&&deep(q)>=POND){id[q]=no;cells.push(q)}}}
    ponds.push({area:Math.round(cells.length*sq),deep:+max.toFixed(1),at:at(low),cells,feeds:Math.max(...cells.slice(0,4000).map(c=>acc[c]))})}
  const keep=ponds.filter(p=>p.area>=80).sort((p,q)=>q.area-p.area);
  /* Streams: follow each path down from where enough ground has drained into it. */
  const runs=min=>{
    const used=new Uint8Array(n),out=[],fed=new Uint8Array(n);for(let k=0;k<n;k++)if(acc[k]>=min&&to[k]>=0)fed[to[k]]=1;
    const heads=order.filter(k=>acc[k]>=min&&!fed[k]).sort((p,q)=>full[q]-full[p]);
    for(const k0 of heads){let k=k0,line=[],a=0;while(k>=0){line.push(k);a=Math.max(a,acc[k]);if(used[k])break;used[k]=1;k=to[k]}
      /* Cut into pieces so the line can get wider downstream. */
      const pt=line.map(at),sm=pt.map((p,i)=>{const s=pt.slice(Math.max(0,i-3),i+4);return i&&i<pt.length-1?[s.reduce((t,v)=>t+v[0],0)/s.length,s.reduce((t,v)=>t+v[1],0)/s.length]:p});
      for(let i=0;i<line.length-1;){let j=i+1;const lv=Math.floor(Math.log2(acc[line[i]]/min));while(j<line.length-1&&Math.floor(Math.log2(acc[line[j]]/min))===lv)j++;out.push({pts:sm.slice(i,j+1),size:Math.max(0,lv),acc:Math.round(acc[line[j-1]])});i=j}
    }
    return out;
  };
  return {g,w,h,b,cell,sq,z,full,to,acc,open,deep,at,cellAt,ponds:keep,runs};
}
/* Is a point inside an outline? */
function inside(p,ring){let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[0]>p[0])!==(b[0]>p[0])&&p[1]<(b[1]-a[1])*(p[0]-a[0])/(b[0]-a[0])+a[1])c=!c}return c}
const flat=(p,o)=>[(p[1]-o[1])*rad(1)*R*Math.cos(rad(o[0]))*FT,(p[0]-o[0])*rad(1)*R*FT];
function toEdge(p,ring){let m=Infinity;for(let i=0;i<ring.length;i++){const a=flat(ring[i],p),b=flat(ring[(i+1)%ring.length],p),dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,-(a[0]*dx+a[1]*dy)/(dx*dx+dy*dy||1)));m=Math.min(m,Math.hypot(a[0]+dx*t,a[1]+dy*t))}return m}
/* Keep the bends, drop the wiggles. tol in feet. */
function simple(pts,tol){
  if(pts.length<3)return pts;const a=pts[0],b=flat(pts[pts.length-1],a),l=Math.hypot(b[0],b[1])||1;let far=0,at=0;
  for(let i=1;i<pts.length-1;i++){const p=flat(pts[i],a),d=Math.abs(p[0]*b[1]-p[1]*b[0])/l;if(d>far){far=d;at=i}}
  return far>tol?simple(pts.slice(0,at+1),tol).slice(0,-1).concat(simple(pts.slice(at),tol)):[pts[0],pts[pts.length-1]];
}
/* What the water does on one lot, and where a rain garden or dry creek would make sense. house = the address pin, if we have one. */
function advise(r,ring,house){
  const lotSq=(()=>{let t=0;const q=ring.map(p=>flat(p,ring[0]));q.forEach((p,i)=>{const n=q[(i+1)%q.length];t+=p[0]*n[1]-n[0]*p[1]});return Math.abs(t/2)})();
  /* How much ground has to drain through a spot before we draw a line there. Higher on big land, or it turns into a scribble. */
  const min=Math.max(2500,Math.min(20000,lotSq/25)),cells=[];
  for(let k=0;k<r.w*r.h;k++)if(r.acc[k]&&inside(r.at(k),ring))cells.push(k);
  if(!cells.length)return {min,most:0,ponds:[]};
  const top=cells.reduce((a,b)=>r.acc[b]>r.acc[a]?b:a),near=(p,d)=>house&&dist(p,house)<d,ponds=r.ponds.filter(p=>p.cells.some(k=>inside(r.at(k),ring)));
  /* Rain garden: plenty of water arriving, fairly flat, clear of the house and the property line. */
  let spot=null,best=0;
  cells.forEach(k=>{if(r.acc[k]<min*.4)return;const p=r.at(k);if(near(p,45))return;const h=hill(r.g,p[0],p[1]).slope;if(h>.10||toEdge(p,ring)<14)return;
    const s=Math.sqrt(Math.min(r.acc[k],20000))*(1-h*6);if(s>best){best=s;spot={at:p,feeds:Math.round(r.acc[k]),slope:h}}});
  if(spot){const size=Math.max(120,Math.min(400,spot.feeds*.05)),rad0=Math.sqrt(size/Math.PI);spot.pts=[0,1,2,3,4,5,6,7].map(i=>step(spot.at[0],spot.at[1],rad0*1.25*Math.sin(i*Math.PI/4),rad0*.8*Math.cos(i*Math.PI/4)))}
  /* Dry creek: the main path across the lot, up from its busiest spot and down until it leaves. */
  let creek=null;
  if(r.acc[top]>=min){
    const from={};cells.forEach(k=>{const q=r.to[k];if(q>=0&&(from[q]===undefined||r.acc[k]>r.acc[from[q]]))from[q]=k});
    const up=[];let k=top;while(from[k]!==undefined&&r.acc[from[k]]>=min*.5){k=from[k];up.push(k)}
    const down=[];k=r.to[top];while(k>=0&&inside(r.at(k),ring)){down.push(k);k=r.to[k]}
    const path=up.reverse().concat([top],down).map(r.at),pts=simple(path,5);let len=0;for(let i=1;i<pts.length;i++)len+=dist(pts[i-1],pts[i]);
    if(len>=25&&pts.length<=40)creek={pts,len:Math.round(len)};
  }
  return {min,most:Math.round(r.acc[top]),open:!!r.open[top],ponds,spot,creek,byHouse:!!house&&cells.some(k=>r.acc[k]>=min&&near(r.at(k),25))};
}
/* Ground draining to a shape: the busiest cell in it or along it. */
function feeds(r,pts,isLine){
  let m=0,o=false;const see=k=>{if(k>=0&&r.acc[k]>m){m=r.acc[k];o=!!r.open[k]}};
  if(isLine)for(let i=1;i<pts.length;i++)for(let t=0;t<=1;t+=.05)see(r.cellAt(pts[i-1][0]+(pts[i][0]-pts[i-1][0])*t,pts[i-1][1]+(pts[i][1]-pts[i-1][1])*t));
  else{pts.forEach(p=>see(r.cellAt(p[0],p[1])));for(let k=0;k<r.w*r.h;k++)if(r.acc[k]>m&&inside(r.at(k),pts))see(k)}
  return {feeds:Math.round(m),feedsOpen:o};
}
window.BoxeGround={line,area,contours,grid,water,advise,feeds,inside,merc,unmerc,_hill:hill};
})();
