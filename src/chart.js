// TradingView chart shared by both pages. TradingView does the axes, zoom, drag and crosshair;
// paint() draws the data on it, grouped the same at every zoom level.
const HR=36e5,DAY=864e5,A0=Date.UTC(2026,5,1),tint=(h,a)=>h+Math.round(a*255).toString(16).padStart(2,"0")
// colors come from the css variables, read again when the theme changes
const K={};let UP,DN;function readColors(){const s=getComputedStyle(document.documentElement);for(const k of["p","ln","ink","dim","up","dn","bid","ask","b1","b2","mk","n","i","grid","flat","shade","hover","vol"])K[k]=s.getPropertyValue("--"+k).trim();UP=K.up;DN=K.dn}readColors()
const GN={m:"1M",14:"2W",7:"1W",1:"1D",.25:"6h",h:"1h",x:"every sale"}
const gms=g=>g==="h"?HR:g*DAY
function split(items,g,fill,end){const M=new Map();for(const o of items){let a;if(g==="m"){const d=new Date(o.x);a=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)}else a=A0+Math.floor((o.x-A0)/gms(g))*gms(g);if(!M.has(a))M.set(a,[]);M.get(a).push(o)}
 const nx=a=>{if(g!=="m")return a+gms(g);const d=new Date(a);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)}
 if(fill&&M.size){const z=Math.max(...M.keys());for(let a=Math.min(...M.keys());a<=z;a=nx(a))if(!M.has(a))M.set(a,[])}
 return[...M].sort((p,q)=>p[0]-q[0]).map(([a,r])=>({a,z:nx(a),r}))}
