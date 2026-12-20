// Evidence confidence and editorial value are independent. Generic technologies
// are a last resort, never an easy shortcut through a language or an archive.
export function cost([a,b,kind,weight]) {
  if (kind==='course') return 124;
  if (kind==='tech') return 310;
  if (kind==='stack') return 145;
  if (a==='agent-patterns-site' && b==='agent-arch' || b==='agent-patterns-site' && a==='agent-arch') return 55;
  return 150-weight;
}

// Positive costs favor short, well-sourced walks. Concept hops remain possible.
export function ranked(graph,edges=graph.edges) {
  const mode=graph.intent||'Meaning';
  const out=[];
  for(const edge of edges) {
    const [a,b,kind]=edge;
    const concept=kind==='concept',tech=kind==='tech';
    const direct=!['domain','similar','tech','concept','stack','archived'].includes(kind);
    if(mode==='Evidence'&&!direct) continue;
    const engineering=mode==='Engineering';
    if(!engineering && (tech||edge.source?.[0]==='u')) continue;
    const x=graph.byId.get(a),y=graph.byId.get(b);
    const broad=edge.frequency>=7;
    const technical=concept && (['t','p','f'].includes(edge.facet) ||
      /Web applications|Web APIs|Service deployment|Rust & Python/.test(y.name));
    let value=cost(edge);
    if (engineering) {
      if(tech) value=30+Math.min(230,edge.frequency*6);
      else if(technical) value=55;
      else if(!direct) value+=100;
    } else if(concept) {
      value+=(technical?180:0)+(broad?55:0)+(edge.source?.[0]==='a'?40:0);
    }
    if(mode==='Discovery' && x.group!==y.group && !technical) value*=.52;
    const at=n=>n.dates?.[0]||n.children?.map(p=>p.dates?.[0]).filter(Boolean).sort()[0];
    const time=mode==='Evolution';
    const left=time&&at(x),right=time&&at(y);
    if(time && (!left || !right)) value+=90;
    out.push(Object.assign([...edge],{forward:value+(left>right?110:0),backward:value+(right>left?110:0)}));
  }
  return out;
}

export function routesFrom(edges,start) {
  const neighbors = new Map(), paths = new Map([[start,[start]]]);
  for (const edge of edges) {
    const [a,b]=edge;
    if (!neighbors.has(a)) neighbors.set(a,[]);
    if (!neighbors.has(b)) neighbors.set(b,[]);
    neighbors.get(a).push([b,edge.forward??cost(edge)]);
    neighbors.get(b).push([a,edge.backward??cost(edge)]);
  }
  for (const rows of neighbors.values()) rows.sort(([a],[b])=>a<b?-1:a>b?1:0);
  const costs = new Map([[start,0]]), pending = new Set([start]);
  while (pending.size) {
    let last;
    for (const id of pending) if (last===undefined || costs.get(id)<costs.get(last)) last=id;
    pending.delete(last);
    for (const [next,step] of neighbors.get(last) || []) {
      const cost=costs.get(last)+step;
      if (cost >= (costs.get(next) ?? Infinity)) continue;
      costs.set(next,cost);
      paths.set(next,[...paths.get(last),next]);
      pending.add(next);
    }
  }
  return paths;
}

export function route(edges,start,end) {
  return routesFrom(edges,start).get(end) || [];
}

// Favor short bridges across disciplines, never jump across a missing edge.
export function unexpected(graph,index,origin,ai=false) {
  const {roots,edges,byId}=graph;
  const pool=roots.filter(n=>(!ai || n.group===0) && !n.stub && !['Gist','Fork','Activity'].includes(n.kind));
  const featured=pool.filter(n=>n.preview || n.copy);
  const starts=origin?[origin]:featured.length>1?featured:pool;
  const choicesGraph=ranked(graph);
  let fallback;
  for (let i=0;i<starts.length;i++) {
    const first=starts[(index+i)%starts.length];
    // Languages can connect two arbitrary projects. Discover via meaning first.
    const paths=routesFrom(choicesGraph,first.id);
    const choices=[];
    for (const end of pool) {
      const path=paths.get(end.id);
      if (!path || path.length<3 || path.length>7) continue;
      if (!ai) fallback ||= path;
      if (ai ? path.some(id=>!byId.get(id).hub && byId.get(id).group!==0) : first.group===end.group || path.length<4) continue;
      const diversity=new Set(path.map(id=>byId.get(id).group)).size;
      const proven=path.slice(1).filter((id,i)=>edges.slice(0,graph.count).some(([a,b,k])=>
        !['similar','domain','stack'].includes(k) && (a===path[i]&&b===id || b===path[i]&&a===id))).length;
      const score=proven*4+diversity*2 + (end.preview ? 3 : end.copy ? 2 : 0) - Math.abs(path.length-5);
      choices.push({path,score});
    }
    choices.sort((a,b)=>b.score-a.score || a.path.join().localeCompare(b.path.join(),'en'));
    if (choices.length) return choices[origin ? index%choices.length : 0].path;
  }
  if (!fallback && origin) {
    const paths=routesFrom(ranked(graph),origin.id);
    fallback=pool.map(n=>paths.get(n.id)).find(p=>p && p.length>=3 && p.length<=7);
  }
  return fallback || [];
}

