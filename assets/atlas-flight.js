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
  let cloud;
  function update(i) {
    if (i===at) return;
    at=i;
    prev.disabled=i===0;
    next.textContent=i===end?'Finish':'Next →';
    caption.textContent=(i+1)+' / '+path.length+'   '+path[i].name;
    detail.textContent=i?path[i-1].name+' · '+explain(edgeFor(path[i-1],path[i]),path[i-1].id):'Departure · '+path[0].name+' → '+path[end].name;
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
    }
  };
}
