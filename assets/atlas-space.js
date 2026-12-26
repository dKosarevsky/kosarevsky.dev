// Seeded geometry, no textures or dependencies. The only moving stars with
// bright cores are actual projects. Background dust never creates graph edges.
const PI=Math.PI, tau=2*PI;
const noise=i=>(Math.sin(i*17.71+1.21)*31527.96%1+1)%1;
const seed=s=>[...s].reduce((a,c)=>(Math.imul(a,31)+c.codePointAt(0))>>>0,7);
const clamp=(v,a,b)=>Math.min(b,Math.max(v,a));
const palette=['#a6a5ff','#72e3fc','#ffaf72','#c8ff64','#66ebc0','#ff93ce','#ffdb88','#72aaff'];

// Each project has one home on this overview. Additional memberships stay in the index.
export function galaxies(graph,month) {
  const assigned=new Set(), homes=new Map(), sky=[];
  const latest=month||graph.roots.reduce((m,n)=>n.role?[m,n.dates?.[1]||'',n.dates?.[3]?.at(-1)||''].sort()[2]:m,'');
  function add(hub) {
    const children=hub.children.filter(n=>!assigned.has(n.id) && !n.stub);
    if (!children.length) return;
    const id=hub.id;
    const color=({'Interactive Games':'#9abfff','Interactive research':'#ffb05c','Agent Anvil':'#c8ff64'})[hub.name] || palette[seed(id)%palette.length];
    const g={...hub,name:hub.name.replace(/ collection$/,''),color,children,stars:[],portals:[],guests:hub.children.filter(n=>!children.includes(n) && !n.stub)};
    const coords=children.map(n=>n.pos||[0,0]);
    g.center=[0,1].map(i=>coords.reduce((sum,p)=>sum+p[i],0)/coords.length);
    for (const n of children) {
      homes.set(n.id,g);
      assigned.add(n.id);
      const activity=n.dates?.[2]?.[latest]||0;
      const release=n.dates?.[3]?.includes(latest);
      const [x,y]=n.pos||g.center;
      g.stars.push({n,key:seed(n.id),angle:Math.atan2(y-g.center[1],x-g.center[0]),release,born:!!latest && n.dates?.[0]===latest,power:Math.min(1,Math.log2(activity+1)/5)});
    }
    // Bend orbits toward a shared centre of mass for closely related stars.
    for(const s of g.stars){
      const near=g.stars.filter(u=>u!==s && graph.concepts.some(c=>c.children.includes(s.n)&&c.children.includes(u.n)));
      if(near.length){
        const angles=near.map(u=>u.angle+noise(u.key+315)*.6);
        s.pull=[Math.cos,Math.sin].map(fn=>angles.reduce((sum,a)=>sum+fn(a),0)/near.length);
      }
    }
    sky.push(g);
  }
  for (const h of [...graph.systems.filter(h=>!h.name.endsWith(' collection')),
                   ...graph.collections,...graph.systems.filter(h=>h.name.endsWith(' collection'))]) {
    if(h.eligible===false)continue;
    if (h.type!=='Collection' || h.children.filter(n=>!assigned.has(n.id)).length>=2) add(h);
  }
  for (const [name,sets] of [['Independent AI',[0]],['Learning',[3]],['Studio',[1,2,4]],['Data & systems',[6]],['Engineering',[5,7]]]) {
    add({id:'Sky:'+name,name,kind:'Region',group:sets[0],hub:true,
      children:graph.roots.filter(n=>n.role && sets.includes(n.group))});
  }
  // Keep the strongest concrete path per reason, including both directions.
  const bridges=new Map();
  function connect(a,b,label,score,via,tier=0,type) {
    let x=homes.get(a),y=homes.get(b);
    if (!x || !y || x===y) return;
    if (x.id>y.id) { [x,y]=[y,x]; [a,b]=[b,a]; }
    const key=x.id+'|'+y.id;
    if (!bridges.has(key)) bridges.set(key,[x,y,new Map()]);
    const choices=bridges.get(key)[2];
    const covers=name=>graph.byId.get('Concept:'+name)?.children.some(n=>n.id===a||n.id===b);
    if (via==='Concept:Local inference' && covers('Agent evaluation')) tier=1;
    if (via==='Concept:Agent environments' && covers('Agent evaluation') && covers('Agent games')) tier=0;
    const path=via?[a,via,b]:[a,b], prior=choices.get(label);
    if (!prior || score>prior.score || score===prior.score && path.join()<prior.path.join()) {
      choices.set(label,{label,path,score,tier,type});
    }
  }
  const rank=new Map();
  for (const [a,b,kind,weight] of graph.edges) {
    if (kind==='concept') rank.set(a+'|'+b,weight);
    else if (kind!=='tech') connect(a,b,graph.byId.get(a).name+' ↔ '+graph.byId.get(b).name,weight,null,0,kind);
  }
  for (const c of graph.concepts) {
    // One best-supported representative per home avoids quadratic work within a galaxy.
    const reps=new Map();
    for (const n of c.children) {
      const g=homes.get(n.id), old=reps.get(g);
      if (!g) continue;
      const score=rank.get(n.id+'|'+c.id)-(n.role==='Design'?4:0);
      if (!old || score>old.score || score===old.score && n.id<old.id) reps.set(g,{id:n.id,score});
    }
    const tier=/^(Databases|Service deployment|Web APIs|Web applications)$/.test(c.name) || c.facet==='f'?2:
      /^(Administration panels|Telegram sign-in|Consent checks|Socket programming|SMTP delivery|Schema contracts|Agent environments|Language models|Text processing|Programming exercises|Python learning|Personal productivity|Generative audio|Developer productivity|Rust & Python|Data science|Agent skills|WebSocket streaming|University courses|Voice & sound|Model benchmarking)$/.test(c.name)?1:0;
    const ids=[...reps.values()];
    ids.forEach((a,i)=>ids.slice(i+1).forEach(b=>connect(a.id,b.id,c.name,(a.score+b.score)/2,c.id,tier)));
  }
  graph.sky=sky.sort((a,b)=>a.center[1]-b.center[1] || a.center[0]-b.center[0]);
  graph.bridges=[];
  for (const [key,[a,b,choices]] of bridges) {
    const ranked=[...choices.values()].sort((x,y)=>x.tier-y.tier || y.score-x.score || x.label.localeCompare(y.label,'en'));
    // Synonyms and repeated endpoints are one signal. A second path must supply two fresh witnesses.
    const used=new Set();
    let support=0;
    for (const {path,tier} of ranked) {
      if (tier!==ranked[0].tier) continue;
      const x=path[0],y=path.at(-1);
      if (!used.has(x) && !used.has(y)) { used.add(x);used.add(y);support++; }
    }
    const best=ranked[0], labels=[...choices.keys()];
    // Confidence and navigation value are separate. Common infrastructure
    // remains reachable without outranking source-backed relationships.
    const strength=Math.min(best.path.length===2?100:78,best.score+Math.min(6,3*(support-1)))/100;
    graph.bridges.push([a,b,labels,best.path,strength,key,best.tier]);
    a.portals.push([b,ranked,strength]);
    b.portals.push([a,ranked.map(r=>({...r,path:[...r.path].reverse()})),strength]);
  }
  graph.bridges.sort((a,b)=>a[6]-b[6] || b[4]-a[4] || a[5].localeCompare(b[5],'en'));
  for (const g of sky) g.portals.sort((a,b)=>a[1][0].tier-b[1][0].tier || b[2]-a[2] || a[0].id.localeCompare(b[0].id,'en'));
  // Join disconnected components with the fewest real, subdued paths.
  const component=new Map(sky.map(g=>[g,g]));
  graph.lanes=new Set();
  for(const [a,b,,,,key,tier] of graph.bridges) {
    const old=component.get(a),next=component.get(b);
    if(old===next) continue;
    if(tier) graph.lanes.add(key);
    for(const [h,v] of component) if(v===old) component.set(h,next);
  }
  for (const g of sky) {
    // Show intersections as an intermediate zoom level. Keep peer galaxies reachable.
    const seen=new Set();
    g.clusters=[];
    const constellations=g.name==='Engineering' ? [...graph.concepts,...graph.tech.filter(h=>h.children.length<=12)]:graph.concepts;
    for (const c of constellations) {
      const members=c.children.filter(n=>g.children.includes(n));
      const key=members.map(n=>n.id).sort().join('|');
      if (members.length<2 || members.length===g.children.length || seen.has(key)) continue;
      seen.add(key);
      g.clusters.push({...c,children:members});
    }
  }
  return graph;
}