// Exclude every edge of the chosen walk to expose a different real route.
export function alternative(edges,path) {
  const used=new Set(path.slice(1).map((id,i)=>[path[i],id].sort().join('|')));
  const other=route(edges.filter(([a,b])=>!used.has([a,b].sort().join('|'))),path[0],path.at(-1));
  return other.length<=9?other:[];
}

export function validWalk(edges,ids) {
  return ids.length>=2 && ids.length<=64 && new Set(ids).size===ids.length &&
    ids.slice(1).every((id,i)=>edges.some(([a,b])=>a===ids[i]&&b===id || b===ids[i]&&a===id));
}

let citations;
export async function why(panel,edge,byId,el) {
  let data;
  const [from,to,type]=edge;
  if (edge.digest && !['domain','similar','archived'].includes(type)) {
    try {
      data=await sources(edge.digest);
      edge.proofs=data.proofs.filter(([a,b])=>a===from&&b===to || a===to&&b===from);
      if (type==='tech') edge.source=data.tech[byId.get(to).name][edge.slot];
    } catch {
      citations=null;
      panel.append(el('p','Sources unavailable. Reload to retry.'));
      return;
    }
  }
  if (edge.cut) panel.append(el('p','Without this idea, the map splits into separate groups unless you include technology links.'));

  const proof=(id,file,line)=>cite(panel,el,byId.get(id),data,file,line);
  if (edge.observed) panel.append(el('small','Link recorded · '+edge.observed));
  let last;
  for (const [a,b,kind,weight,detail,line,left,right] of [edge,...edge.proofs||[]]) {
    const x=byId.get(a).name, y=byId.get(b).name;
    const verb={
      case:'studies a case from',documents:'documents',method:'shares a method with',verifies:'verifies',experiment:'experiments with',evaluates:'evaluates', demonstrates:'demonstrates', competes:'competes with', 'shares-domain':'shares a domain with',
      teaches:'teaches',explores:'explores',archived:'had a recorded connection to',
      depends:'declares a dependency on',optional:'can use an optional component from',
      imports:'imports code from',ref:'links to',uses:'uses',complements:'complements',
      evolved:'evolved from',extends:'extends',documented:'is documented in',
      implements:'implements',part:'is part of',inspired:'draws inspiration from',
    }[kind];
    const reason=kind==='inspired' && detail?.includes('/case-studies/')?'A case in '+x+' draws on an example from '+y:verb ? x+' '+verb+' '+y :
      kind==='stack' ? 'Both projects list '+detail+' as a dependency' :
      kind==='domain' ? 'I paired these projects around a shared idea — '+detail :
      kind==='tech' ? x+' · '+y :
      kind==='course' ? x+' links to '+y+' in the BMSTU course archive' :
      kind==='concept' ? x+' explores '+y :
      'E5 matched their descriptions'+(detail?' around '+detail:'');
    const [source,file]=edge.source||[];
    const role=data?.detail?.roles[y]?.[edge.slot]||'Project';
    const hit=data?.detail?.features[a]?.[y];
    const tag=kind==='tech'?role+' · '+({test:'Test import',tree:'File',language:'GitHub language',import:'Code import',manifest:'Manifest',description:'Author description'})[source]:
      kind==='concept'?hit?.[2]||origin(source):verb || kind==='course'?'Source-backed':kind==='similar'?'Inferred':kind==='domain'?'Handpicked':kind==='stack'?'Shared package':'Shared topic';
    if (last!==reason) panel.append(el('p',reason+'.'),el('small',tag+(['concept','tech'].includes(kind)?'':kind==='domain'?' · suggested reading':' · evidence '+weight+'/100')));
    last=reason;
    if (kind==='concept' && hit) proof(a,...hit);
    else if (kind==='tech') proof(a,edge.source[1],edge.source[2]);
    else if (kind==='stack') { proof(a,line,left); proof(b,line,right); }
    else if ((verb && kind!=='archived') || kind==='course') proof(a,detail,line);
  }
  const more=(type==='tech'||type==='concept')&&data?.detail?.more?.[from]?.[type==='tech'?to:byId.get(to).name];
  if(more) for(const [file,line,role] of type==='tech'?more:[more]){
    panel.append(el('small',role));
    proof(from,file,line);
  }
}

