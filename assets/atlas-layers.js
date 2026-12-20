// Loaded on demand. Keep original node objects, including identity during a projection change.
export {flight} from './atlas-flight.js';

const facet={d:'Domain',c:'Concept',a:'Algorithm',r:'Architecture',p:'Protocol',f:'Format',
  v:'Activity',b:'Artifact',m:'Mechanic',t:'Technology'};

export function project(graph,layer,group) {
  if (!layer) return group(graph);
  if(layer==='Parallel'){
    // One real project at each end of every beam. No artificial graph edges.
    const sides=['Ideas','Technology'].map(name=>project(graph,name,group).sky);
    const sky=sides.flat();
    for(const [i,side] of sides.entries())for(const h of side){
      h.portals=[];
      h.clusters=sides[1-i].map(b=>({...b,children:h.children.filter(n=>b.children.includes(n)),clusters:null,portals:null})).filter(b=>b.children.length);
    }
    return {...graph,sky,layer,bridges:[],dual(c,w,h,t,hot,hits,light){
      const points=new Map();
      c.save();c.font='12px system-ui';c.textBaseline='middle';
      for(const [i,side] of sides.entries()){
        const x=w*(i?.67:.33),dy=(h-102)/side.length;
        c.textAlign=i?'left':'right';
        for(const [j,g] of side.entries()){
          const y=43+(j+.5)*dy,r=dy*.8;
          hits.push({x,y,g,r:Math.min(18,r),top:y-10,left:i?x:0,width:x> w/2?w-x:x});
          c.fillStyle=g===hot?'white':g.color;
          c.fillText(g.name,x+(i?12:-12),y,w*.31-12);
          light(x,y,16,g.color,.9);
          for(const [k,n] of g.children.entries()){
            const v=y+r*((k+.5)/g.children.length-.5);
            if(!i){points.set(n,[x,v,g]);continue;}
            const [a,b,from]=points.get(n),on=g===hot||from===hot;
            c.strokeStyle=from.color+(on?'ea':hot?'0a':'48');
            c.beginPath();c.moveTo(a,b);c.bezierCurveTo(w/2,b,w/2,v,x,v);c.stroke();
            if(on||!hot){
              const u=(t*.18+k*.23+j*.18)%1;
              light(a+(x-a)*u,b+(v-b)*u*u*(3-2*u),on?8:4,n.color||from.color);
            }
          }
        }
      }
      c.restore();
    }};
  }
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

export function direct(graph,origin,i,tools){
  if(!origin || origin.role)return tools.unexpected(graph,i,origin);
  const pool=origin.children||[];
  for(let j=0;j<pool.length;j++){
    const path=tools.unexpected(graph,i,pool[(i+j)%pool.length]);
    if(path.length)return path;
  }
  return [];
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
    const union=new Set([...left,...right]);
    if(peer && union.size)output.append(el('p',Math.round(100*common.length/union.size)+'% shared · '+common.length+' of '+union.size+' traits'));
    let i=0;
    for (const h of union) {
      const part=el('button'),shared=common.includes(h);
      const y=Math.sin(++i*.72)*17;
      part.title=h.name+' · '+(shared?'Both':left.includes(h)?n.name:peer.name);
      part.setAttribute('aria-label',part.title);
      part.onclick=()=>choose(h,true);
      part.style.cssText='--y:'+y+'px;--l:'+(left.includes(h)?1:.13)+';--r:'+(right.includes(h)?1:.13)+';color:'+(shared?'#ccff77':'#516780');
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

export async function evolution({cite,sources,origin},box,graph,hub,el,row,select,animate,month) {
  const ordered=[...hub.children].sort((a,b)=>(a.dates?.[0]||'z').localeCompare(b.dates?.[0]||'z'));
  const [base,exceptions={}]=graph.seen||[];
  box.append(el('p','Ordered by repository creation. Seen dates record when the atlas first observed this idea in each project.'));
  let data;
  try { data=await sources(graph.digest); }
  catch { box.append(el('p','Sources unavailable.')); }
  const parents=data?.detail?.parents||{};
  for (const h of graph.concepts) {
    if (parents[hub.name]===h.name || parents[h.name]===hub.name)
      box.append(row(h,parents[h.name]===hub.name?'Narrower idea':'Broader idea'));
  }
  const play=el('button','Trace idea →','atlas-more');
  box.append(play);
  const buttons=ordered.map(n=>{
    const first=exceptions[hub.name+'|'+n.id]||base;
    const date=n.dates?.[0]||'Undated';
    const btn=row(n,date+(first && (!month || first<=month)?' · Seen '+first:''));
    box.append(btn);
    const hit=data?.detail?.features[n.id]?.[hub.name];
    const edge=graph.edges.find(e=>e[0]===n.id && e[1]===hub.id);
    box.append(el('small',hit?.[2]||origin(edge?.source?.[0])));
    if (hit) cite(box,el,n,data,...hit);
    else if (n.links.length) {
      const link=el('a','View project ↗');link.href=n.links[0][1];box.append(link);
    }
    return btn;
  });
  let i=0;
  play.onclick=()=>animate(()=>{
    buttons.forEach((b,j)=>b.classList.toggle('atlas-lit',i===j));
    select(ordered[i]);
    play.textContent=(i+1)+' / '+ordered.length+' · '+ordered[i].name+' →';
    i=(i+1)%ordered.length;
    return i!==0 && box.open;
  });
}

function growth(x,y,key){
  return y[key].flatMap(h=>{
    const old=x[key].find(v=>v.id===h.id);
    const next=old&&h.children.filter(n=>!old.children.some(p=>p.id===n.id));
    return next?.length?[[h.name,next]]:[];
  }).sort((a,b)=>b[1].length-a[1].length);
}

export function spread(x,y){
  const labels=[];
  for(const key of ['concepts','tech']){
    const top=growth(x,y,key)[0];
    if(!top)continue;
    labels.push(top[0]+' → '+top[1][0].name);
    for(const g of y.sky)for(const star of g.stars)
      if(top[1].includes(star.n))star.spreading=true;
  }
  return labels.join(' · ');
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
    for(const key of ['concepts','tech']){
      const list=el('details');
      const spread=growth(x,y,key);
      list.append(el('summary',(key==='tech'?'Tool':'Idea')+' growth · '+spread.length));
      for(const [name,nodes] of spread)
        list.append(el('p',name+' → '+nodes.map(n=>n.name).join(', ')));
      out.append(list);
    }
    for (const [,u,v,on] of recorded) out.append(el('p',(on?'+ ':'− ')+u+' ↔ '+v));
  }
  first.onchange=last.onchange=update;
  wrap.append(el('summary','Compare months'),first,last,out);
  wrap.ontoggle=()=>{if(wrap.open)update();};
  list.append(wrap);
}

export function legend(graph,el,list) {
  const text={
    Parallel:'Ideas on the left, technologies on the right. Select a group to see the projects behind each beam.',
    Ideas:'Each star joins its first matching field. Arcs follow shared ideas.',
    Research:'Research themes and their applications. Select a group to inspect the evidence.',
    Evolution:'Creation years · choose a month or compare two. Earlier groupings are reconstructed.'+(graph.peak?' The green orbit marks the most active cohort by star brightness · '+graph.peak+'.':''),
    Technology:'Each star has one stack here. Arcs show additional shared tools.'
  }[graph.layer];
  if (text) list.append(el('p',text,'atlas-note'));
}

// Bounded Yen search. Prefix vertices cannot reappear in the spur.
// Keep the requested flight first, even for an explicitly shared detour.
export function parallel(graph,ids,tools){
  const edges=tools.ranked({...graph,ends:[ids[0],ids.at(-1)]}),start=ids[0],end=ids.at(-1);
  const best=tools.route(edges,start,end);
  if(!best.length || ids.length>24)return [ids];
  const accepted=[best],pool=new Map();
  const key=p=>p.join('|'),seen=new Set([key(best)]);
  const weights=new Map();
  for(const e of edges){
    weights.set(key([e[0],e[1]]),e.forward);
    weights.set(key([e[1],e[0]]),e.backward);
  }
  const timed=edges.clock&&tools.chronological(edges.clock,best);
  while(accepted.length<5){
    const prev=accepted.at(-1);
    for(let i=0;i<prev.length-1;i++){
      const root=prev.slice(0,i),spur=prev[i];
      const skip=accepted.filter(p=>p[i]===spur&&root.every((v,j)=>p[j]===v)).map(p=>p[i+1]);
      const rest=edges.filter(([a,b])=>!root.includes(a)&&!root.includes(b)&&
        !(a===spur&&skip.includes(b)||b===spur&&skip.includes(a)));
      rest.clock=edges.clock;
      const tail=tools.routesFrom(rest,spur,graph.byId.get(root.at(-1))?.dates?.[0]).get(end);
      if(!tail)continue;
      const path=root.concat(tail),k=key(path);
      if(seen.has(k)||timed&&!tools.chronological(edges.clock,path))continue;
      seen.add(k);
      pool.set(path,path.slice(1).reduce((v,b,j)=>v+weights.get(key([path[j],b])),0));
    }
    if(!pool.size)break;
    const next=[...pool].sort((a,b)=>a[1]-b[1])[0][0];
    accepted.push(next);pool.delete(next);
  }
  const extra=accepted.filter(p=>key(p)!==key(ids)&&p.length<=Math.max(9,ids.length+3));
  if(graph.intent==='Discovery'){
    const overlap=p=>p.slice(1,-1).filter(v=>ids.includes(v)).length/(p.length-1);
    extra.sort((a,b)=>overlap(a)-overlap(b));
  }
  return [ids,...extra.slice(0,3)];
}

export function forks(select,paths,graph,go) {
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
  return paths.slice(1).map((p,i)=>[colors[i+1],p]);
}

// Local drill-down. File satellites are views of citations. They never enter
// graph.edges, which keeps pathfinding, sharing and galaxy counts unchanged.
async function excerpt(code,el,n,pack,{file,line}){
  const sha=pack.revisions[n.id];
  if(!line || !/^[a-f0-9]{40}$/.test(sha))return;
  const btn=el('button','Read line '+line,'atlas-more');
  code.append(btn);
  btn.onclick=async()=>{
    btn.disabled=true;
    try{
      const r=await fetch('https://raw.githubusercontent.com/'+n.repo+'/'+sha+'/'+file.split('/').map(encodeURIComponent).join('/'),{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(7000)});
      if(!r.ok)throw Error();
      const reader=r.body.getReader(),decoder=new TextDecoder();
      let text='';
      try{
        while(text.length<65536){
          const {done,value}=await reader.read();
          if(done)break;
          text+=decoder.decode(value,{stream:true});
          if(text.split('\n').length>line+2)break;
        }
      }finally{reader.cancel();}
      const rows=text.split('\n');
      if(rows.length<line)throw Error();
      const pre=el('pre');
      for(let i=Math.max(1,line-2);i<=Math.min(rows.length,line+2);i++)
        pre.append(el(i===line?'mark':'span',i+'  '+rows[i-1].slice(0,240)+'\n'));
      btn.replaceWith(pre);
    }catch{btn.textContent='Preview unavailable · use GitHub above';}
  };
}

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
    if(!document.activeElement.matches('canvas'))back.focus({preventScroll:true});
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
        excerpt(code,el,n,pack,at);
        if(!document.activeElement.matches('canvas'))code.querySelector('a')?.focus({preventScroll:true});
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
    if(stack.at(-1)?.file)code.querySelector('button')?.click();
    else (hot?.visit?hot:page[0])?.visit();
  }};
}
