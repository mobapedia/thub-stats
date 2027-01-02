{
const $=id=>document.getElementById("t-"+id),DAYS=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]
const el=(tag,props={},...kids)=>{const e=document.createElement(tag);for(const k in props)k in e&&k!=="style"?e[k]=props[k]:e.setAttribute(k,props[k]);e.append(...kids);return e}
const nf=(x,d=0)=>x.toLocaleString("en-US",{maximumFractionDigits:d})
const pct=(a,b)=>b?(a/b*100).toFixed(1)+"%":"–"
const dur=m=>m<1?Math.round(m*60)+" sec":m<60?nf(m,1)+" min":m<2880?nf(m/60,1)+" hours":nf(m/1440,1)+" days"
const hh=h=>(h%12||12)+(h<12?" AM":" PM")
const local=Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC" // each visitor's own browser
const base={person:"",period:"all",tz:local,cur:"i",which:"c",heat:"n",view:"bars",grp:"auto",sort:"n",dir:-1,shown:25}
let S={...base},ALL=[],names=[]
const usdf=x=>"$"+x.toLocaleString("en-US",{minimumFractionDigits:Math.abs(x-Math.round(x))>.004?2:0,maximumFractionDigits:2})
const val=r=>r[S.cur]||0,money=x=>S.cur==="u"?usdf(x):nf(x,2)+(x===1?" ingot":" ingots")
const CUR=()=>S.cur==="u"?"Dollars":"Ingots"
const med=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2}
const sum=a=>a.reduce((x,y)=>x+y,0)