// Editorial questions set the endpoints. Compute every hop from the visible slice.
const guides={
  theory:['agent-arch','agent-anvil-action','Follow an idea from a book into automated checks.'],
  voice:['animo','aximo-voice','From a speech synthesis design to a working voice interface.'],
  horizon:['blackhole','astro-courier','See how orbital physics turns into a game.'],
  art:['agent-patterns-site','agent-alibi','Trace agent design through evaluation and into play.'],
  school:['iu7','albumentations-team/AlbumentationsX','Follow vision coursework into an open source library.'],
};
export function expedition(graph,kind) {
  const personal={
    roots:['University courses','Agent evaluation','From university projects to testing AI agents'],
    vision:['Computer vision','Agent evaluation','Vision tools meet agent testing'],
    gravity:['Space & physics','Space & flight','From black holes to a space game'],
    china:['Chinese culture','Interactive storytelling','From Chinese culture to interactive worlds'],
    music:['Music','Speech recognition','From composing music to recognizing speech'],
    craft:['Agent design','Agent tools','From writing books to building tools']
  }[kind];
  if(Array.isArray(personal)) {
    const [left,right,story]=personal,edges=ranked(graph);
    const members=name=>graph.byId.get('Concept:'+name)?.children||[];
    const options=[];
    for(const a of members(left)){
      const paths=routesFrom(edges,a.id);
      for(const b of members(right)){
        const path=paths.get(b.id);
        if(!path || path.length<2 || kind==='craft'&&a.role!=='Book' ||
            kind==='gravity'&&(b.group!==1||a.id!=='blackhole')) continue;
        const score=path.length-(a.dates?.[0]<=b.dates?.[0]?1:0)
          -(kind==='music'&&a.kind==='Music'?4:0)-(a.preview&&b.preview?.length?1:0);
        options.push({path,score});
      }
    }
    options.sort((a,b)=>a.score-b.score || a.path.join().localeCompare(b.path.join(),'en'));
    return {path:options[0]?.path||[],story};
  }
  if (!Object.hasOwn(guides,kind)) return;
  const [a,b,story]=guides[kind];
  return {path:route(ranked(graph),a,b),story};
}

