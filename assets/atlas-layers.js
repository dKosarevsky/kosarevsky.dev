// Loaded on demand. Keep original node objects, including identity during a projection change.
export {flight} from './atlas-flight.js';

const facet={d:'Domain',c:'Concept',a:'Algorithm',r:'Architecture',p:'Protocol',f:'Format',
  v:'Activity',b:'Artifact',m:'Mechanic',t:'Technology'};

export function project(graph,layer,group) {
  if (!layer) return group(graph);
  const stars=graph.roots.filter(n=>n.role);
  for (const h of graph.systems) for (const n of h.children) if (!stars.includes(n)) stars.push(n);
  const by=new Map(),seen=new Set();
  function add(name,n) {
    if (seen.has(n)) return;
    seen.add(n);
    if (!by.has(name)) by.set(name,[]);
    by.get(name).push(n);
  }
  let hubs=graph.concepts;
  if (layer==='Technology') {
    hubs=graph.tech;
    const popular=['GitHub Actions','Docker','Docker Compose','Python','JavaScript','TypeScript','pytest','Vite','Vitest'];
    const rank=h=>(popular.includes(h.name)?50:0)+Math.abs(5-h.children.length);
    for (const h of [...hubs].sort((a,b)=>rank(a)-rank(b))) {
      const free=h.children.filter(n=>!seen.has(n));
      if (free.length>=2 && by.size<12) for (const n of free) add(h.name,n);
    }
    for (const n of stars) add(hubs.some(h=>h.children.includes(n))?'Other stacks':'Unclassified',n);
  } else if (layer==='Evolution') {
    for (const n of [...stars].sort((a,b)=>(a.dates?.[0]||'z').localeCompare(b.dates?.[0]||'z'))) {
      const date=n.dates?.[0];
      add(date?date.slice(0,4):'Undated',n);
    }
  } else if (layer==='Ideas') {
    for (const f of graph.folders) for (const c of f.children) for (const n of c.children) add(f.name,n);
    for (const n of stars) add('Other ideas',n);
  } else {
    for (const label of ['Space & physics','Cultural history','Computer vision','Modelling','Agent reliability','LLM evaluation','Agent design','Data engineering','Digital humanities','Speech recognition']) {
      for (const n of hubs.find(h=>h.name===label)?.children||[]) add(label,n);
    }
    for (const n of stars) add(n.group===2?'Other research':'Other work',n);
  }
  const systems=[...by].map(([name,children])=>({id:layer+':'+name,name,children,kind:layer+' group',hub:true,group:children[0].group}));
  const tech=layer==='Technology';
  // Reuse the exact same bridge builder and retain the unfiltered graph for search/paths.
  const drawn=group({...graph,systems,collections:[],concepts:hubs,edges:tech?
    graph.edges.filter(e=>e[2]==='tech').map(([a,b])=>[a,b,'concept',55]):graph.edges});
  const sky=systems.map(h=>drawn.sky.find(s=>s.id===h.id)).filter(Boolean);
  const web={};
  for(const [i,h] of sky.entries()) {
    const place=cols=>{
      const rows=Math.ceil(sky.length/cols),row=Math.floor(i/cols);
      const count=Math.min(cols,sky.length-row*cols);
      const x=(i%cols+(cols-count)/2)/Math.max(1,cols-1);
      return [cols===1?500:x*920+80*(row%2),rows===1?500:row/(rows-1)*900+50+45*Math.sin(i*4)];
    };
    web[h.id]=[...place(Math.ceil(Math.sqrt(sky.length*1.45))),...place(Math.ceil(Math.sqrt(sky.length*.63)))];
  }
  const view={...graph,sky,web,layer,bridges:drawn.bridges};
  if(layer==='Evolution' && sky.length) {
    const power=h=>h.stars.reduce((sum,s)=>sum+s.power,0);
    const peak=sky.reduce((a,b)=>power(b)>power(a)?b:a);
    if(power(peak)) {
      view.peak=peak.name;
      view.accent=(ctx,h,x,y,r,t)=>{
        if(h!==peak) return;
        ctx.save();ctx.translate(x,y);ctx.rotate(-.45);
        ctx.strokeStyle='#d8ff9b';ctx.globalAlpha=.68;
        ctx.beginPath();ctx.ellipse(0,0,r*.92,r*.37,0,t,t+5.8);ctx.stroke();
        ctx.restore();
      };
    }
  }
  return view;
}

