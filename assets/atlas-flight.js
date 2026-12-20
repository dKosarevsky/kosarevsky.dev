// A perspective camera follows a smooth rail through the actual path, one plane per hop.
const mix=(a,b,t)=>a+(b-a)*t;
const noise=i=>(Math.sin(i*127.13)*33313.71%1+1)%1;
export function camera(points,step) {
  const i=Math.floor(step),a=points[i],b=points[i+1]||a,t=step-i;
  const u=t*t*(3-2*t);
  return [mix(a[0],b[0],u),mix(a[1],b[1],u),step-.32];
}

export function flight(path,explain,edgeFor,ui,onExit,enabled) {
  const {caption,detail,next,prev,pause}=ui;
  const end=path.length-1;
  const points=path.map((n,i)=>[.19*Math.sin(i*2.7),.14*Math.cos(i*1.6)]);
  let elapsed=0,at=-1,playing=enabled,allow=enabled;
  let cloud,windowImage,windowId;
  const homes=path.map(n=>ui.graph?.sky.find(h=>h.children.includes(ui.reel?n.children[0]:n)));
  function aperture(c,X,Y,f,step,phase,light,star,spiral) {
    const dest=Math.min(end,Math.floor(step)+1);
    const g=homes[dest]||homes[dest+1];
    if (!g || step>=end) return;
    const key=[...g.id].reduce((a,ch)=>(Math.imul(31,a)+ch.codePointAt(0))>>>0,7);
    if(windowId!==key) { windowId=key;windowImage=spiral(g.color,key); }
    const size=f*(.085+.20*phase+.82*phase**6);
    const alpha=1-Math.max(0,phase-.80)*5;
    c.save();
    c.translate(X,Y);
    // One colour per alternate walk in the route picker.
    for(const [i,[hue]] of (ui.forks||[]).entries()){
      c.save();
      c.rotate(i*2.094-.48);
      c.strokeStyle=hue;
      for(let j=0;j<3;j++){
        c.globalAlpha=alpha*(j?.11:.78);
        c.lineWidth=1+j*5;
        c.beginPath();c.moveTo(0,-size);
        c.bezierCurveTo(f*.34,-size-f*.08,f*.24,f*.09,f*.52,f*.11);
        c.stroke();
      }
      light(f*.52,f*.11,16,hue,.8);
      star(f*.52,f*.11,2,hue,.8,false);
      c.restore();
    }
    c.globalCompositeOperation='source-over';
    c.fillStyle='#03050e';c.beginPath();c.arc(0,0,size,0,Math.PI*2);c.fill();
    c.save();c.clip();c.rotate(-.4+phase*.5);
    c.globalCompositeOperation='lighter';
    c.drawImage(windowImage,-size*1.35,-size*.74,size*2.7,size*1.48);
    for(const s of g.stars) {
      const d=size*(.2+.59*noise(s.key)),a=s.angle+.35*phase;
      star(Math.cos(a)*d,Math.sin(a)*d*.6,1.25+s.power,g.color,s.power,s.born);
    }
    c.restore();
    c.globalCompositeOperation='lighter';
    c.beginPath();c.arc(0,0,size,0,Math.PI*2);
    for(let j=0;j<10;j++){
      c.globalAlpha=alpha/(1+j*.8);c.strokeStyle=j?g.color:'#ffffff';
      c.lineWidth=1+j*1.1;c.stroke();
    }
    for(let j=0;j<85;j++) {
      const u=(noise(j+3)+1-phase)%1;
      const r=size+u*f*.49;
      const a=j*2.4+phase*2+1.6/(u+.42);
      const x=Math.cos(a)*r,y=Math.sin(a)*r;
      c.globalAlpha=alpha*(1-u)*.8;
      c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x*.97+y*.07,y*.97-x*.07,x*.91+y*.1,y*.91-x*.1);
      c.lineWidth=.8;c.strokeStyle=j%4?g.color:'#fff';c.stroke();
    }
    c.restore();
  }
  function update(i) {
    if (i===at) return;
    at=i;
    prev.disabled=i===0;
    next.textContent=i===end?'Finish':'Next →';
    caption.textContent=(i+1)+' / '+path.length+'   '+path[i].name;
    const n=ui.reel?path[i].children[0]:path[i];
    if(n.role)ui.graph?.trail?.add(n.id);
    const directing=ui.storyline?.startsWith('Director');
    detail.textContent=ui.reel?path[i].date+' · '+n.name+' · '+(n.copy||'First indexed repository').slice(0,90):i?(directing?(i===end?'Arrival':i*2<end?'Origin':'Crossing')+' · ':'')+path[i-1].name+' · '+explain(edgeFor(path[i-1],path[i]),path[i-1].id)+(directing&&n.copy?' · '+n.copy.slice(0,94):''):ui.storyline||'Departure · '+path[0].name+' → '+path[end].name;
    cloud=null;
  }
  function state() {
    pause.hidden=!allow;
    pause.textContent=playing?'Pause':elapsed>=end?'Replay':'Resume';
  }
  function jump(i) {
    playing=false;
    elapsed=i;
    update(i);
    state();
    ui.refresh();
  }
  next.onclick=()=>at===end?onExit():jump(at+1);
  prev.onclick=()=>jump(Math.max(0,at-1));
  pause.onclick=()=>{
    if (elapsed>=end) jump(0);
    playing=!playing;
    state();
    ui.refresh();
  };
  update(0);state();
  return {
    setMotion(on) { allow=on; if (!on) jump(at); state(); },
    get playing(){return playing;},
    tick(c,w,h,dt,light,star,spiral) {
      if (playing) {
        elapsed=Math.min(end,elapsed+dt/3.25);
        if (elapsed===end) {playing=false;state();}
      }
      const phase=Math.max(0,(elapsed%1-.43)/.57);
      const step=Math.floor(elapsed)+phase*phase*(3-2*phase);
      update(Math.round(step));
      const [x,y,z]=camera(points,step);
      const f=Math.min(w,h)*.76;
      const X=w*.5,Y=h*.46;
      const speed=playing?Math.sin(phase*Math.PI):0;
      const color=path[at].color;
      // Bend the background toward the next stop during the warp.
      if (speed>0) {
        const dest=path[Math.min(end,Math.floor(step)+1)];
        c.save();
        c.translate(X,Y);
        c.globalCompositeOperation='lighter';
        c.rotate(step*.9);
        for (let i=0;i<3;i++) {
          c.rotate(Math.PI*2/3);
          const glow=c.createLinearGradient(0,-f*.4,0,f*.4);
          glow.addColorStop(0,color+'00');glow.addColorStop(.5,dest.color+'bd');glow.addColorStop(1,color+'00');
          c.strokeStyle=glow;
          for(let j=0;j<9;j++){
            c.globalAlpha=speed*(1-j/10)*.6;
            c.lineWidth=1+j*.6;
            c.beginPath();
            c.moveTo(-f*.35,-f*.54);c.bezierCurveTo(f*.15,-f*.45,f*(.5+j*.04),-f*.22,f*.09,f*.51);
            c.stroke();
          }
        }
        c.restore();
      }
      // A rail marks actual stops and interpolates between them in flight.
      for (let i=0;i<=end;i++) {
        const u=X+f*.85*(i/end-.5),v=h*.73;
        if (i<end) {
          c.fillStyle=i<at?color:'#495464';
          c.fillRect(u,v,f*.85/end,1);
        }
        star(u,v,at===i?3:1.6,path[i].color,0,false);
      }
      for(const [j,[hue,ids]] of (ui.forks||[]).entries()){
        const line=u=>[X+f*.85*(u-.5),h*.73-f*(j+1)*.044*Math.sin(Math.PI*u)];
        c.beginPath();c.strokeStyle=hue;
        for(let i=0;i<=40;i++)c.lineTo(...line(i/40));
        c.stroke();
        ids.forEach((id,i)=>{
          if(i&&i<ids.length-1)star(...line(i/(ids.length-1)),path.some(n=>n.id===id)?1:2.4,hue,.9,false);
        });
        light(...line((step/end+.1*j)%1),8,hue);
      }
      light(X,Y,f*.84,color,.24);
      c.globalCompositeOperation='lighter';
      // Perspective throat. Opposite twists converge on the next stop.
      if (speed>0) {
        for (let j=0;j<38;j++) {
          const u=(j/38+phase*2)%1,r=f*.12/(1.08-u);
          const a=5*u+step*3;
          c.strokeStyle=color+Math.round(150*speed*(1-u)).toString(16).padStart(2,'0');
          c.lineWidth=1+u*2;
          c.beginPath();
          c.ellipse(X+Math.cos(a)*f*.09*(1-u),Y+Math.sin(a)*f*.08*(1-u),r,r*.76,a,0,Math.PI*2);
          c.stroke();
        }
      }
      for (let j=1;j<=680;j++) {
        const depth=((noise(j)*2-z)%2+2)%2+.035;
        const u=(noise(j+35)-.5-x)*f*2/depth,v=(noise(j+942)-.5-y)*f*2/depth;
        if (Math.abs(u)>X || Math.abs(v)>h*.58) continue;
        c.beginPath();c.moveTo(X+u,Y+v);
        c.lineTo(X+u*(1+speed*.13)+.7,Y+v*(1+speed*.13)+.5);
        c.strokeStyle=j%4?color+'a0':'#ffffffbe';c.lineWidth=1.2/(.6+depth);c.stroke();
      }
      for (let i=Math.min(end,at+2);i>=Math.max(0,at-1);i--) {
        const depth=i-z;
        if (depth<.045) continue;
        const k=f/depth,px=X+(points[i][0]-x)*k,py=Y+(points[i][1]-y)*k;
        const r=k*.112;
        if (i===at) {
          cloud ||= spiral(color,at*97+1);
          c.save();c.translate(px,py);c.rotate(-.45+step*.35);c.scale(1,.58);
          c.drawImage(cloud,-r,-r,2*r,2*r);c.restore();
        }
        const hue=path[i].color;
        light(px,py,r*.6,hue,.8);
        for(let j=0;j<5;j++) {
          c.beginPath();c.arc(px,py,r*(.43+j*.033),0,Math.PI*2);
          c.strokeStyle=hue+(j===0?'df':'43');c.lineWidth=j===0?1.6:.7;c.stroke();
        }
        star(px,py,Math.max(2,r*.045),hue,1,true);
      }
      c.globalCompositeOperation='source-over';
      aperture(c,X,Y,f,step,phase,light,star,spiral);
    }
  };
}