const tokenize=s=>s.toLowerCase().replace(/\b(?:llms?|large language models?)\b/g,'language models')
  .replace(/\b(?:cv|vision systems)\b/g,'computer vision').replace(/\b(?:stt|speech.to.text)\b/g,'speech recognition')
  .replace(/\b(?:people|players?)\b/g,'human').replace(/\b(?:jsonl|ndjson)\b/g,'json lines')
  .replace(/\b(?:testing agents|agent testing|agent evals?)\b/g,'agent evaluation')
  .split(/[^\p{L}\p{N}+#]+/u).map(w=>w.replace(/s$/,'')).filter(w=>w.length>1 &&
    !'show me what that the an is are how can where my with and between interact work find project in to about connected connect using from real'.split(' ').includes(w));

// Query the concept and project postings locally. A suggested walk always has real edges.
export function ask(graph,q) {
  q=q.toLowerCase();
  for (const [alias,name] of Object.entries(graph.aliases||{})) q=q.replaceAll(alias,name.toLowerCase());
  const terms=[...new Set(tokenize(q))], rooms=[...graph.concepts,...graph.tech];
  const named=rooms.filter(h=>tokenize(h.name).every(w=>terms.includes(w)))
    .sort((a,b)=>q.indexOf(a.name.toLowerCase())-q.indexOf(b.name.toLowerCase()));
  const paths=ranked(graph);
  let walk=[],note;
  const tech=named.filter(h=>h.kind==='Technology');
  if (tech.length>1 && /combine|both|together|\band\b/.test(q)) {
    const items=tech[0].children.filter(n=>tech.every(h=>h.children.includes(n)));
    return {items,walk,note:'Uses all of '+tech.map(h=>h.name).join(' + ')};
  }
  if (named.length>=2 && /connect|between|link|journey|from|influenc/.test(q)) {
    walk=route(paths,named[0].id,named[1].id);
    note='Shared evidence · open each step for its source.';
  }
  if (/university|coursework|college/.test(q) && /\bai\b|agents?/.test(q)) {
    const courses=graph.concepts.find(c=>c.name==='University courses');
    const goals=graph.concepts.filter(c=>c.name==='Agent evaluation'||c.name==='Agent design');
    walk=goals.map(h=>route(paths,courses?.id,h.id)).filter(p=>p.length).sort((a,b)=>a.length-b.length)[0]||[];
    note='Shared topics only. The sources do not establish historical influence.';
  }
  if (/music/.test(q) && /speech|voice/.test(q)) {
    walk=route(paths,'Concept:Music','Concept:Speech recognition');
    note='Audio connects music practice and speech AI. This is a thematic route.';
  }
  if (terms.includes('book') && terms.some(t=>['software','code','implementation'].includes(t))) {
    const books=graph.roots.filter(n=>n.role==='Book');
    walk=books.flatMap(b=>[...routesFrom(paths,b.id).values()])
      .filter(p=>p.length>1 && graph.byId.get(p.at(-1)).repo && graph.byId.get(p.at(-1)).role==='Project')
      .sort((a,b)=>a.length-b.length)[0]||[];
  }
  const results=[];
  for (const n of graph.roots) {
    if (!n.role) continue;
    const direct=new Set(tokenize(n.search||n.name)), extra=new Set();
    for (const h of rooms) if (h.children.includes(n)) {
      for (const w of tokenize(h.name)) extra.add(w);
      if (h.name==='Agent games') extra.add('human');
    }
    const hits=terms.filter(t=>direct.has(t)||extra.has(t));
    if (hits.length && hits.length>=Math.ceil(terms.length*.65) && (!terms.includes('human')||hits.includes('human')))
      results.push([n,hits.reduce((s,t)=>s+(direct.has(t)?3:2),0)]);
  }
  if(note && !walk.length) return {walk,items:[],note:'No matching route in this mode or month.'};
  if (walk.length) return {walk,note,items:walk.map(id=>graph.byId.get(id))};
  return {walk,items:[...named,...results.sort((a,b)=>b[1]-a[1]).map(([n])=>n)]};
}

export async function sources(key) {
  citations ||= fetch(new URL('./evidence.bin',import.meta.url)).then(r=>
    new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json());
  try {
    const [digest,data]=await citations;
    if (digest!==key) throw Error();
    return data;
  } catch(error) {
    citations=null;
    throw error;
  }
}

export function cite(panel,el,n,data,file,line) {
  if (!file || !n.repo) return;
  const link=el('a',n.name+' · '+file+(line?' L'+line:'')+' ↗');
  link.target='_blank'; link.rel='noopener noreferrer';
  link.href='https://github.com/'+n.repo+'/blob/'+(data?.revisions[n.id]||'HEAD')+'/'+file+(line?'#L'+line:'');
  panel.append(link);
}

export async function evolution(box,graph,hub,el,row,select,animate,month) {
  const ordered=[...hub.children].sort((a,b)=>(a.dates?.[0]||'z').localeCompare(b.dates?.[0]||'z'));
  const [base,exceptions={}]=graph.seen||[];
  box.append(el('p','Ordered by repository creation. Seen dates record when the atlas first observed this idea in each project.'));
  let data;
  try { data=await sources(graph.digest); }
  catch { citations=null;box.append(el('p','Sources unavailable.')); }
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

const origin=s=>({u:'Supporting storage',e:'TextRank + E5',a:'Curated',f:'Project files',s:'Technology',g:'GitHub topic',t:'Text match'})[s]||'Project';

export async function signals(box,el,node,digest) {
  try {
    const data=await sources(digest);
    const rows=Object.entries(data.detail?.features[node.id]||{});
    const modules=data.detail?.modules?.[node.id]||[];
    for (const [file,line,target] of modules) {
      box.append(el('p','Module import → '+target));cite(box,el,node,data,file,line);
    }
    if (!rows.length && !modules.length) box.append(el('p','No matching signals in the files sampled.'));
    for (const [name,[file,line,kind]] of rows) {
      box.append(el('p',kind+' · '+name));
      cite(box,el,node,data,file,line);
    }
  } catch { citations=null;box.append(el('p','Sources unavailable.')); }
}