function spiral(color,key) {
  const layer=document.createElement('canvas');
  layer.width=layer.height=320;
  const c=layer.getContext('2d');
  c.translate(160,160);
  c.globalCompositeOperation='lighter';
  const arms=2+key%3;
  for(let i=0;i<2600;i++) {
    const d=noise(i+key)**1.6;
    const a=d*6.7+i%arms*tau/arms+noise(i+13)*(.5+d*.3);
    const x=d*141*Math.cos(a)+(noise(i*3)-.5)*28;
    const y=d*141*Math.sin(a)+(noise(i*7)-.5)*28;
    const r=i%9?noise(i+5)*1.8:5+noise(i)*16;
    c.fillStyle=i%6?color:'#fff';
    c.globalAlpha=(1-d*.72)*(i%9?.52:.026);
    c.beginPath();c.arc(x,y,r,0,tau);c.fill();
  }
  return layer;
}

export function createSky(canvas,select) {
  const ctx=canvas.getContext('2d',{alpha:false});
  if (!ctx) return null;
  let graph,w,h,frame=0,last=0,t=0,visible=true,moving=false,hot,drag,turn=0,pitch=0,flight;
  let hits=[],started=0,previous=new Map(),origin;
  const layers=new Map();
  const hint=canvas.parentNode.querySelector('.atlas-hint');
  function request() {
    if (!frame && !canvas.hidden && visible && !document.hidden) frame=requestAnimationFrame(draw);
  }
  function light(x,y,size,color,alpha=1) {
    const g=ctx.createRadialGradient(x,y,0,x,y,size);
    for (const [r,v] of [[0,'ff'],[.12,'ac'],[.45,'30'],[1,'00']]) g.addColorStop(r,color+v);
    ctx.globalAlpha=alpha;ctx.fillStyle=g;ctx.fillRect(x-size,y-size,size*2,size*2);
    ctx.globalAlpha=1;
  }
  function star(x,y,r,color,power,born) {
    light(x,y,r*(5+power*3),color,.74);
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
    if (born || power>.75) {
      const length=r*(5+Math.sin(t*3));
      ctx.fillStyle=color+'99';ctx.fillRect(x-length,y-.5,length*2,1);ctx.fillRect(x-.5,y-length,1,length*2);
    }
  }
  function draw(now) {
    frame=0;
    if (!graph || !w || !h || !visible || canvas.hidden || document.hidden) return;
    if (moving && now-last<32 && !drag) return request();
    const dt=last && moving?Math.min(.065,(now-last)/1000):0;
    t+=dt; last=now;
    ctx.fillStyle='#050810';ctx.fillRect(0,0,w,h);
    hits=[];
    const {sky,bridges}=graph, mobile=w<560;
    const scale=Math.sqrt(17/Math.max(17,sky.length));
    const cw=Math.min(w*(mobile?.31:.2),mobile?122:176)*scale,ch=(h-68)*(mobile?.17:.23)*scale;
    const radius=Math.max(10,Math.min(cw*.5,ch*.59));
    const positions=new Map();
    for (const [i,g] of sky.entries()) {
      const key=seed(g.id),depth=noise(key);
      const pos=graph.web?.[g.id],d=mobile?2:0;
      const u=pos?pos[d]/1000:.5+.44*Math.cos(i*2.4);
      const v=pos?pos[d+1]/1000:.5+.44*Math.sin(i*2.4);
      const x=cw*.5+u*(w-cw)+cw*Math.sin(turn+key+t*.09)*.026;
      const y=(mobile?26:0)+ch*.48+v*(h-ch-(mobile?85:62))+ch*(Math.cos(key+t*.13)*.026+pitch*(depth-.5)*.14);
      positions.set(g,{g,key,x,y,r:radius*(.67+.33*Math.min(1,Math.sqrt(g.children.length/8)))*(hot===g?1.15:1)});
    }
    const age=moving?Math.min(1,(t-started)*1.25):1;
    if(age===1) origin=null;
    if(origin){
      const scale=ctx.getTransform().a;
      for(const p of positions.values()){
        const last=p.g.stars.map(s=>origin.get(s.n.id)).filter(Boolean);
        if(!last.length)continue;
        const f=(1-age)**3;
        p.r*=1-.5*f;
        for(const [i,axis] of ['x','y'].entries())
          p[axis]+=(last.reduce((v,u)=>v+u[i],0)/last.length/scale-p[axis])*f;
      }
    }
    const lens=!flight && positions.get(hot);
    function bend(x,y) {
      const dx=x-lens.x,dy=y-lens.y;
      const k=.32*lens.r*lens.r/(dx*dx+dy*dy+lens.r*lens.r*.18);
      return [x+dx*k,y+dy*k];
    }
    for (let i=0;i<520;i++) {
      const z=noise(i+123);
      let x=((noise(i)+turn*z*.08)%1+1)%1*w,y=noise(i+79)*h+pitch*z*20;
      if (lens) [x,y]=bend(x,y);
      ctx.fillStyle=i%4?'#9cb6f9':'#fff';
      ctx.globalAlpha=.08+.45*z+.07*Math.cos(t+i);
      ctx.fillRect(x,y,.4+z,.4+z);
    }
    ctx.globalAlpha=1;
    if (flight) {
      flight.tick(ctx,w,h,dt,light,star,spiral);
      if (flight?.playing && moving) request();
      return;
    }
    if(graph.dual){
      graph.dual(ctx,w,h,moving?t:0,hot,hits,light);
      if(moving)request();
      return;
    }
    if(graph.trail?.size>1){
      ctx.save();ctx.strokeStyle='#c8ff6490';ctx.lineWidth=2;
      ctx.setLineDash([2,6]);ctx.lineDashOffset=-t*9;ctx.beginPath();
      for(const id of graph.trail){
        const p=positions.get(sky.find(g=>g.children.some(n=>n.id===id)));
        if(p)ctx.lineTo(p.x,p.y);
      }
      ctx.stroke();ctx.restore();
    }
    for (const [a,b,,,strength,key,tier] of bridges) {
      const dim=!graph.all && (tier===2 || tier===1 && hot!==a && hot!==b);
      if(dim && !graph.lanes?.has(key))continue;
      const fresh=graph.newArcs?.has(key) && age<1;
      ctx.lineWidth=dim?.7:.35+strength*1.65+(fresh?2*(1-age):0);
      ctx.setLineDash(dim?[1,4]:strength<.64?[3,6]:[]);
      const p=positions.get(a),q=positions.get(b);
      const active=hot===a||hot===b;
      ctx.strokeStyle=dim?'#a4d7f480':fresh?'#eaffbd':a.color+(active?'c0':hot?'09':strength>.8?'70':strength>=.64?'42':'27');
      let mx=(p.x+q.x)*.5+(p.y-q.y)*.14,my=(p.y+q.y)*.5+(q.x-p.x)*.14;
      if (lens) [mx,my]=bend(mx,my);
      if(active || !hot && strength>.5) {
        // Depth-separated strands follow the same real arc.
        ctx.save();
        for(let i=-1;i<=1;i+=2){
          const d=i*(6+7*noise(q.key))*(1+.35*Math.sin(t+p.key));
          ctx.strokeStyle=a.color+(active?'55':'1d');ctx.lineWidth=.8;
          ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.quadraticCurveTo(mx+d,my-d,q.x,q.y);ctx.stroke();
        }
        ctx.restore();
        ctx.save();ctx.lineWidth=active?9:5;ctx.globalAlpha=.10;
        ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.quadraticCurveTo(mx,my,q.x,q.y);ctx.stroke();ctx.restore();
      }
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.quadraticCurveTo(mx,my,q.x,q.y);ctx.stroke();
      ctx.setLineDash([]);
      const f=(noise(p.key+q.key)+t*(.06+.08*strength))%1,u=1-f;
      if (active) {
        const x=(p.x+q.x+2*mx)/4,y=(p.y+q.y+2*my)/4;
        light(x,y,17,b.color,.52);
        ctx.beginPath();ctx.ellipse(x,y,7,3,t*1.3+q.key,0,tau);
        ctx.fillStyle='#040811';ctx.fill();ctx.stroke();
        const portal=hot===a?b:a;
        if(layers.has(portal.id)){
          ctx.save();ctx.beginPath();ctx.arc(x,y,12,0,tau);ctx.clip();
          ctx.fillStyle='#030712';ctx.fill();
          ctx.drawImage(layers.get(portal.id),x-17,y-16,34,32);ctx.restore();
          ctx.strokeStyle=portal.color;ctx.stroke();
        }
      }
      if (active || !hot) light(u*u*p.x+2*u*f*mx+f*f*q.x,u*u*p.y+2*u*f*my+f*f*q.y,active?10:3+4*strength,a.color);
    }
    for (const {g,x,y,key,r} of positions.values()) {
      if (layers.size>36) layers.delete(layers.keys().next().value);
      if (!layers.has(g.id)) layers.set(g.id,spiral(g.color,key));
      if ((graph.newHomes?.has(g.id) || graph.layer==='Evolution' && g.stars.some(s=>s.born)) && age<1) {
        ctx.strokeStyle=g.color;
        ctx.globalAlpha=1-age;
        ctx.beginPath();ctx.arc(x,y,r*(.5+age),0,tau);ctx.stroke();ctx.globalAlpha=1;
      }
      ctx.save();ctx.translate(x,y);ctx.rotate(noise(key+4)*1.9-1+turn*.2);
      ctx.scale(1,.46+.17*Math.sin(key+pitch));
      ctx.rotate(t*.065+turn);
      ctx.drawImage(layers.get(g.id),-r,-r,2*r,2*r);
      light(0,0,r*.52,g.color,.65);
      for (const {n,key:k,power,born,release,angle,pull,spreading:starSpread} of g.stars) {
        const a=angle+noise(k+315)*.6+t*.12,d=r*(.19+.62*noise(k));
        let sx=Math.cos(a)*d,sy=Math.sin(a)*d;
        if(pull){
          const force=.23+.12*Math.sin(t*.61);
          const [x,y]=pull,c=Math.cos(t*.12),s=Math.sin(t*.12);
          sx+=(r*.52*(x*c-y*s)-sx)*force;
          sy+=(r*.52*(x*s+y*c)-sy)*force;
        }
        ctx.save();ctx.translate(sx,sy);ctx.rotate(-t*.065-turn);ctx.scale(1,1.7);
        const old=origin?.get(n.id);
        if (old) {
          const m=ctx.getTransform(),f=age*age*(3-2*age);
          ctx.setTransform(m.a,m.b,m.c,m.d,m.e*f+old[0]*(1-f),m.f*f+old[1]*(1-f));
        }
        if (moving) {
          const m=ctx.getTransform(),p=previous.get(n.id)||[];p[0]=m.e;p[1]=m.f;previous.set(n.id,p);
        }
        star(0,0,1.1+power+(born?1.3:0),g.color,power,born);
        if (release || born || starSpread || !graph.month && n.arrived || graph.trail?.has(n.id)) {
          const wave=(t*.44+noise(k))%1;
          ctx.strokeStyle=graph.trail?.has(n.id)?'#caff67':release?'#d9ff9e':g.color;ctx.globalAlpha=1-wave;
          ctx.beginPath();ctx.arc(0,0,3+wave*r*.43,0,tau);ctx.stroke();
        }
        ctx.restore();
      }
      ctx.restore();
      graph.accent?.(ctx,g,x,y,r,t);
      if (g===hot) {
        ctx.save();ctx.translate(x,y);ctx.rotate(-.35);
        light(0,0,r*.8,g.color);
        ctx.fillStyle='#02030a';ctx.strokeStyle='#fff';ctx.lineWidth=1;
        ctx.beginPath();ctx.arc(0,0,r*.21,0,tau);ctx.fill();ctx.stroke();
        for(let j=0;j<6;j++) {
          ctx.strokeStyle=j===0?'#fff':g.color;ctx.globalAlpha=1-j*.15;
          ctx.beginPath();ctx.ellipse(0,0,r*(.52+j*.05),r*(.09+j*.011),0,t+j,t+j+4.8);ctx.stroke();
        }
        ctx.restore();
      }
      hits.push({g,x,y,r});
    }
    // Paint labels last. Stable priority and a separate hit area keep all stars selectable.
    ctx.font='550 12px system-ui';
    ctx.textBaseline='middle';ctx.textAlign='center';
    const labels=[];
    for (const p of hits.slice().sort((a,b)=>(b.g===hot)-(a.g===hot)||b.g.children.length-a.g.children.length)) {
      const {g,x,y,r}=p;
      const width=Math.min(w-4,ctx.measureText(g.name).width+16);
      const top=clamp(y+Math.min(ch*.31,r*.61)-3,32,h-78);
      const left=clamp(x-width/2,2,w-width-2);
      if (labels.some(q=>Math.abs(q.top-top)<24 && q.left<left+width+4 && left<q.left+q.width+4)) continue;
      Object.assign(p,{left,width,top});
      labels.push(p);
      ctx.fillStyle='#060b15e6';ctx.beginPath();ctx.roundRect(left,top,width,21,6);ctx.fill();
      ctx.fillStyle=hot===g?'#fff':g.color;ctx.fillText(g.name,left+width/2,top+10.5,width-9);
      if(mobile && labels.length===6)break;
    }
    graph.optic?.(ctx,positions,hot,t,light,layers,w,h);
    if (moving) request();
  }
  function resize() {
    w=canvas.clientWidth;h=canvas.clientHeight;
    const dpr=Math.min(1.6,devicePixelRatio||1);
    canvas.width=w*dpr;canvas.height=h*dpr;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    request();
  }
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener('resize',resize);
  if ('IntersectionObserver' in window) new IntersectionObserver(entries=>{
    visible=entries.at(-1).isIntersecting;
    if (visible) request();
  }).observe(canvas);
  document.addEventListener('visibilitychange',request);
  const pick=e=>(hits.find(({left,width,top})=>e.offsetX>=left && e.offsetX<=left+width && e.offsetY>=top && e.offsetY<top+21)
    || hits.find(({x,y,r})=>Math.hypot(x-e.offsetX,y-e.offsetY)<r*.69))?.g;
  canvas.onpointerdown=e=>{
    if (flight || e.button || drag) return;
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,turn,pitch,id:e.pointerId};
  };
  canvas.onpointermove=e=>{
    if (flight) return;
    if (drag) {
      const x=e.clientX-drag.x,y=e.clientY-drag.y;
      drag.moved ||= Math.hypot(x,y)>5;
      turn=drag.turn+x*.012; pitch=clamp(drag.pitch+y*.012,-1,1);
      hot=null;
    } else {
      hot=graph.inside?.(e.offsetX,e.offsetY)?null:pick(e);
      hint.textContent=hot?hot.name+' · '+(graph.dual?hot.children.length+(graph.hint?' links':' stars'):hot.portals.length+' wormholes'):graph.dual?graph.hint||'Ideas → Stack → Year':'Drag to orbit · Select a galaxy';
    }
    canvas.style.cursor=hot?'pointer':'grab';request();
  };
  canvas.onpointerup=e=>{
    if (drag?.id!==e.pointerId) return;
    const g=!drag.moved && pick(e);
    if(!drag.moved&&graph.inside?.(e.offsetX,e.offsetY)){drag=null;graph.gate();return;}
    drag=null;
    if (g) select(g);
  };
  canvas.onpointercancel=()=>drag=null;
  canvas.onpointerleave=()=>{hot=null;hint.textContent=graph.dual?graph.hint||'Ideas → Stack → Year':'Drag to orbit · Select a galaxy';request();};
  canvas.onwheel=e=>{
    if (!flight && !e.ctrlKey && e.deltaY<0 && document.activeElement===canvas && hot) {
      e.preventDefault();select(hot);
    }
  };
  canvas.onkeydown=e=>{
    if (flight) return;
    if (['Enter','+','='].includes(e.key)) select(hot||graph.sky[0]);
    else if (e.key.startsWith('Arrow')) {
      const dir=/Right|Down/.test(e.key)?1:-1;
      hot=graph.sky[(graph.sky.indexOf(hot)+dir+graph.sky.length)%graph.sky.length];
      hint.textContent=hot?.name||'';
      request();
    } else return;
    e.preventDefault();
  };
  return {
    show(next,trip) {
      if (graph!==next) {
        started=t;
        origin=moving && graph && (graph.layer!==next.layer||graph.month!==next.month)?previous:null;
        previous=new Map();
      }
      graph=next;flight=trip;canvas.hidden=false;hot=drag=null;
      hint.textContent=trip?'Flight in progress':graph.dual?graph.hint||'Ideas → Stack → Year':'Drag to orbit · Select a galaxy';
      resize();
    },
    hide(){canvas.hidden=true;flight=null;},
    focus(g){hot=g;request();},
    current(){return hot||graph.sky[0];},
    setMotion(on){moving=on;last=0;request();},
  };
}
