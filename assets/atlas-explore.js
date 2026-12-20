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
export function routesFrom(edges,start) {
  const neighbors = new Map(), paths = new Map([[start,[start]]]);
  for (const edge of edges) {
    const [a,b]=edge;
    if (!neighbors.has(a)) neighbors.set(a,[]);
    if (!neighbors.has(b)) neighbors.set(b,[]);
    neighbors.get(a).push([b,cost(edge)]);
    neighbors.get(b).push([a,cost(edge)]);
  }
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
  let fallback;
  for (let i=0;i<starts.length;i++) {
    const first=starts[(index+i)%starts.length];
    // Languages can connect two arbitrary projects. Discover via meaning first.
    const paths=routesFrom(edges.filter(e=>e[2]!=='tech'),first.id);
    const choices=[];
    for (const end of pool) {
      const path=paths.get(end.id);
      if (!path || path.length<3 || path.length>7) continue;
      if (!ai) fallback ||= path;
      if (ai ? path.some(id=>!byId.get(id).hub && byId.get(id).group!==0) : first.group===end.group || path.length<4) continue;
      const diversity=new Set(path.map(id=>byId.get(id).group)).size;
      const score=diversity*2 + (end.preview ? 3 : end.copy ? 2 : 0) - Math.abs(path.length-5);
      choices.push({path,score});
    }
    choices.sort((a,b)=>b.score-a.score);
    if (choices.length) return choices[origin ? index%choices.length : 0].path;
  }
  if (!fallback && origin) {
    const paths=routesFrom(edges,origin.id);
    fallback=pool.map(n=>paths.get(n.id)).find(p=>p && p.length>=3 && p.length<=7);
  }
  return fallback || [];
}

export function why(panel,edge,byId,el) {
  function proof(id,path,line) {
    if (!path || !byId.get(id)?.repo) return;
    const link=el('a',byId.get(id).name+' · '+path+(line?' L'+line:'')+' ↗');
    link.target='_blank'; link.rel='noopener noreferrer';
    link.href='https://github.com/'+byId.get(id).repo+'/blob/HEAD/'+path+(line?'#L'+line:'');
    panel.append(link);
  }
  let last;
  for (const [a,b,kind,weight,detail,line,left,right] of [edge,...edge.proofs||[]]) {
    const x=byId.get(a).name, y=byId.get(b).name;
    const verb={
      teaches:'teaches',explores:'explores',archived:'had a recorded connection to',
      depends:'declares a dependency on',optional:'can use an optional component from',
      imports:'imports code from',ref:'links to',uses:'uses',complements:'complements',
      evolved:'evolved from',extends:'extends',documented:'is documented in',
      implements:'implements',part:'is part of',inspired:'draws inspiration from',
    }[kind];
    const reason=verb ? x+' '+verb+' '+y :
      kind==='stack' ? 'Both projects list '+detail+' as a dependency' :
      kind==='domain' ? 'I paired these projects around a shared idea — '+detail :
      kind==='tech' ? x+' uses '+y :
      kind==='course' ? x+' links to '+y+' in the BMSTU course archive' :
      kind==='concept' ? x+' explores '+y :
      'E5 matched their descriptions'+(detail?' around '+detail:'');
    const [source,file]=edge.source||[];
    const role=/^(pytest|Playwright|Vitest)$/.test(y)?'Testing':/^(Docker|Docker Compose|GitHub Actions)$/.test(y)?'Infrastructure':
      y==='Vite'||/^(scripts|build)\//.test(file)?'Build':'Runtime';
    const tag=kind==='tech'?role+' · '+({tree:'File',language:'GitHub language',import:'Code import',manifest:'Manifest',description:'Author description'})[source]:
      kind==='concept'?({e:'TextRank + E5',a:'Curated',f:'Project files',s:'Technology',g:'GitHub topic',t:'Text match'})[source]:verb || kind==='course'?'Source-backed':kind==='similar'?'Inferred':kind==='domain'?'Handpicked':kind==='stack'?'Shared package':'Shared topic';
    if (last!==reason) panel.append(el('p',reason+'.'),el('small',tag+(['concept','tech'].includes(kind)?'':kind==='domain'?' · suggested reading':' · evidence '+weight+'/100')));
    last=reason;
    if (kind==='tech') proof(a,edge.source[1],edge.source[2]);
    else if (kind==='stack') { proof(a,line,left); proof(b,line,right); }
    else proof(a,detail,line);
  }
}
