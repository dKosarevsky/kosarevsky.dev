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
  const view={...graph,sky,web,layer,lanes:drawn.lanes,bridges:drawn.bridges};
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

export function dna(box,graph,n,el,choose,explain,journey) {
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
    if(peer) {
      const pair=graph.edges.find(([a,b])=>a===n.id&&b===peer.id||b===n.id&&a===peer.id);
      const born=p=>p.name+' · '+(p.dates?.[0]||'Undated');
      output.append(el('p',[n,peer].sort((a,b)=>(a.dates?.[0]||'z').localeCompare(b.dates?.[0]||'z')).map(born).join(' / ')));
      if(pair){
        const direct=el('button',n.name+' · '+explain(pair,n.id)+' · '+peer.name+' ↗');
        direct.onclick=()=>journey([n.id,peer.id],false);
        output.append(direct);
      } else output.append(el('p','No direct link in this snapshot.'));
      for(const [label,test] of [['Shared ideas',h=>h.kind==='Concept'&&h.facet!=='r'],
          ['Shared architecture',h=>h.facet==='r'],['Shared technologies',h=>h.kind==='Technology']])
        section(label,common.filter(test),'#ccff77');
    }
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
    const bars=el('div','','atlas-age');
    out.prepend(bars);
    const items=[['Projects',g=>g.roots.filter(p=>p.role)],['Technologies',g=>g.tech],['Ideas',g=>g.concepts],['Galaxies',g=>g.sky]];
    for(const [label,read] of items) {
      const counts=[x,y].map(g=>read(g).length);
      for(const [i,num] of counts.entries()){
        const cell=el('span',num+' '+label);
        cell.style.setProperty('--width',100*num/Math.max(...counts,1)+'%');
        bars.append(cell);
      }
    }
    const [start,updates={}]=graph.toolsSeen||[];
    const observations=Object.entries(updates).filter(([,date])=>date>a&&date<=b);
    out.append(el('p','Reconstructed technologies · '+(added(x.tech,y.tech).join(', ')||'none')),
      el('p',start?'Tool tracking began '+start+'. New observations after baseline · '+(observations.map(([key,date])=>date+' '+key.replace('|',' / ')).join(', ')||'none'):'No tool observation history.'));
    const spread=y.concepts.flatMap(h=>{
      const older=x.concepts.find(v=>v.id===h.id);
      const next=older&&added(older.children,h.children);
      return next?.length?[h.name+' → '+next.join(', ')]:[];
    });
    out.append(el('p','Idea growth by repository age · '+(spread.join(' / ')||'none')));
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

// Pick paths between the same two stops. Each branch omits at least one
// traversed edge. A manual flight never starts a second animation loop.
export function forks(select,graph,trace,tools,go) {
  const ids=trace.map(n=>n.id),paths=[ids],edges=tools.ranked(graph);
  for(let i=1;i<ids.length&&paths.length<4;i++){
    const alt=tools.route(edges.filter(([a,b])=>!(a===ids[i]&&b===ids[i-1]||b===ids[i]&&a===ids[i-1])),ids[0],ids.at(-1));
    if(alt.length>1 && alt.length<=9 && !paths.some(p=>p.join()===alt.join())) paths.push(alt);
  }
  select.replaceChildren();
  select.hidden=paths.length===1;
  const colors=['#caff74','#70ddff','#ffc480','#eda9ef'];
  paths.forEach((p,i)=>{
    const inner=p.slice(1,-1).map(key=>graph.byId.get(key).name);
    const opt=new Option((i?'Via ':'Flying · ')+(inner.join(' → ')||'Direct link'));
    opt.style.color=colors[i];
    select.add(opt);
  });
  select.onchange=()=>go(paths[select.selectedIndex]);
  return colors.slice(1,paths.length);
}

// Local drill-down. File satellites are views of citations. They never enter
// graph.edges, which keeps pathfinding, sharing and galaxy counts unchanged.
export function system({graph,n,el,list,nav,view,tools,row,choose,close}) {
  const colors=['#91e6ff','#caff83','#fbb3ec'];
  const code=el('div','','atlas-why');
  const data=graph.digest && n.repo?tools.sources(graph.digest).catch(()=>null):null;
  let page=[],stack=[];
  const home={name:n.name,color:n.color,group:n.group};
  const jump=item=>{stack.push(item);draw();};
  const up=()=>{if(stack.length){stack.pop();draw();}else close();};
  const edges=graph.edges.filter(([id,,t])=>id===n.id && (t==='tech'||t==='concept'));
  const sections=['Ideas','Technologies','Modules'];
  const entries=edges.map(edge=>{
    const hub=graph.byId.get(edge[1]);
    return {hub,name:hub.name,edge,track:edge[2]==='tech'?1:0};
  });
  if(data)entries.push({name:'Modules',track:2});
  const back=el('button','← Back');
  back.onclick=up;
  let revision=0;
  function draw(){
    const ticket=++revision;
    const at=stack.at(-1);
    const title=at?.name||home.name;
    nav.replaceChildren(back,el('span',at?'Project / '+title:'Project system'));
    back.focus({preventScroll:true});
    code.replaceChildren();
    list.replaceChildren(el('p',n.name+(at?' / '+title:''),'atlas-note'),code);
    list.scrollTop=0;
    const focus={...home,name:title,arrange(p,i,c,rx,ry,t,angle,scale){
      const {track,offset}=p.node;
      const phase=offset+angle+t*(.088-.017*track);
      const r=scale*(.62+track*.235);
      const x=rx*r*Math.cos(phase),y=ry*r*Math.sin(phase);
      p.x=c.x+x;
      p.y=c.y+y+.12*x*(track-1);
      p.depth=.55*Math.sin(phase);
    },paint(ctx,x,y,s,t,w,h){
      const rx=Math.max(65,w*(w>520?.348:.335)),ry=Math.min(h*(w>520?.324:.318),Math.max(40,h*.49-78));
      ctx.save();ctx.translate(x,y);
      colors.forEach((color,j)=>{
        if(!page.some(p=>p.track===j))return;
        const r=s*(.62+j*.235);
        ctx.save();ctx.transform(1,.12*(j-1),0,1,0,0);
        ctx.strokeStyle=color+'46';
        ctx.beginPath();ctx.ellipse(0,0,rx*r,ry*r,0,0,2*Math.PI);ctx.stroke();
        ctx.strokeStyle=color;ctx.lineWidth=1.8;
        ctx.beginPath();ctx.ellipse(0,0,rx*r,ry*r,0,t*.4+j,t*.4+j+.29);ctx.stroke();
        ctx.restore();
      });
      ctx.restore();
    }};
    function show(entries){
      page=[];
      for(const [track,name] of sections.entries()){
        const children=entries.filter(p=>p.track===track);
        if(!children.length)continue;
        const header=el('small',name+' · '+children.length,'atlas-label');
        header.style.color=colors[track];list.append(header);
        children.forEach((p,i)=>{
          const item={...p,color:colors[track],group:n.group,offset:(i+.3)*Math.PI*2/children.length+track,
            kind:p.file?'File':p.hub?.kind||'Explore',visit:()=>jump(p)};
          page.push(item);
          list.append(row(item,p.note||item.kind));
        });
      }
      view?.show(page,null,[],focus);
    }
    if(!at){
      if(!entries.length)code.append(el('p','No indexed satellites for this project.'));
      return show(entries);
    }
    show([]);
    if(at.hub) {
      const btn=el('button','Explore '+title+' across projects ↗','atlas-more');
      btn.onclick=()=>choose(at.hub,true);code.append(btn);
    }
    if(!data){
      code.append(el('p','No public code sample for this project.'));
      return;
    }
    code.append(el('small','Loading sources…'));
    data.then(pack=>{
      if(ticket!==revision||!list.contains(code))return;
      code.lastChild.remove();
      if(!pack){code.append(el('p','Could not load sources. Reopen to retry.'));return;}
      const details=pack.detail;
      if(at.file){
        code.append(el('p',at.note||'Source file'));
        tools.cite(code,el,n,pack,at.file,at.line);
        if(at.target) tools.cite(code,el,n,pack,at.target);
        code.querySelector('a')?.focus({preventScroll:true});
        return;
      }
      const files=[];
      function add(file,line,note,target) {
        if(file && !files.some(p=>p.file===file && p.line===line))
          files.push({name:file.split('/').at(-1)+(line?' · '+line:''),track:2,file,line,target,note});
      }
      if(at.hub) {
        const extra=details.more?.[n.id]?.[at.hub.id];
        if(at.track===1){
          const [,file,line]=pack.tech[title][at.edge.slot];
          const role=details.roles[title][at.edge.slot];
          code.append(el('p',role));
          add(file,line,role);
          for(const r of extra||[]) add(...r);
        } else {
          const hit=details.features[n.id]?.[title],more=details.more?.[n.id]?.[title];
          if(hit)add(...hit);
          if(more)add(...more);
        }
      } else {
        for(const [file,line,target] of details.modules?.[n.id]||[])add(file,line,'Imports '+target.split('/').at(-1),target);
        for(const [label,[file,line]] of Object.entries(details.features[n.id]||{}))add(file,line,label);
        for(const {hub,edge,track} of entries)if(track===1){
          const [,file,line]=pack.tech[hub.name][edge.slot];
          add(file,line,hub.name);
        }
      }
      if(!files.length)code.append(el('p','No matching file in the sample. This can be a text or editorial signal.'));
      show(files);
    });
  }
  draw();
  return {zoom(inward,hot){
    if(!inward)return up();
    if(stack.at(-1)?.file)code.querySelector('a')?.focus();
    else (hot?.visit?hot:page[0])?.visit();
  }};
}
