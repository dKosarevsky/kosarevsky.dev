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
export function ranked(graph,edges=graph.edges,local=false) {
  const mode=graph.intent||'Meaning';
  const out=[],degree=new Map();
  if(mode==='Discovery'||mode==='Meaning'||!graph.intent) for(const [a,b,t] of edges) if(t!=='tech')
    for(const id of [a,b])degree.set(id,(degree.get(id)||0)+1);
  if(mode==='Evolution')out.clock=graph.byId;
  if(!local && ['Meaning','Discovery'].includes(mode))out.fallback=new Set();
  for(const edge of edges) {
    const [a,b,kind]=edge;
    const concept=kind==='concept',tech=kind==='tech';
    const direct=!['domain','similar','tech','concept','stack','archived'].includes(kind);
    if(mode==='Evidence'&&!direct) continue;
    const engineering=mode==='Engineering';
    if(!engineering && (tech&&!graph.ends?.includes(b)||edge.source?.[0]==='u')) continue;
    const x=graph.byId.get(a),y=graph.byId.get(b);
    const broad=edge.frequency>=7;
    const technical=concept && (['t','p','f'].includes(edge.facet) ||
      /Web applications|Web APIs|Service deployment|Rust & Python/.test(y.name));
    if(concept && /^(Databases|Web APIs|Service deployment|Web applications)$/.test(y.name))
      out.fallback?.add(b);
    let value=cost(edge);
    if (engineering) {
      if(tech) value=30+Math.min(230,edge.frequency*6);
      else if(technical) value=55;
      else if(!direct) value+=100;
    } else if(concept) {
      value+=(technical?180:0)+(broad?55:0)+(edge.source?.[0]==='a'?40:0);
    }
    // Charge for changing subjects and entering busy project hubs. A
    // concrete citation bridges fields without a subject-switch penalty.
    if(mode==='Meaning'&&!tech){
      value+=11*Math.max(0,degree.get(a)-5);
      if(!concept)value+=11*Math.max(0,degree.get(b)-5);
      else if(broad)value+=25;
    }
    if(mode==='Discovery'){
      value+=Math.max(0,(degree.get(a)||0)-4)**2*5+Math.max(0,(degree.get(b)||0)-4)**2*5;
      if(x.group!==y.group && !technical)value*=.4;
      if(!local)value+=85*((x.traffic||0)+(y.traffic||0));
    }
    const left=out.clock&&x.dates?.[0],right=out.clock&&y.dates?.[0];
    out.push(Object.assign([...edge],{forward:value+(left>right?110:0),backward:value+(right>left?110:0)}));
  }
  return out;
}

export function chronological(clock,ids) {
  let last='';
  for(const id of ids){
    const n=clock.get(id);
    if(n.hub)continue;
    const month=n.dates?.[0];
    if(!month || month<last)return false;
    last=month;
  }
  return true;
}

export function routesFrom(edges,start,since='') {
  const neighbors = new Map();
  for (const edge of edges) {
    const [a,b]=edge;
    if (!neighbors.has(a)) neighbors.set(a,[]);
    if (!neighbors.has(b)) neighbors.set(b,[]);
    neighbors.get(a).push([b,edge.forward??cost(edge)]);
    neighbors.get(b).push([a,edge.backward??cost(edge)]);
  }
  for (const rows of neighbors.values()) rows.sort(([a],[b])=>a<b?-1:a>b?1:0);
  const clock=edges.clock;
  function walk(strict) {
  const paths=new Map([[start,[start]]]);
  const costs = new Map([[start,0]]), pending = new Set([start]);
  while (pending.size) {
    let last;
    for (const id of pending) if (last===undefined || costs.get(id)<costs.get(last)) last=id;
    pending.delete(last);
    function relax(next,step,via){
      const cost=costs.get(last)+step;
      if (cost >= (costs.get(next) ?? Infinity)) return;
      const path=paths.get(last);
      if(strict&&!clock.get(next).hub){
        const date=clock.get(next).dates?.[0];
        if(!date||date<(clock.get(last).dates?.[0]||since))return;
      }
      costs.set(next,cost);
      paths.set(next,via?[...path,via,next]:[...path,next]);
      if(!strict||!clock.get(next).hub)pending.add(next);
    }
    for(const [next,step] of neighbors.get(last)||[]){
      relax(next,step);
      // A shared idea is a transparent hop. Its oldest member must not date it.
      if(strict && clock.get(next).hub)
        for(const [dest,w] of neighbors.get(next))relax(dest,step+w,next);
    }
  }
  return paths;
  }
  const result=walk(false);
  // Prefer a subject path if the technical shortcut only saves a few hops.
  if(edges.fallback?.size && !edges.fallback.has(start)){
    const thematic=routesFrom(edges.filter(e=>!edges.fallback.has(e[1])),start);
    for(const [id,p] of thematic)
      if(p.length<=result.get(id).length+3)result.set(id,p);
  }
  if(clock && (clock.get(start)?.hub||clock.get(start)?.dates?.[0]))
    for(const [id,path] of walk(true))result.set(id,path);
  return result;
}

