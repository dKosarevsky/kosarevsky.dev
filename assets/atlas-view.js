const tau = Math.PI * 2;
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const noise = i => (Math.sin(i*124.37+4)*43758.5453 % 1 + 1) % 1;

// Paint the lens once. Only the projected points and light travelling along edges change.
function lens(color='#c8ff64') {
  const layer = document.createElement('canvas');
  layer.width = layer.height = 600;
  const c = layer.getContext('2d');
  c.translate(300,300);
  c.rotate(-.27);
  const halo = c.createRadialGradient(0,0,50,0,0,290);
  for (const [offset,color] of [[0,'#efffc5cc'],[.14,'#caff8970'],[.38,'#8bc76826'],[1,'#8fc56600']]) halo.addColorStop(offset,color);
  c.fillStyle = halo;
  c.fillRect(-300,-300,600,600);
  function disk(front) {
    for (let i=0;i<170;i++) {
      const radius = 91+noise(i)*187;
      c.beginPath();
      c.ellipse(0,0,radius,radius*.19,0,front ? 0 : Math.PI,front ? Math.PI : tau);
      c.strokeStyle = i%4 ? '#cfff92' : '#fffbe3';
      c.globalAlpha = .04+.52*(1-(radius-91)/187)**3;
      c.lineWidth = noise(2*i)*2.4;
      c.stroke();
    }
    c.globalAlpha = 1;
  }
  disk(false);
  c.shadowBlur = 18;
  c.shadowColor = '#c8ff64';
  for (let i=0;i<18;i++) {
    c.beginPath();
    c.arc(0,0,74+i*.86,0,tau);
    c.strokeStyle = 'rgba(218,255,155,'+(.55/(i+1))+')';
    c.stroke();
  }
  c.beginPath();
  c.arc(0,0,72,0,tau);
  c.fillStyle = '#030605';
  c.fill();
  c.strokeStyle = '#ffffe5';
  c.lineWidth = 3;
  c.stroke();
  c.shadowBlur = 0;
  disk(true);
  c.resetTransform();
  c.globalCompositeOperation='source-atop';
  c.globalAlpha=.23;
  c.fillStyle=color;
  c.fillRect(0,0,600,600);
  return layer;
}