const when=(b,g)=>{const D=t=>new Date(t).toLocaleDateString("en-US",{month:"short",day:"numeric",timeZone:"UTC"}),H=t=>new Date(t).toISOString().slice(11,16);return g==="h"||g===.25?`${D(b.a)}, ${H(b.a)}–${H(b.z)}`:g===1?D(b.a):g==="m"?new Date(b.a).toLocaleDateString("en-US",{month:"long",timeZone:"UTC"}):`${D(b.a)} – ${D(b.z-DAY)}`}
// o: pick(days,shown)->group, value(rows), fmt, kind "price"|"sum", legend(hit,group), range(rows), click(hit)
function tvChart(box,o){
 const Z=innerWidth>600?.8:1
 const c=LightweightCharts.createChart(box,{autoSize:true,layout:{attributionLogo:false,background:{color:K.p},textColor:K.dim,fontFamily:"Inter,system-ui,sans-serif",fontSize:Math.max(9.5,12*Z)},grid:{vertLines:{color:K.grid},horzLines:{color:K.grid}},rightPriceScale:{borderColor:K.ln,scaleMargins:{top:.12,bottom:o.kind==="price"?.18:0}},timeScale:{borderColor:K.ln,timeVisible:true,secondsVisible:false,minBarSpacing:.01},crosshair:{mode:0,vertLine:{color:K.mk,labelBackgroundColor:"#444"},horzLine:{color:K.mk,labelBackgroundColor:"#444"}},localization:{priceFormatter:v=>o.fmt(v),timeFormatter:t=>new Date(t*1e3).toLocaleString("en-US",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"UTC"})},handleScroll:{vertTouchDrag:false}})
 const ts=c.timeScale(),ps=c.priceScale("right"),S={items:[],b:[],g:7,view:"line",group:"auto",log:false,hit:null};let redraw=()=>{},n=0,home=[0,1]
 const L=t=>(t-A0)/HR,X=t=>{const l=L(t),f=Math.floor(l);return ts.logicalToCoordinate(f)+(l-f)*ts.options().barSpacing},vis=()=>{const r=ts.getVisibleLogicalRange();return r?[A0+r.from*HR,A0+r.to*HR]:null}
 const line=c.addSeries(LightweightCharts.LineSeries,{lineVisible:false,crosshairMarkerVisible:false,priceLineVisible:false,lastValueVisible:false,priceFormat:{type:"custom",formatter:v=>o.fmt(v),minMove:.001},autoscaleInfoProvider:()=>{const r=span();return r&&{priceRange:{minValue:r[0],maxValue:r[1]}}}})
 const Y=v=>line.priceToCoordinate(v)
 function span(){const r=vis();let lo=1/0,hi=-1/0;const add=v=>{if(v<lo)lo=v;if(v>hi)hi=v}
  if(o.kind==="sum"){for(const b of S.b)if(!r||b.z>r[0]&&b.a<r[1]){hi=Math.max(hi,b.v);if(b.v)lo=Math.min(lo,b.v)}return hi>0?[S.log?lo*.7:0,hi]:[0,1]}
  for(const i of S.items)if(!r||i.x>=r[0]-DAY*3&&i.x<=r[1]+DAY*3){add(i.v);if(S.ghost)add(i.raw)}if(hi<0)for(const i of S.items)add(i.v);if(hi<0)return[0,1];if(hi===lo){lo*=.8;hi*=1.2}return[lo,hi]}
 const center=b=>S.g==="x"?b.r[0].x:(Math.max(b.a,A0)+b.z)/2
 function regroup(force){const r=vis();if(!r)return;const n=S.items.length,days=n?(S.items[n-1].x-S.items[0].x)/DAY:0,seen=S.items.filter(i=>i.x>=r[0]&&i.x<=r[1]);let g=S.group==="auto"?o.pick(days,n):S.group;if(g==="x"&&S.view==="candle")g=1
  if(force||g!==S.g){S.g=g;S.b=g==="x"?S.items.map(i=>({a:i.x,z:i.x,r:[i]})):split(S.items,g,o.kind==="sum");for(const b of S.b)b.v=o.value(b.r);S.hit=null;if(S.auto!==false)line.applyOptions({});o.legend(null,g)}o.range(seen);redraw()}
 const path=(x,P)=>{x.beginPath();P.forEach((p,i)=>i?x.lineTo(p[0],p[1]):x.moveTo(p[0],p[1]))},dot=(x,a,b,r)=>{x.beginPath();x.arc(a,b,r*Z,0,7);x.fill()}
 function paint({context:x,mediaSize:{width:W,height:H}}){if(!S.items.length)return;const r=vis(),B=S.b,sum=o.kind==="sum",wide=b=>Math.max(1,(X(b.z)-X(b.a))*.8),P=B.map(b=>[X(center(b)),b.v>0||!S.log?Y(b.v):H]);x.lineJoin="round";const dir=(a,b)=>b==null||a===b?K.flat:a>b?UP:DN
  if(S.hit&&S.hit.z>S.hit.a){x.fillStyle=K.hover;x.fillRect(X(S.hit.a),0,X(S.hit.z)-X(S.hit.a),H)}
  if(sum){const y0=S.log?H:Y(0);if(S.view==="line"){x.lineWidth=2;for(let i=1;i<P.length;i++){path(x,[P[i-1],P[i]]);x.strokeStyle=B[i].z>S.end?K.flat:K[S.color];x.stroke()}}else for(let i=0;i<B.length;i++)if(B[i].v){const w=wide(B[i]);x.fillStyle=tint(B[i].z>S.end?K.flat:K[S.color],B[i]===S.hit?1:.72);x.fillRect(P[i][0]-w/2,Math.min(P[i][1],y0-1),w,Math.max(1,y0-P[i][1]))}return}
  // number of sales, along the bottom
  const V=S.g==="x"?split(S.items,1):B,mv=Math.max(...V.filter(b=>!r||b.z>r[0]&&b.a<r[1]).map(b=>b.r.length),1);V.forEach((b,i)=>{const av=q=>q.r.reduce((s,o)=>s+o.v,0)/q.r.length;x.fillStyle=S.sides?K.vol:i?tint(av(b)>=av(V[i-1])?UP:DN,.3):K.b1;const w=wide(b),h=b.r.length/mv*H*.12;x.fillRect((X(b.a)+X(b.z))/2-w/2,H-h,w,h)})
  // separate lines, like buying and selling. whatever is on neither side is a grey dot
  if(S.sides&&S.view==="line"){const one=S.g==="x";for(const[k,name]of S.sides){const col=K[name];const I=S.items.filter(i=>i.side===k),G=one?I.map(i=>({a:i.x,z:i.x,r:[i]})):split(I,S.g),Q=G.map(b=>[X(one?b.a:center(b)),Y(o.value(b.r))]);x.strokeStyle=x.fillStyle=col;x.lineWidth=2;for(let j=1;j<Q.length;j++){x.setLineDash(!one&&G[j].a>G[j-1].z?[4,5]:[]);path(x,[Q[j-1],Q[j]]);x.stroke()}x.setLineDash([]);Q.forEach((p,j)=>{x.fillStyle=col;dot(x,p[0],p[1],3.5);if(G[j].r.length===1){x.fillStyle=K.p;dot(x,p[0],p[1],2.1)}})}x.fillStyle=K.flat;for(const i of S.items)if(!i.side)dot(x,X(i.x),Y(i.v),2.5);return}
  if(S.ghost){const G=S.g==="x"?S.items.map(i=>[X(i.x),Y(i.raw)]):B.map(b=>[X(center(b)),Y(o.raw(b.r))]);path(x,G);x.strokeStyle=K.mk;x.lineWidth=1.5;x.stroke();if(S.g==="x"){x.fillStyle=K.mk;for(const p of G)dot(x,p[0],p[1],2.5)}}
  const lo=b=>Math.min(...b.r.map(i=>i.v)),hi=b=>Math.max(...b.r.map(i=>i.v)),each=()=>{S.items.forEach((i,j)=>{x.fillStyle=i.k<2?K.flat:dir(i.v,S.items[j-1]?.v);const r=S.hit&&S.hit.r[0]===i&&S.hit.r.length===1?6:4;dot(x,X(i.x),Y(i.v),r);x.fillStyle=K.p;dot(x,X(i.x),Y(i.v),r-1.4)})}
  if(S.view==="candle"){for(const b of B){const a=b.r[0].v,z=b.r.at(-1).v,w=Math.min(26,wide(b)),m=center(b),q=X(m);x.fillStyle=x.strokeStyle=b.r.length===1?K.flat:z>=a?UP:DN;x.lineWidth=1;x.beginPath();x.moveTo(q,Y(hi(b)));x.lineTo(q,Y(lo(b)));x.stroke();const t=Math.min(Y(a),Y(z)),h=Math.max(2,Math.abs(Y(a)-Y(z)));x.fillRect(q-w/2,t-(h===2?1:0),w,h)}return}
  if(S.view==="line"&&S.g!=="x"){// shaded lowest to highest, broken where nothing sold
   let run=[];const flush=()=>{if(run.length>1){path(x,[...run.map(j=>[P[j][0],Y(hi(B[j]))]),...run.slice().reverse().map(j=>[P[j][0],Y(lo(B[j]))])]);x.closePath();x.fillStyle=K.shade;x.fill()}else if(run.length&&B[run[0]].r.length>1){const j=run[0];x.fillStyle=K.shade;x.fillRect(P[j][0]-3,Y(hi(B[j])),6,Y(lo(B[j]))-Y(hi(B[j])))}run=[]};const gap=S.g===1?8*DAY:0;B.forEach((b,j)=>{if(j&&b.a-B[j-1].z>gap)flush();run.push(j)});flush()}
  if(B.length){x.lineWidth=S.view==="dots"||S.g==="x"?1.25:2;for(let j=1;j<P.length;j++){const far=S.g!=="x"&&S.g!=="m"&&B[j].a-B[j-1].z>(S.g===1?8*DAY:0);if(S.view==="dots"&&S.g==="x")break;x.setLineDash(far?[4,5]:[]);path(x,[P[j-1],P[j]]);x.strokeStyle=S.view==="dots"?K.mk:dir(B[j].v,B[j-1].v);x.stroke()}x.setLineDash([])}
  if(S.view==="dots"||S.g==="x")each();else{const s=P.length>1&&Math.abs(P[1][0]-P[0][0])<7?2:3.5;B.forEach((b,j)=>{x.fillStyle=K.p;dot(x,P[j][0],P[j][1],s+1.5);x.fillStyle=dir(b.v,B[j-1]?.v);const r=b===S.hit?s+1.5:s;dot(x,P[j][0],P[j][1],r);if(b.r.length===1&&r>2.5){x.fillStyle=K.p;dot(x,P[j][0],P[j][1],r-1.4)}})}}
 line.attachPrimitive({attached(p){redraw=p.requestUpdate},paneViews:()=>[{zOrder:()=>"normal",renderer:()=>({draw:t=>t.useMediaCoordinateSpace(paint)})}]})
 function find(p){if(!p||!S.items.length)return null;if(o.kind==="price"&&(S.g==="x"||S.view==="dots")){let b=null,d=S.g==="x"?60:14;for(const i of S.items){const q=Math.hypot(X(i.x)-p.x,(Y(i.v)-p.y)*(S.g==="x"?.25:1));if(q<d){d=q;b=i}}if(b)return{a:b.x,z:b.x,r:[b],one:b};if(S.g==="x")return null}
  const l=ts.coordinateToLogical(p.x);if(l==null)return null;const t=A0+l*HR;return S.b.find(b=>t>=b.a&&t<b.z)||null}
 // next to the mouse: what's behind this point and what a double click does
 const tell=(h,p)=>{const t=document.getElementById("tip"),s=h&&h.r.length&&p&&o.hint?.(h);if(!s)return;const b=box.getBoundingClientRect(),x=b.left+p.x,y=b.top+p.y;t.textContent=s;t.style.display="block";t.style.left=Math.max(6,Math.min(innerWidth-t.offsetWidth-6,x+14))+"px";t.style.top=(y-t.offsetHeight-12<4?y+18:y-t.offsetHeight-12)+"px"}
 c.subscribeCrosshairMove(e=>{const h=find(e.point);tell(h,e.point);if((h&&h.a)!==(S.hit&&S.hit.a)||!!h!==!!S.hit||h&&h.one!==S.hit.one){S.hit=h;o.legend(h,S.g);redraw()}})
 // the wheel scrolls the page unless the graph was clicked or dragged first, so it doesn't catch you on the way down.
 // ctrl + wheel (or pinching on a trackpad) always zooms, and scrolling sideways always moves the graph
 let active=false
 box.addEventListener("pointerdown",()=>{active=true;setting("wheel","1")});box.addEventListener("pointerleave",()=>{active=false})
 box.addEventListener("wheel",e=>{if(active||e.ctrlKey||e.metaKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)||box.closest(".full"))return;e.stopPropagation();if(!setting("wheel")){setting("wheel","1");const t=document.createElement("div");t.className="zh";t.textContent="Click the graph to zoom with the scroll wheel";box.append(t);setTimeout(()=>t.remove(),2500)}},{capture:true,passive:true})
 // double click shows what's behind that point in the list below
 c.subscribeDblClick(e=>{const h=find(e.point);if(h&&h.r.length)o.click(h,S.g)})
 ts.subscribeVisibleLogicalRangeChange(()=>regroup())
 // drag up or down to move prices too, like tradingview does once auto scale is off
 let from=null;const auto=v=>{S.auto=v;ps.applyOptions({autoScale:v});o.auto?.(v)}
 box.addEventListener("mousedown",e=>{const r=box.getBoundingClientRect();from=e.clientX-r.left<ts.width()&&e.clientY-r.top<r.height-ts.height()?[e.clientX,e.clientY]:null;if(!from&&e.clientX-r.left>=ts.width())S.auto=false},true)
 addEventListener("mousemove",e=>{if(!from)return;const a=Math.abs(e.clientX-from[0]),b=Math.abs(e.clientY-from[1]);if(a+b<4)return;if(b>a&&ps.options().autoScale)auto(false);from=null},true)
 addEventListener("mouseup",()=>{from=null;o.auto?.(ps.options().autoScale)},true)
 document.addEventListener("theme",()=>{c.applyOptions({layout:{background:{color:K.p},textColor:K.dim},grid:{vertLines:{color:K.grid},horzLines:{color:K.grid}},rightPriceScale:{borderColor:K.ln},timeScale:{borderColor:K.ln}});redraw()})
 const api={S,X,Y,chart:c,vis,
  data(items,end){S.items=items;const k=Math.ceil(L(end))+12;if(k!==n){n=k;line.setData(Array.from({length:n},(_,i)=>({time:A0/1e3+i*3600,value:1})))}},
  show(a,b){home=[a,b];auto(true);ts.setVisibleLogicalRange({from:L(a),to:L(b)});regroup(true);requestAnimationFrame(()=>regroup(true))},
  reset(){api.show(...home)},refresh(){regroup(true)},
  log(v){S.log=v;ps.applyOptions({mode:v?1:0});regroup(true)},touch(v){c.applyOptions({handleScroll:{vertTouchDrag:v}})}}
 return api}
// buttons every chart has
function chartTools(root,ch){const card=root.closest(".chartbox");root.onclick=e=>{const b=e.target.closest("button"),t=b?.dataset.t;if(!t)return;if(t==="log"){const v=!ch.S.log;b.setAttribute("aria-pressed",v);ch.log(v)}if(t==="reset")ch.reset();if(t==="full"){const v=card.classList.toggle("full");b.setAttribute("aria-pressed",v);document.body.classList.toggle("lock",v);ch.touch(v)}}
 addEventListener("keydown",e=>{if(e.key==="Escape"&&card.classList.contains("full"))root.querySelector("[data-t=full]").click()})}