export function shortest(edges,a,b){
  return route(edges.map(e=>Object.assign([...e],{forward:1,backward:1})),a,b);
}

export function route(edges,start,end) {
  return routesFrom(edges,start).get(end) || [];
}

// The overview keeps the full inventory. A destination gets only walks
// allowed by the chosen priority, sorted by their real traversal costs.
export function destinations(graph,portals) {
  const edges=ranked(graph,graph.edges,true),costs=new Map();
  for(const e of edges) {
    costs.set(e[0]+'|'+e[1],e.forward);
    costs.set(e[1]+'|'+e[0],e.backward);
  }
  const price=({path:p})=>p.slice(1).reduce((s,v,i)=>s+costs.get(p[i]+'|'+v),0)
    +(edges.clock&&!chronological(edges.clock,p)?10000:0);
  const out=[];
  for(const [target,choices,weight] of portals) {
    const eligible=choices.filter(c=>Number.isFinite(price(c))&&(graph.intent!=='Meaning'||c.tier<2));
    if(!eligible.length) continue;
    if(graph.intent!=='Meaning')eligible.sort((a,b)=>price(a)-price(b));
    out.push([target,eligible,weight]);
  }
  return graph.intent==='Meaning'?out:out.sort((a,b)=>price(a[1][0])-price(b[1][0]));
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
      const variety=[...first.id+'|'+end.id].reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619),i+1)>>>0;
      const score=proven*3+diversity*2 + variety%11
        -path.reduce((s,id)=>s+(byId.get(id).traffic||0),0) - Math.abs(path.length-5)
        -path.reduce((v,id)=>v+(choicesGraph.fallback?.has(id)?9:0),0);
      const seen=graph.trail;
      choices.push({path,score:score-(seen?path.slice(1).reduce((s,id)=>s+(seen.has(id)?id===end.id?80:3:0),0):0)});
    }
    choices.sort((a,b)=>b.score-a.score || a.path.join().localeCompare(b.path.join(),'en'));
    if(choices.length){
      const fresh=choices.filter(c=>!graph.trail?.has(c.path.at(-1)));
      const options=fresh.length?fresh:choices;
      return options[origin?index%Math.min(4,options.length):0].path;
    }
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
export async function why(panel,edge,byId,el,explain) {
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
  if(edge.frequency)panel.append(el('small',edge.frequency+' projects · '+(edge.frequency>=7?'broad topic':'narrow topic')));
  if (edge.cut) panel.append(el('p','Without this idea, the map splits into separate groups unless you include technology links.'));

  const proof=(id,file,line)=>cite(panel,el,byId.get(id),data,file,line);
  if (edge.observed) panel.append(el('small','Link recorded · '+edge.observed));
  let last;
  for (const [a,b,kind,weight,detail,line,left,right] of [edge,...edge.proofs||[]]) {
    const x=byId.get(a).name, y=byId.get(b).name;
    const verb=!['domain','similar','stack','course','tech','concept'].includes(kind);
    const reason=kind==='inspired' && detail?.includes('/case-studies/')?'A case in '+x+' draws on an example from '+y:verb ? x+' · '+explain([a,b,kind],a)+' · '+y :
      kind==='stack' ? 'Both projects list '+detail+' as a dependency' :
      kind==='domain' ? 'I paired these projects around a shared idea — '+detail :
      kind==='tech' ? x+' · '+y :
      kind==='course' ? x+' links to '+y+' in the BMSTU course archive' :
      kind==='concept' ? x+' explores '+y :
      'E5 matched their descriptions'+(detail?' around '+detail:'');
    const [source,file]=edge.source||[];
    const role=data?.detail?.roles[y]?.[edge.slot]||'Project';
    const hit=data?.detail?.features[a]?.[y];
    const conflict=kind==='tech' && data?.detail?.conflicts?.[a]?.[y];
    if(conflict){
      panel.append(el('small','Review · README may contradict the sample'));
      proof(a,'README.md',conflict);
    }
    const tag=kind==='tech'?role+' · '+(source==='import'||source==='test'?'Observed':source==='manifest'?'Declared':'Indicative')+' · '+({test:'Test import',tree:'File',language:'GitHub language',import:'Code import',manifest:'Manifest',description:'Author description'})[source]:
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
  theory:['agent-arch','agent-anvil-action','From book to CI.'],
  voice:['animo','aximo-voice','From speech design to voice UI.'],
  horizon:['blackhole','astro-courier','From orbits to gameplay.'],
  art:['agent-patterns-site','agent-alibi','Design, evaluation and play.'],
  school:['iu7','albumentations-team/AlbumentationsX','From coursework to open source.'],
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
  let paths=ranked(graph);
  if (/connect|between|relat|link|from|journey|reach| to /.test(q)) {
    const clean=s=>' '+s.toLowerCase().replace(/[^a-z0-9+#]+/g,' ').trim()+' ';
    const query=clean(q.replace(/^.*?\bfrom (.+?) to (.+)$/,'$1 to $2').replace(/^(.+) from (.+)$/,'$2 to $1')),hits=[];
    for(const n of [...graph.roots,...rooms]) if(n.role||n.hub) for(const key of [n.name,n.id]){
      const word=clean(key),at=query.indexOf(word);
      if(at>=0 && word.length>3)hits.push({n,at,end:at+word.length-1});
    }
    hits.sort((a,b)=>a.at-b.at||b.end-a.end);
    const a=hits[0],b=hits.find(h=>h.at>=a.end && h.n!==a.n);
    if(b && (a.n.role||b.n.role||a.n.kind==='Technology'||b.n.kind==='Technology'||/hops?/.test(q))){
      const ends=[a.n.id,b.n.id];
      paths=ranked({...graph,ends});
      const limit=q.match(/\b(\d+)\s*(?:steps?|hops?|links?)\b/);
      let walk=route(paths,...ends);
      if(limit && walk.length>+limit[1]+1){
        const short=shortest(paths,...ends);
        if(short.length>+limit[1]+1)return {walk:[],items:[],note:'Shortest path here · '+(short.length-1)+' hops. Raise the limit.'};
        walk=short;
      }
      const items=walk.map(id=>graph.byId.get(id));
      if(!walk.length){
        for(const n of [a.n,b.n])for(const [x,y] of paths)
          if(x===n.id||y===n.id)items.push(graph.byId.get(x===n.id?y:x));
        return {items,walk,note:graph.intent==='Evidence'?'No documented path. Try Meaning.':'No path here. Try Meaning at Present.'};
      }
      return {walk,items,note:'Open a step to inspect the connection.'};
    }
  }
  let walk=[],note;
  if (named.length>1 && /combine|both|together|\band\b/.test(q) && !/connect|link|journey|between/.test(q)) {
    const tech=named.filter(h=>!h.name.includes('&')||q.includes(h.name.toLowerCase()));
    if(!tech.length)return {items:[],walk};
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
    note='Music and speech have a thematic link through audio.';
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

export const origin=s=>({u:'Supporting storage',e:'Phrase + E5',a:'Curated',f:'Project files',s:'Technology',g:'GitHub topic',t:'Text match'})[s]||'Project';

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