export function drawAtlas(canvas,topics,choose,back,relations,explain,semanticZoom) {
  const ctx = canvas.getContext('2d',{alpha:false});
  if (!ctx) return null;
  let core = lens(), tint;
  let w,h,ratio, frame=0, visible=false, moving=false, last=0, time=0, start=0;
  let angle=0, tilt=0, scale=1, goal=1, velocity=0, drag, hover, picked, branch;
  let depart,items=topics, positions=[], hits=[], peers=[];
  let panX=0, panY=0;
  const hint=canvas.parentElement.querySelector('.atlas-hint');
  const arcs=relations;
  let path=null;
  function between(a,b) {
    return arcs.find(([x,y])=>x===a?.id && y===b?.id || x===b?.id && y===a?.id);
  }
  function connection(a,b,arc,lit,i) {
    const [from,,kind,weight]=arc;
    const weak=['similar','stack','concept','tech','domain','course'].includes(kind);
    ctx.setLineDash(['tech','concept'].includes(kind) ? [2,5] : weak ? [7,5] : []);
    ctx.lineWidth=(lit?1.3:.5)+weight/100;
    const [u,v]=a.node.id===from ? [a,b] : [b,a];
    edge(u,v,path?.length ? '#c8ff64' : u.node.color,weak?.12:.21,lit,i);
    ctx.setLineDash([]);
    if (lit && !weak && kind!=='complements') {
      for (const [src,dst,bend] of arc.both?[[u,v,.4],[v,u,-.4]]:[[u,v,.4]]) {
        const angle=Math.atan2(dst.y-src.y,dst.x-src.x)+bend;
        ctx.save();
        ctx.translate(dst.x,dst.y);
        ctx.rotate(angle);
        ctx.fillStyle=path?'#c8ff64':u.node.color;
        ctx.beginPath(); ctx.moveTo(-13,0); ctx.lineTo(-20,-3); ctx.lineTo(-20,3); ctx.fill();
        ctx.restore();
      }
    }
    ctx.lineWidth=1;
  }
  const stars = Array.from({length:540},(_,i)=>[noise(i),noise(i+300),noise(i+1700)]);
  const sprites = new Map();
  function glow(color) {
    if (sprites.has(color)) return sprites.get(color);
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 96;
    const c = sprite.getContext('2d');
    const g = c.createRadialGradient(48,48,0,48,48,48);
    for (const [r,a] of [[0,'ff'],[.12,'ad'],[.36,'36'],[1,'00']]) g.addColorStop(r,color+a);
    c.fillStyle = g;
    c.fillRect(0,0,96,96);
    sprites.set(color,sprite);
    return sprite;
  }
  function dot(x,y,r,color,lit) {
    const d = r*(lit ? 6 : 4);
    ctx.drawImage(glow(color),x-d,y-d,d*2,d*2);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x,y,r,0,tau);
    ctx.fill();
    if (lit) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x-r*.18,y-r*.2,r*.48,0,tau);
      ctx.fill();
    }
  }
  function ring(x,y,r,color) {
    ctx.beginPath(); ctx.arc(x,y,r,0,tau);
    ctx.strokeStyle=color; ctx.stroke();
  }
  function edge(a,b,color,bend,lit,index) {
    const x=(a.x+b.x)*.5+(a.y-b.y)*bend, y=(a.y+b.y)*.5+(b.x-a.x)*bend;
    ctx.strokeStyle=color+(lit?'bc':'52');
    ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.quadraticCurveTo(x,y,b.x,b.y); ctx.stroke();
    if (lit || index%6===0) {
      const t=(time*.16+noise(index))%1, u=1-t;
      dot(u*u*a.x+2*u*t*x+t*t*b.x,u*u*a.y+2*u*t*y+t*t*b.y,lit?1.7:1,color,true);
    }
  }
  function layout() {
    const wide = w>520;
    const overview = !picked && (items === topics || (!branch && items.length && items.every(n=>n.hub)));
    const center = {x:w*.5+panX,y:h*.49+panY};
    const rx = Math.max(65,w*(wide?.348:.335)), ry=Math.min(h*(wide?.324:.318),Math.max(40,h*.49-78));
    const spread = Math.min(rx*.29,ry*.43);
    const points = [];
    const focus = picked || branch;
    const origin = {...center,node:focus,origin:true};
    let nodes = picked ? peers : items;
    if (branch && !picked && !path) {
      // Nearby projects share angular sectors, with room for distinct labels.
      nodes=[...nodes].sort((a,b)=>Math.atan2(a.pos?.[1]||0,a.pos?.[0]||0)-Math.atan2(b.pos?.[1]||0,b.pos?.[0]||0));
    }
    nodes.forEach((n,i)=>{
      const compact = overview && n.kind;
      const slot = n.kind ? (i+.5)/nodes.length : (n.group+.5)/8;
      const a = angle+(path ? -Math.PI*.75+i*tau/nodes.length : overview ? slot*tau-Math.PI/2 : branch && !picked ? i*tau/nodes.length : i*2.39996);
      const r = overview || path ? 1 : .37+.77*Math.sqrt((i+.5)/nodes.length);
      const depth = Math.sin(a)*.26 + (noise(i+30)-.5)*.26;
      const s = scale * r * (1+depth*tilt*.45);
      const p = {node:n,x:center.x+Math.cos(a)*rx*s,y:center.y+Math.sin(a)*ry*s*(1-.27*Math.abs(tilt))+depth*tilt*ry*.5,
        parent:origin,depth,major:overview,peer:!!path || peers.includes(n)};
      if(!picked && !path) branch?.arrange?.(p,i,center,rx,ry,time,angle,scale);
      points.push(p);
      if (compact && nodes.length>8) {
        // Two banks leave the central lens clear on a narrow canvas.
        const rows = Math.ceil(nodes.length/2);
        const y = (Math.floor(i/2)+.5)/rows-.5;
        p.dense = !wide || h/rows<57;
        p.x=center.x+(i%2?1:-1)*(p.dense?.275:.24-.3*y*y)*w*scale;
        p.y=center.y+(p.dense ? y*(h-102)-11 : y*h*.78)*scale;
      }
      if (overview && !compact) n.children.forEach((child,j)=>{
        const t=j*2.39996+n.group+angle*.8;
        const radius=(.35+.83*Math.sqrt((j+.2)/n.children.length))*spread*scale;
        points.push({node:child,parent:p,x:p.x+Math.cos(t)*radius*1.16,y:p.y+Math.sin(t)*radius*.86,
          depth:depth+Math.sin(t)*.2});
      });
    });
    positions=[origin,...points];
  }
  function draw(now) {
    frame=0;
    if (canvas.hidden || !visible || document.hidden || !w) return;
    if (moving && !drag && now>start+540 && now-last<30 && Math.abs(goal-scale)<.005) {
      request();
      return;
    }
    const dt=clamp((now-last)/1000,0,.05);
    last=now;
    if (moving) {
      time+=dt;
      if (!drag && Math.abs(velocity)>.001) {angle+=velocity*dt; velocity*=Math.exp(-5*dt);}
      scale+=(goal-scale)*(1-Math.exp(-12*dt));
    } else scale=goal;
    const progress=moving ? 1-(1-clamp((now-start)/520,0,1))**3 : 1;
    ctx.fillStyle='#070b0c'; ctx.fillRect(0,0,w,h);
    if (tint) {
      const d=Math.max(w,h);
      ctx.globalAlpha=.13;
      ctx.drawImage(glow(tint),w*.5-d,h*.5-d,2*d,2*d);
      ctx.globalAlpha=1;
    }
    const overview=!picked && (items===topics || (!branch && items.length && items.every(n=>n.hub)));
    const cx=w*.5+panX,cy=h*.49+panY;
    for (const [u,v,z] of stars) {
      const x=((u+1+angle*.015*z)%1+1)%1*w, y=v*h+tilt*10*z;
      ctx.globalAlpha=.13+z*.39+.09*Math.sin(time+u*40);
      ctx.fillStyle=z>.72?'#b8dfec':'#d5ebc5';
      ctx.fillRect(x,y,z*1.5+.3,z*1.5+.3);
    }
    ctx.globalAlpha=1;
    ctx.lineWidth=1;
    for (let i=0;i<4;i++) {
      ctx.strokeStyle=i===1?'#a4cbbb22':'#a4cbbb13';
      ctx.beginPath();
      ctx.ellipse(cx,cy,w*(.19+i*.075)*scale,h*(.16+i*.074)*scale,-.12+tilt*.23,0,tau);
      ctx.stroke();
    }
    if(!picked && !path) branch?.paint?.(ctx,cx,cy,scale,time,w,h);
    layout();
    const [origin,...points]=positions;
    const hot=points.find(p=>p.node===hover);
    hits=[];
    for (const [i,p] of points.entries()) {
      const drift = p.dense ? 0 : p.major ? 2 : 3;
      const grow=overview && !p.node.fresh ? 1 : progress;
      p.x=(depart?.x??cx)*(1-grow)+p.x*grow+drift*Math.sin(time*.32+i);
      p.y=(depart?.y??cy)*(1-grow)+p.y*grow+drift*Math.cos(time*.39+i);
      const lit=p.major || p===hot || p.parent===hot || p.peer || p.node.fresh;
      const faded=hot && !lit && p.parent!==hot.parent;
      ctx.globalAlpha=faded?.28:1;
      if (picked) connection(origin,p,between(picked,p.node), !hot || hot===p, i);
      else if (!path) edge(p.parent,p,p.node.color,p.major?.22:.09,lit,i);
      ctx.globalAlpha=1;
    }
    if (path) {
      for (let i=1;i<points.length;i++) connection(points[i-1],points[i],between(points[i-1].node,points[i].node),true,i);
    } else if (!picked) {
      const byId=new Map(points.map(p=>[p.node.id,p]));
      for (const arc of arcs) {
        const [from,to] = arc;
        const a=byId.get(from), b=byId.get(to);
        if (!a || !b) continue;
        const active=hot && [a,b,a.parent,b.parent].includes(hot);
        ctx.globalAlpha=active ? .95 : hot ? .1 : .38;
        connection(a,b,arc,active,1);
      }
      ctx.globalAlpha=1;
    }
    const size=Math.min(w,h)* (overview?.37:.22)*Math.sqrt(scale);
    ctx.drawImage(core,cx-size/2,cy-size/2,size,size);
    for (let i=0;i<3;i++) {
      const t=time*(.58+i*.16)+i*2.1;
      ctx.beginPath();
      ctx.ellipse(cx,cy,size*(.38+i*.045),size*(.082+i*.009),-.27,t,t+.74);
      ctx.strokeStyle=['#eeffacb0','#d4ff9566','#d4ff9533'][i];
      ctx.stroke();
    }
    const labels=[];
    function label(p,text,primary=false) {
      const {x,y,node}=p;
      if (x<0 || x>w || y<0 || y>h) return;
      const mobile=w<540;
      ctx.font=(primary?'600 ':'')+(mobile?11:13)+'px Helvetica Neue, Arial, sans-serif';
      const width=Math.min(p.dense ? w*.44 : w-8,ctx.measureText(text).width+16);
      const left=clamp(x-width/2,4,w-width-4),top=clamp(y+(p.dense?-11:primary?13:9),4,h-26);
      if (!primary && labels.some(([l,t,r,b])=>left<r && left+width>l && top<b && top+23>t)) return;
      labels.push([left-2,top-1,left+width+2,top+24]);
      ctx.fillStyle='#070b0ced';
      ctx.beginPath();ctx.roundRect(left,top,width,23,5);ctx.fill();
      ctx.fillStyle=primary ? node.color : '#e3ebe7';
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,left+width/2,top+12,width-16);
      hits.push({left,top,width,node});
    }
    for (const p of points) {
      const {x,y,node,depth}=p;
      const lit=p===hot || p.major || p.peer || node.fresh;
      const radius=(p.major?6.6:overview?(node.preview?3.6:2.35):4.5)*(1+depth*.45)*Math.sqrt(scale);
      ctx.globalAlpha=hot && p!==hot && !p.major && p.parent!==hot && !p.peer ? .4 : 1;
      if (node.fresh) {
        ctx.globalAlpha=.9;
        ring(x,y,9+progress*18,node.color+'55');
        ctx.drawImage(glow(node.color),x-42,y-42,84,84);
      }
      if (p.major && node.hub && node.kind && !p.dense) {
        const count = node.children.length;
        for (let j=0;j<count;j++) {
          const t=j*tau/count+time*.12+angle;
          dot(x+21*Math.cos(t),y+13*Math.sin(t),1.7,node.children[j].color,false);
        }
      }
      dot(x,y,node.fresh?radius+2:radius,node.color,lit);
      if (lit) {
        ring(x,y,radius+5,node.color+'a0');
        ring(x,y,radius+8+(time*7%12),node.color+'38');
      }
      ctx.globalAlpha=1;
    }
    if (origin.node) label(origin,origin.node.name,true);
    for (const p of points) if (p.major && p!==hot) label(p,p.node.name,true);
    if (!overview) for (const p of points) if (p!==hot && p.x>5 && p.x<w-5 && p.y>10 && p.y<h-50) label(p,path?(points.indexOf(p)+1)+' · '+p.node.name:p.node.name);
    if (overview && !hot) for (const p of points) if (p.node.fresh) label(p,p.node.name);
    if (hot) label(hot,path ? (points.indexOf(hot)+1)+' · '+hot.node.name : hot.node.name,true);
    if (branch?.arrange) hint.textContent='Drag to orbit · Select a satellite';
    if (picked) {
      const arc=hot && between(picked,hot.node);
      hint.textContent=arc ? explain(arc,picked.id) : peers.length ? 'Explore a connection' : 'Select the center to return';
    }
    if (moving) request();
  }
  function request() {
    if (!canvas.hidden && !frame && visible && !document.hidden) frame=requestAnimationFrame(draw);
  }
  function resize() {
    w=canvas.clientWidth; h=canvas.clientHeight;
    ratio=Math.min(devicePixelRatio || 1,1.75);
    canvas.width=Math.round(w*ratio); canvas.height=Math.round(h*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    // Resizing clears the bitmap. Paint immediately, including when motion is paused.
    if (frame) cancelAnimationFrame(frame);
    const rect=canvas.getBoundingClientRect();
    visible=rect.bottom>0 && rect.top<innerHeight;
    last=0;
    draw(performance.now());
  }
  resize();
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener('resize',resize);
  if ('IntersectionObserver' in window) new IntersectionObserver(entries=>{
    visible=entries.at(-1).isIntersecting;
    if (visible) request();
  }).observe(canvas);
  else visible=true;
  document.addEventListener('visibilitychange',request);
  function pick(x,y) {
    for (let i=hits.length-1;i>=0;i--) {
      const a=hits[i];
      if (x>=a.left && x<=a.left+a.width && y>=a.top && y<=a.top+23) return a.node;
    }
    let best=15, target=null;
    for (const p of positions) {
      const dist=Math.hypot(x-p.x,y-p.y);
      if (dist<best) { target=p.node; best=dist; }
    }
    return target;
  }
  function pan(x,y) {
    const bound=Math.max(0,goal-1)*.5;
    panX=clamp(x,-w*bound,w*bound);
    panY=clamp(y,-h*bound,h*bound);
  }
  function zoom(factor) {
    if (factor!==1 && Math.abs(goal-1)<.01 && semanticZoom(factor>1,hover)) return;
    goal=clamp(goal*factor,.75,2.6);
    pan(panX,panY);
    hint.textContent=path ? 'Route · '+(path.length-1)+(path.length===2?' link':' links') : goal>1 ? 'Drag to pan · Select to explore' :
      items===topics && items[0]?.kind ? 'Select a group to see its projects' : 'Drag to orbit · Select to explore';
    request();
  }
  canvas.onpointerdown=e=>{
    if (drag || e.button!==0) return;
    canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,angle,tilt,panX,panY,prev:e.clientX,moved:false};
    velocity=0;
  };
  canvas.onpointermove=e=>{
    if (drag) {
      if (drag.id!==e.pointerId) return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      drag.moved ||= Math.hypot(dx,dy)>5;
      if (drag.moved) {
        if (goal>1) {
          pan(drag.panX+dx,drag.panY+dy);
          hover=null;request();return;
        }
        angle=drag.angle+dx*.008;
        tilt=clamp(drag.tilt+dy*.006,-1,1);
        velocity=clamp((e.clientX-drag.prev)*.18,-2,2);
        drag.prev=e.clientX; hover=null;
      }
    } else {
      hover=pick(e.offsetX,e.offsetY);
      canvas.style.cursor=hover?'pointer':'grab';
    }
    request();
  };
  canvas.onpointerup=e=>{
    if (drag?.id!==e.pointerId) return;
    const click=!drag.moved;
    drag=null;
    if (click) {
      const n=pick(e.offsetX,e.offsetY);
      if (n && n!==picked && n!==branch) choose(n);
      else if (Math.hypot(e.offsetX-w*.5-panX,e.offsetY-h*.49-panY)<32) back();
    }
    request();
  };
  canvas.onpointercancel=()=>{drag=null;velocity=0;};
  canvas.onpointerleave=()=>{hover=null;request();};
  let wheelLock=0;
  canvas.onwheel=e=>{
    if (document.activeElement!==canvas || e.ctrlKey) return;
    e.preventDefault();
    if (performance.now()<wheelLock) return;
    wheelLock=performance.now()+360;
    zoom(Math.exp(-e.deltaY*.002));
  };
  canvas.onkeydown=e=>{
    if (['+','=','-'].includes(e.key)) zoom(e.key==='-'?.8:1.25);
    else if (goal>1 && e.key.startsWith('Arrow')) {
      pan(panX+({ArrowLeft:40,ArrowRight:-40}[e.key]||0),panY+({ArrowUp:40,ArrowDown:-40}[e.key]||0));
    }
    else if (e.key==='ArrowLeft' || e.key==='ArrowRight') angle+=e.key==='ArrowLeft'?-.16:.16;
    else if (e.key==='ArrowUp' || e.key==='ArrowDown') tilt=clamp(tilt+(e.key==='ArrowUp'?-.2:.2),-1,1);
    else return;
    e.preventDefault();request();
  };
  return {
    suspend() {
      if (frame) cancelAnimationFrame(frame);
      frame=0;
      path=picked=hover=drag=null;
      items=peers=hits=positions=[];
    },
    zoom,
    tint(color) { tint=color; core=lens(color); request(); },
    show(next,focus,connections,topic,trail=null) {
      if(moving && (topic||focus) && !trail){
        canvas.animate?.([{transform:'scale(.7)',opacity:.18},{transform:'none',opacity:1}],{duration:380,easing:'ease-out'});
      }
      depart=positions.find(p=>p.node && p.node===hover);
      path=trail;
      items=next; picked=focus; branch=topic; peers=connections;
      hover=null; velocity=angle=tilt=0; scale=goal=1; start=performance.now(); zoom(1);
    },
    reset() { scale=goal=1; },
    highlight(n) { hover=n;request(); },
    setMotion(on) { moving=on;velocity=0;request(); },
  };
}