// local hour, weekday, date for every row, worked out again only when the timezone changes
let stamped=""
function stamp(){if(stamped===S.tz)return;stamped=S.tz
 const f=new Intl.DateTimeFormat("en-US",{timeZone:S.tz,hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit"})
 for(const r of ALL){const p={};for(const x of f.formatToParts(r.t))p[x.type]=+x.value
  const day=Date.UTC(p.year,p.month-1,p.day);r.h=p.hour;r.day=day;r.w=(new Date(day).getUTCDay()+6)%7;r.wk=day-r.w*864e5;r.mo=p.year*12+p.month-1;r.x=day+p.hour*36e5+r.t%36e5}}
const mName=(m,o={month:"short"})=>new Date(Date.UTC(Math.floor(m/12),m%12,1)).toLocaleDateString("en-US",{timeZone:"UTC",...o})
const dName=(d,o={month:"short",day:"numeric"})=>new Date(d).toLocaleDateString("en-US",{timeZone:"UTC",...o})

function nice(max){if(max<=0)return[1];const raw=max/4,p=10**Math.floor(Math.log10(raw)),st=[1,2,2.5,5,10].map(x=>x*p).find(x=>x>=raw&&(max>=4?x>=1&&Number.isInteger(x):true))||raw,o=[];for(let v=st;v<max+st*.999;v+=st)o.push(v);return o}
// items: {l label, x axis text or "", v value, tip, s shown value}
function bars(id,title,note,items,color,fmt=v=>nf(v),max){const c=$(id);c.replaceChildren(el("h2",{textContent:title}),el("p",{textContent:note}))
 if(!items.length||!items.some(i=>i.v)){c.append(el("p",{textContent:"No data."}));return}
 const ticks=max?[25,50,75,100]:nice(Math.max(...items.map(i=>i.v))),top=ticks.at(-1)
 const plot=el("div",{className:"plot",role:"img","aria-label":title+". "+note+""})
 for(const t of ticks){const g=el("div",{className:"gl"},el("b",{textContent:fmt(t)}));g.style.bottom=t/top*100+"%";plot.append(g)}
 const cols=el("div",{className:"cols"});cols.style.setProperty("--s",color)
 for(const i of items){const b=el("i");b.style.height=i.v/top*100+"%";if(i.v&&i.v/top<.01)b.style.height="2px"
  const k=el("div",{className:"col","data-tip":i.l+"\n"+i.s+(i.tip?"\n"+i.tip:"")},b);if(i.x)k.append(el("u",{textContent:i.x}));cols.append(k)}
 plot.append(cols);c.append(plot)}
function pair(id,title,keys,rows,key,label,axis){const n=new Map(keys.map(k=>[k,[]]));for(const r of rows)n.get(key(r))?.push(r)
 const g=keys.map((k,j)=>({k,j,r:n.get(k)})),tot=rows.length,tv=sum(rows.map(val))
 const best=f=>g.reduce((a,b)=>f(b)>f(a)?b:a,g[0]),V=x=>sum(x.r.map(val))
 const bn=g.length&&best(x=>x.r.length),bv=g.length&&best(V)
 bars(id+"n","Trades by "+title,tot?`Peak: ${label(bn.k)} (${pct(bn.r.length,tot)})`:"",g.map(x=>({l:label(x.k),x:axis(x.k,x.j),v:x.r.length,s:nf(x.r.length)+(x.r.length===1?" trade":" trades"),tip:pct(x.r.length,tot)+" of all"})),"var(--n)")
 bars(id+"v",CUR()+" by "+title,tv?`Peak: ${label(bv.k)} (${pct(V(bv),tv)})`:"",g.map(x=>{const big=Math.max(0,...x.r.map(val));return{l:label(x.k),x:axis(x.k,x.j),v:V(x),s:money(V(x)),tip:big?"Largest single trade: "+money(big):""}}),`var(--${S.cur})`,v=>(S.cur==="u"?"$":"")+nf(v,1))}
function rowsOf(id,title,note,items,color){const c=$(id);c.replaceChildren(el("h2",{textContent:title}),el("p",{textContent:note}));if(!items.length)c.append(el("p",{textContent:"No data."}))
 const m=Math.max(1,...items.map(i=>i.v));for(const i of items){const b=el("s");b.style.width=i.v/m*100+"%";const e=el("em",{},i.who?who(i.who):i.l);const r=el("div",{className:"row","data-tip":i.tip||i.l+"\n"+i.s},e,el("div",{},b),el("b",{textContent:i.s}));r.style.setProperty("--s",color);c.append(r)}}
const who=n=>el("button",{className:"link",textContent:n,onclick(){set({person:n});scrollTo({top:0})}})

function inPeriod(r,last){if(S.period==="all")return true;if(S.period[0]==="d")return r.t>last-S.period.slice(1)*864e5;return r.mo===+S.period.slice(1)}
function draw(){if(!ALL.length||!shown)return;setPath("trades",S.person);stamp()
 const last=ALL.at(-1).t,P=S.person,inP=ALL.filter(r=>inPeriod(r,last)),mine=P?inP.filter(r=>r.a===P||r.b===P):inP
 const T=S.which==="c"?mine.filter(r=>r.c):mine,judged=mine.filter(r=>!r.r),ok=judged.filter(r=>r.c)
 const H=Array(24).fill(0);for(const r of T)H[r.h]++
 // busiest three hours in a row
 let b=0,bs=-1;for(let h=0;h<24;h++){const s=H[h]+H[(h+1)%24]+H[(h+2)%24];if(s>bs){bs=s;b=h}}
 const ing=T.filter(r=>r.i!=null),usd=T.filter(r=>r.u!=null),D=ok.filter(r=>r.d!=null).map(r=>r.d/6e4),people=new Set(T.flatMap(r=>[r.a,r.b]))
 const all=S.period==="all",end=ALL.at(-1).t,rec=T.filter(r=>r.t>end-30*DAY),was=T.filter(r=>r.t<=end-30*DAY&&r.t>end-60*DAY),ch30=all&&was.length>9?rec.length/was.length-1:null,noun=S.which==="c"?"confirmed trades":"reports"
 $("nm").textContent=P||"All traders";$("px").textContent=nf(all?rec.length:T.length);$("px").className=$("ch").className=ch30==null?"":ch30>0?"up":ch30<0?"dn":"dim";$("ch").textContent=ch30==null?"":(ch30>0?"+":ch30<0?"−":"")+Math.abs(ch30*100).toFixed(1)+"%"
 $("pl").textContent=noun+", "+(all?"last 30 days":$("period").selectedOptions[0].textContent.toLowerCase().replace(/^[a-z]+ \d{4}$/,m=>m[0].toUpperCase()+m.slice(1)))
 $("kv").replaceChildren(...[...(all?[["Trades, all time",nf(T.length)]]:[]),["Ingots",nf(sum(ing.map(r=>r.i)),2)],["Median trade",nf(med(ing.map(r=>r.i)),2)+" ingots"],["Dollars",usdf(sum(usd.map(r=>r.u)))],["Dollar trades",nf(usd.length)],["Confirmation rate",pct(ok.length,judged.length)],["Median confirmation time",D.length?dur(med(D)):"–"],P?["Partners",nf(people.size?people.size-1:0)]:["Traders",nf(people.size)],...(T.length>9?[["Peak hours",hh(b)+" – "+hh((b+3)%24)]]:[])].map(([a,c])=>el("div",{},el("span",{textContent:a}),el("b",{textContent:c}))))
 pair("h1","hour",[...Array(24).keys()],T,r=>r.h,h=>hh(h)+" to "+hh((h+1)%24),h=>h%6?"":hh(h))
 pair("h2","weekday",[0,1,2,3,4,5,6],T,r=>r.w,d=>["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"][d],d=>DAYS[d])
 tchart(T);list(T)
 // heat
 const hv=S.heat==="v",G=Array.from({length:7},()=>Array.from({length:24},()=>[0,0]));for(const r of T){const g=G[r.w][r.h];g[0]++;g[1]+=val(r)}
 const mx=Math.max(1e-9,...G.flat().map(g=>g[+hv])),box=el("div",{className:"heat"});box.style.setProperty("--s",hv?`var(--${S.cur})`:"var(--n)")
 G.forEach((R,d)=>{box.append(el("span",{textContent:DAYS[d]}));R.forEach((g,h)=>{const i=el("i",{"data-tip":`${DAYS[d]} ${hh(h)}\n${nf(g[0])} trades, ${money(g[1])}`});i.style.setProperty("--p",g[+hv]/mx*100+"%");box.append(i)})})
 box.append(el("span"),...G[0].map((_,h)=>el("span",{textContent:h%6?"":hh(h)})))
 const key=el("div",{className:"key"},"0",el("i"),hv?money(mx):nf(mx)+" trades");key.style.setProperty("--s",hv?`var(--${S.cur})`:"var(--n)");$("heat").replaceChildren(box,key)
 document.querySelectorAll("#t-seg button").forEach(x=>x.setAttribute("aria-pressed",x.dataset.m===S.heat))
 // confirmations
 const mos=[];if(inP.length)for(let m=inP[0].mo;m<=inP.at(-1).mo;m++)mos.push(m)
 const cm=mos.map(m=>{const a=judged.filter(r=>r.mo===m),k=a.filter(r=>r.c).length;return{l:mName(m,{month:"long",year:"numeric"}),x:mName(m),v:a.length?k/a.length*100:0,s:`${pct(k,a.length)} (${k} of ${a.length})`}})
 bars("cf","Confirmation rate by month",`${nf(ok.length)} of ${nf(judged.length)} overall`,cm,"var(--n)",v=>nf(v)+"%",1)
 const B=[[1,"Under 1 min"],[5,"1 to 5 min"],[60,"5 to 60 min"],[360,"1 to 6 hours"],[1440,"6 to 24 hours"],[1/0,"Over 24 hours"]],bk=(v,arr)=>arr.findIndex(x=>v<x[0])
 const dc=B.map(()=>0);D.forEach(d=>dc[bk(d,B)]++)
 rowsOf("cd","Time to confirmation",D.length?`Median ${dur(med(D))}, from ${nf(D.length)} confirmations sent as a reply`:"",D.length?B.map((x,j)=>({l:x[1],v:dc[j],s:pct(dc[j],D.length),tip:x[1]+"\n"+nf(dc[j])+" trades"})):[],"var(--n)")
 // sizes
 const Z=S.cur==="u"?[[5,"Under $5"],[10,"$5 to $9.99"],[25,"$10 to $24.99"],[50,"$25 to $49.99"],[100,"$50 to $99.99"],[1/0,"$100 or more"]]:[[1,"Under 1"],[5,"1 to 4.99"],[10,"5 to 9.99"],[25,"10 to 24.99"],[50,"25 to 49.99"],[100,"50 to 99.99"],[250,"100 to 249.99"],[1/0,"250 or more"]]
 const vs=T.filter(r=>r[S.cur]!=null).map(val),zc=Z.map(()=>[0,0]);vs.forEach(v=>{const z=zc[bk(v,Z)];z[0]++;z[1]+=v})
 const desc=[...vs].sort((x,y)=>y-x),tenth=Math.ceil(desc.length/10)
 rowsOf("sz",`Trade size distribution, ${CUR().toLowerCase()}`,vs.length>=10?`Top 10% of trades are ${pct(sum(desc.slice(0,tenth)),sum(vs))} of the value`:"",vs.length?Z.map((z,j)=>({l:z[1],v:zc[j][0],s:nf(zc[j][0]),tip:`${z[1]}\n${nf(zc[j][0])} trades worth ${money(zc[j][1])}`})):[],`var(--${S.cur})`)
 const pm2=new Map();for(const r of T){const k=P?(r.a===P?r.b:r.a):[r.a,r.b].sort().join("\n");const o=pm2.get(k)||[0,0];o[0]++;o[1]+=val(r);pm2.set(k,o)}
 const tp=[...pm2].sort((x,y)=>y[1][0]-x[1][0]||y[1][1]-x[1][1]).slice(0,8)
 rowsOf("pr",P?"Top trading partners":"Top trading pairs","",tp.map(([k,o])=>({who:P?k:0,l:k.replace("\n"," + "),v:o[0],s:nf(o[0]),tip:`${k.replace("\n"," and ")}\n${nf(o[0])} trades, ${money(o[1])}`})),"var(--n)")
 // active traders, everyone only
 $("growth").hidden=!!P;if(!P){const first=new Map(),src=S.which==="c"?ALL.filter(r=>r.c):ALL;for(const r of src)for(const n of[r.a,r.b])if(!first.has(n))first.set(n,r.mo)
  const am=mos.map(m=>{const s=new Set(T.filter(r=>r.mo===m).flatMap(r=>[r.a,r.b]));return[m,s.size,[...s].filter(n=>first.get(n)===m).length]}),mk=j=>am.map(a=>({l:mName(a[0],{month:"long",year:"numeric"}),x:mName(a[0]),v:a[j],s:nf(a[j])+" people"}))
  bars("ac","Active traders by month","",mk(1),"var(--n)");bars("nw","New traders by month","",mk(2),"var(--n)")}
 board(inP);const tb=T.filter(r=>r[S.cur]).sort((x,y)=>val(y)-val(x)).slice(0,15)
 $("top").replaceChildren(el("thead",{},el("tr",{},el("th",{textContent:"Reported by"}),el("th",{className:"l",textContent:"Traded with"}),...["Value","Date","Confirmed"].map(x=>el("th",{textContent:x})))),el("tbody",{},...tb.map(r=>el("tr",{},el("td",{className:"name"},who(r.a)),el("td",{className:"l"},who(r.b)),el("td",{textContent:money(val(r))}),el("td",{textContent:dName(r.day,{month:"short",day:"numeric"})}),el("td",{textContent:r.c?"Yes":"No"})))))
 if(!tb.length)$("top").replaceChildren(el("tbody",{},el("tr",{},el("td",{textContent:"No data."}))))
}
let ch,cT=[],pick=null,sig=""
const mv=r=>S.heat==="v"?sum(r.map(val)):r.length,mf=x=>S.heat==="v"?(S.cur==="u"?"$":"")+nf(x,x<10?2:0):nf(x,x<10?1:0)
function tchart(T,keep){cT=T;if(!ch){ch=tvChart($("chart"),{kind:"sum",fmt:mf,value:mv,pick:d=>d>120?7:d>24?1:d>6?.25:"h",
  legend(h,g){const b=(x,y)=>[x?x+" ":"",el("b",{textContent:y})];if(!h){$("lg").replaceChildren(...b("",(S.heat==="v"?CUR():"Trades")+" per "+GN[g]));return}$("lg").replaceChildren(...b("",when(h,g)),...b("Trades",nf(h.r.length)),...b(CUR(),nf(sum(h.r.map(val)),2)))},
  range(x){$("inv").replaceChildren("On screen",...[["Trades",nf(x.length)],["Ingots",nf(sum(x.map(r=>r.i||0)),0)],["Dollars",usdf(sum(x.map(r=>r.u||0)))],["Traders",nf(new Set(x.flatMap(r=>[r.a,r.b])).size)]].map(([a,c])=>el("span",{},a+" ",el("b",{textContent:c}))))},
  hint:h=>`${nf(h.r.length)} ${h.r.length===1?"trade":"trades"}${h.z>S.end0?"\nThis period isn't over yet":""}\nDouble click to list ${h.r.length===1?"it":"them"} below`,click(h,g){pick=[h,when(h,g)];list(cT);$("lt").scrollIntoView({block:"center",behavior:"smooth"})},auto:v=>$("auto").setAttribute("aria-pressed",v)});chartTools($("tools"),ch);$("auto").onclick=()=>{ch.S.auto=true;ch.chart.priceScale("right").applyOptions({autoScale:true});$("auto").setAttribute("aria-pressed","true")}}
 Object.assign(ch.S,{color:S.heat==="v"?"i":"n",view:S.view,group:["auto","m","h"].includes(S.grp)?S.grp:+S.grp});const s=[S.period,S.person,S.tz,S.which,ALL.length].join(),end=ALL.at(-1).x;ch.S.end=S.end0=end;ch.data(T,end+4*DAY);if(s!==sig||!keep&&!T.length){sig=s;pick=null;const a=T.length?T[0].x:A0,z=T.length?T.at(-1).x:end;ch.show(Math.max(A0-DAY,a-(z-a>40*DAY?7:1)*DAY),z+(z-a>40*DAY?4:1)*DAY)}else ch.refresh()}
function list(T){const v=(pick?pick[0].r:T).slice(-200).reverse();$("lt").textContent=pick?"Trades, "+pick[1]:"Recent trades";$("all").hidden=!pick;$("list").replaceChildren(el("thead",{},el("tr",{},...["Time","Reported by","Traded with","Value","Confirmed"].map((h,j)=>el("th",{className:j<3?"l":"",textContent:h})))),el("tbody",{},...v.map(r=>el("tr",{},el("td",{textContent:dName(r.x)+", "+new Date(r.x).toISOString().slice(11,16)}),el("td",{className:"l"},who(r.a)),el("td",{className:"l"},who(r.b)),el("td",{textContent:r.i!=null?nf(r.i,2)+" ingots":r.u!=null?usdf(r.u):"–"}),el("td",{className:r.c?"":"dn",textContent:r.c?r.d!=null?dur(r.d/6e4):"yes":"no"})))))}
function board(inP){const M=new Map(),g=n=>{if(!M.has(n))M.set(n,{name:n,n:0,i:0,u:0,sz:[],j:0,k:0,p:new Set(),h:Array(24).fill(0)});return M.get(n)}
 for(const r of inP)for(const[n,o]of r.a===r.b?[[r.a,r.b]]:[[r.a,r.b],[r.b,r.a]]){const x=g(n);if(!r.r){x.j++;x.k+=r.c}if(S.which==="c"&&!r.c)continue;x.n++;x.i+=r.i||0;x.u+=r.u||0;if(r.i!=null)x.sz.push(r.i);x.p.add(o);x.h[r.h]++}
 const L=[...M.values()].filter(x=>x.n);for(const x of L){x.m=med(x.sz);x.c=x.j?x.k/x.j:0;x.q=x.p.size;x.b=x.n<10?-1:x.h.indexOf(Math.max(...x.h))}
 const C=[["name","Trader"],["n","Trades"],["i","Ingots"],["u","Dollars"],["m","Median ingots"],["c","Confirmed"],["q","Partners"],["b","Peak hour"]]
 L.sort((x,y)=>(S.sort==="name"?x.name.localeCompare(y.name):x[S.sort]-y[S.sort])*S.dir||y.n-x.n)
 $("lb").replaceChildren(el("thead",{},el("tr",{},...C.map(([k,t])=>{const th=el("th",{className:k==="name"?"name":""},el("button",{textContent:t+(S.sort===k?(S.dir<0?" ↓":" ↑"):""),onclick(){set(S.sort===k?{dir:-S.dir}:{sort:k,dir:k==="name"?1:-1},1)}}));if(S.sort===k)th.setAttribute("aria-sort",S.dir<0?"descending":"ascending");return th}))),el("tbody",{},...L.slice(0,S.shown).map(x=>el("tr",{},el("td",{className:"name"},who(x.name)),...[nf(x.n),nf(x.i,2),x.u?usdf(x.u):"–",x.sz.length?nf(x.m,2):"–",pct(x.k,x.j),nf(x.q),x.b<0?"–":hh(x.b)].map(t=>el("td",{textContent:t}))))))
 $("more").hidden=L.length<=S.shown;$("more").textContent=`Show more (${nf(L.length-S.shown)} left)`}

function set(ch){Object.assign(S,ch);sync();draw();try{localStorage.setItem("trading-stats-trades",JSON.stringify({tz:S.tz===local?undefined:S.tz,cur:S.cur,which:S.which,view:S.view}))}catch{}}
function sync(){if(/^#trades\b/.test(location.hash)&&document.activeElement!==document.getElementById("find"))document.getElementById("find").value=S.person;for(const k of["period","tz","cur","which"])$(k).value=S[k];for(const[i,k]of[["m","heat"],["view","view"],["grp","grp"]])for(const b of $(i).children)b.setAttribute("aria-pressed",b.dataset.v===S[k])}
function load(rows,msg){ALL=rows.sort((x,y)=>x.t-y.t);stamped="";stamp();const cnt=new Map();for(const r of ALL)for(const n of[r.a,r.b])cnt.set(n,(cnt.get(n)||0)+1)
 names=[...cnt].sort((x,y)=>y[1]-x[1]).map(x=>x[0]);$("people").replaceChildren(...names.map(n=>el("option",{value:n})))
 const ms=[...new Set(ALL.map(r=>r.mo))].reverse();$("period").replaceChildren(el("option",{value:"all",textContent:"All time"}),el("option",{value:"d30",textContent:"Last 30 days"}),el("option",{value:"d90",textContent:"Last 90 days"}),...ms.map(m=>el("option",{value:"m"+m,textContent:mName(m,{month:"long",year:"numeric"})})))
 if(!cnt.has(S.person))S.person="";if(![...$("period").options].some(o=>o.value===S.period))S.period="all";$("msg").textContent=msg||"";sync();if(shown)draw()}

let zones=["UTC"];try{zones=[...new Set([...Intl.supportedValuesOf("timeZone"),local,"UTC"])].sort()}catch{zones=[...new Set([local,"UTC"])]}
$("tz").replaceChildren(...zones.map((z,j)=>el("option",{value:z,textContent:z.replaceAll("_"," ")})))
try{const o=JSON.parse(localStorage.getItem("trading-stats-trades"));if(o){if(zones.includes(o.tz))S.tz=o.tz;if("iu".includes(o.cur))S.cur=o.cur;if(["c","all"].includes(o.which))S.which=o.which;if(["bars","line"].includes(o.view))S.view=o.view}}catch{}
for(const k of["period","tz","cur","which"])$(k).onchange=e=>set({[k]:e.target.value})
window.tradeFind=(x,go)=>{const v=x.trim().toLowerCase(),m=names.find(n=>n.toLowerCase()===v)||go&&v&&(names.find(n=>n.toLowerCase().startsWith(v))||names.find(n=>n.toLowerCase().includes(v)));$("msg").textContent=go&&v&&!m?`No trader called "${x}".`:"";if(go&&m)document.getElementById("find").value=m;if((!v||m)&&(m||"")!==S.person){S.person=m||"";draw()}}
window.tradePerson=()=>S.person
ROUTES.trades=n=>{if(n!==S.person&&(!n||names.includes(n)))set({person:n})}
window.tradeSpan=()=>[ALL[0].t,ALL.at(-1).t]
$("reset").onclick=()=>{$("msg").textContent="";set({...base});document.getElementById("find").value=""}
$("seg").onclick=e=>{const m=e.target.dataset.m;if(m)set({heat:m})}
$("more").onclick=()=>set({shown:S.shown+50})
$("m").onclick=e=>{const v=e.target.dataset.v;if(v)set({heat:v})}
for(const k of["view","grp"])$(k).onclick=e=>{const v=e.target.dataset.v;if(v){S[k]=v;sync();tchart(cT,true);set({})}}
$("all").onclick=()=>{pick=null;list(cT)}
// drawn the first time the tab opens
let shown=false;document.addEventListener("view",e=>{if(e.detail==="trades"&&!shown){shown=true;if(ALL.length)draw()}})
load(DATA.trades.slice())
}