export function dna(box,graph,n,el,choose) {
  const hubs=[...graph.concepts,...graph.tech];
  const traits=p=>hubs.filter(h=>h.children.includes(p));
  const left=traits(n);
  const options=graph.roots.filter(p=>p.role && p!==n);
  const other=el('select');
  other.setAttribute('aria-label','Compare project DNA');
  other.add(new Option('Compare with…',''));
  for (const p of options.sort((a,b)=>a.name.localeCompare(b.name))) other.add(new Option(p.name,p.id));
  const output=el('div','','dna');
  box.append(other,output);
  function render(){
    const peer=graph.byId.get(other.value),right=peer?traits(peer):[];
    const common=left.filter(h=>right.includes(h));
    output.replaceChildren();
    const segments=el('div','','dna-strip');
    segments.setAttribute('aria-hidden','true');
    for (const h of new Set([...left,...right])) {
      const part=el('i');
      part.style.background=common.includes(h)?'#ccff77':left.includes(h)?'#81dafa':'#eda9ef';
      segments.append(part);
    }
    output.append(segments);
    function section(label,rows,color) {
      const tag=el('p',label+' · '+rows.length);
      tag.style.color=color;
      output.append(tag);
      for (const h of rows) {
        const b=el('button',h.name);
        b.title=h.kind==='Technology'?h.kind:facet[h.facet];
        b.onclick=()=>choose(h,true);
        output.append(b);
      }
    }
    if(peer) section('Shared',common,'#ccff77');
    section(n.name,left.filter(h=>!common.includes(h)),'#81dafa');
    if(peer) section(peer.name,right.filter(h=>!common.includes(h)),'#eda9ef');
  }
  other.onchange=render;
  render();
}

function activity(g,date) {
  const sum=h=>h.children.reduce((s,n)=>s+(n.dates?.[2]?.[date]||0),0);
  const lead=g.topics.slice().sort((a,b)=>sum(b)-sum(a))[0];
  return sum(lead)?lead.name+' ('+sum(lead)+')':'No sampled commits';
}

export function compare(list,graph,month,months,slice,el) {
  const dates=months.filter(m=>!month||m<=month);
  if (dates.length<2) return;
  const end=dates.at(-1),wrap=el('details','','atlas-why atlas-compare');
  const first=el('select'),last=el('select'),out=el('div');
  for (const [s,label] of [[first,'Earlier month'],[last,'Later month']]) {
    s.setAttribute('aria-label',label);
    for(const date of dates) s.add(new Option(date,date));
  }
  first.value=dates.at(-Math.min(13,dates.length));last.value=end;
  function update(){
    const [a,b]=[first.value,last.value];
    out.replaceChildren();
    if(a>=b) return out.append(el('p','Choose a later end month.'));
    const x=slice(a),y=slice(b);
    const added=(before,after)=>after.filter(n=>!before.some(p=>p.id===n.id)).map(h=>h.name);
    const births=added(x.roots.filter(n=>n.role),y.roots.filter(n=>n.role));
    const homes=added(x.sky,y.sky),lost=added(y.sky,x.sky);
    const fresh=added(x.concepts,y.concepts);
    const releases=y.roots.filter(n=>n.dates?.[3]?.some(date=>date>a&&date<=b));
    const recorded=graph.changes.filter(([date])=>date>a&&date<=b);
    out.append(el('p','Activity · '+activity(x,a)+' → '+activity(y,b)),
      el('p','New repositories · '+births.length+' · '+(births.join(', ')||'none')),
      el('p','Stable releases · '+(releases.map(n=>n.name).join(', ')||'none')),
      el('p','Reconstructed groups · +'+(homes.join(', ')||'0')+' / −'+(lost.join(', ')||'0')),
      el('p','Reconstructed ideas · '+(fresh.join(', ')||'none')),
      el('p',graph.since?'Observed links since '+graph.since+' · '+recorded.filter(r=>r[3]).length+' added, '+recorded.filter(r=>!r[3]).length+' removed':'No link observation history.'));
    for (const [,u,v,on] of recorded) out.append(el('p',(on?'+ ':'− ')+u+' ↔ '+v));
  }
  first.onchange=last.onchange=update;
  wrap.append(el('summary','Compare months'),first,last,out);
  wrap.ontoggle=()=>{if(wrap.open)update();};
  list.append(wrap);
}

export function legend(graph,el,list) {
  const text={
    Ideas:'Each star joins its first matching field. Arcs follow shared ideas.',
    Research:'Research themes and their applications. Select a group to inspect the evidence.',
    Evolution:'Creation years · choose a month or compare two. Earlier groupings are reconstructed.'+(graph.peak?' The green orbit marks the most active cohort by star brightness · '+graph.peak+'.':''),
    Technology:'Each star has one stack here. Arcs show additional shared tools.'
  }[graph.layer];
  if (text) list.append(el('p',text,'atlas-note'));
}
