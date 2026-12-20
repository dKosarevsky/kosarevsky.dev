import {snapshot} from '../assets/atlas-data.js';
import {galaxies} from '../assets/atlas-space.js';

// Relax a weighted spring network at build time. Work in label-sized units so
// even isolated groups keep their own space on a phone. No solver in the client.
export function network(k) {
  const nodes=Object.entries(k.topics).map(([id,group])=>({id,name:id,group,role:k.formats?.[id]||'Project',
    pos:k.positions?.[id],stub:k.stubs?.includes(id)}));
  for (const id of ['google/jpegli','albumentations-team/AlbumentationsX']) nodes.push({id,name:id,group:7,parent:'activity'});
  return galaxies(snapshot(nodes,null,k));
}

export function web(k) {
  const {sky,bridges}=network(k);
  const links=bridges.map(([a,b,,,s])=>[sky.indexOf(a),sky.indexOf(b),s]);
  function relax(ratio) {
    const w=Math.sqrt(sky.length*ratio), h=w/ratio;
    const points=sky.map(({center:[x,y]},i)=>[x*w/190+Math.sin(i*7)*.2,y*h/190+Math.cos(i*7)*.2]);
    for(let pass=0;pass<450;pass++) {
      const pull=Math.max(0,1-pass/360);
      for(const [a,b,s] of links) for(let d=0;d<2;d++) {
        const u=(points[b][d]-points[a][d])*.028*s*s*pull;
        points[a][d]+=u;points[b][d]-=u;
      }
      for(const [i,p] of points.entries()) {
        p[0]*=1-.017*pull/w;p[1]*=1-.017*pull/h;
        for(let j=0;j<i;j++) {
          const q=points[j], x=p[0]-q[0], y=p[1]-q[1];
          const distance=Math.hypot(x,y)||.001;
          const f=Math.max(0,1.07-distance)*.48/distance;
          p[0]+=f*x;p[1]+=f*y;q[0]-=f*x;q[1]-=f*y;
        }
        for(const [d,size] of [w,h].entries()) {
          const bound=size*.51;
          p[d]-=(p[d]-Math.min(bound,Math.max(-bound,p[d])))*pull*.4;
        }
      }
    }
    const axes=[0,1].map(d=>points.map(p=>p[d]));
    return points.map(p=>p.map((v,d)=>{
      const a=axes[d],min=Math.min(...a),span=Math.max(...a)-min;
      return Math.round(span?1000*(v-min)/span:500);
    }));
  }
  const desk=relax(1.25),phone=relax(.47);
  return Object.fromEntries(sky.map((g,i)=>[g.id,[...desk[i],...phone[i]]]));
}
