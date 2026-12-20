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
      const proven=path.slice(1).filter((id,i)=>edges.slice(0,graph.count).some(([a,b,k])=>
        !['similar','domain','stack'].includes(k) && (a===path[i]&&b===id || b===path[i]&&a===id))).length;
      const score=proven*4+diversity*2 + (end.preview ? 3 : end.copy ? 2 : 0) - Math.abs(path.length-5);
      choices.push({path,score});
    }
    choices.sort((a,b)=>b.score-a.score || a.path.join().localeCompare(b.path.join(),'en'));
    if (choices.length) return choices[origin ? index%choices.length : 0].path;
  }
  if (!fallback && origin) {
    const paths=routesFrom(edges,origin.id);
    fallback=pool.map(n=>paths.get(n.id)).find(p=>p && p.length>=3 && p.length<=7);
  }
  return fallback || [];
}

// Exclude every edge of the chosen walk to expose a different real route.
export function alternative(edges,path) {
  const used=new Set(path.slice(1).map((id,i)=>[path[i],id].sort().join('|')));
  const other=route(edges.filter(([a,b,k])=>k!=='tech' && !used.has([a,b].sort().join('|'))),path[0],path.at(-1));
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
  if (edge.digest && !['domain','concept','similar','archived'].includes(type)) {
    try {
      citations ||= fetch(new URL('./evidence.json',import.meta.url)).then(r=>r.json());
      const [digest,body]=await citations;
      if (digest!==edge.digest) throw Error();
      data=body;
      edge.proofs=data.proofs.filter(([a,b])=>a===from&&b===to || a===to&&b===from);
      if (type==='tech') edge.source=data.tech[byId.get(to).name][edge.slot];
    } catch {
      citations=null;
      panel.append(el('p','Sources unavailable. Reload to retry.'));
      return;
    }
  }
  if (edge.cut) panel.append(el('p','Without this idea, the map splits into separate groups unless you include technology links.'));

  function proof(id,path,line) {
    if (!path || !byId.get(id)?.repo) return;
    const link=el('a',byId.get(id).name+' · '+path+(line?' L'+line:'')+' ↗');
    link.target='_blank'; link.rel='noopener noreferrer';
    link.href='https://github.com/'+byId.get(id).repo+'/blob/'+(data?.revisions[id]||'HEAD')+'/'+path+(line?'#L'+line:'');
    panel.append(link);
  }
  let last;
  for (const [a,b,kind,weight,detail,line,left,right] of [edge,...edge.proofs||[]]) {
    const x=byId.get(a).name, y=byId.get(b).name;
    const verb={
      evaluates:'evaluates', demonstrates:'demonstrates', competes:'competes with', 'shares-domain':'shares a domain with',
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
    const role=/^(scripts|build)\//.test(file)?'Build':/^(pytest|Playwright|Vitest)$/.test(y)?'Testing':/^(Docker|Docker Compose|GitHub Actions)$/.test(y)?'Infrastructure':
      y==='Vite'?'Build':byId.get(a).role==='Coursework'?'Learning':source==='import'?'Code':source==='manifest'?'Dependency':'Project';
    const tag=kind==='tech'?role+' · '+({tree:'File',language:'GitHub language',import:'Code import',manifest:'Manifest',description:'Author description'})[source]:
      kind==='concept'?({e:'TextRank + E5',a:'Curated',f:'Project files',s:'Technology',g:'GitHub topic',t:'Text match'})[source]:verb || kind==='course'?'Source-backed':kind==='similar'?'Inferred':kind==='domain'?'Handpicked':kind==='stack'?'Shared package':'Shared topic';
    if (last!==reason) panel.append(el('p',reason+'.'),el('small',tag+(['concept','tech'].includes(kind)?'':kind==='domain'?' · suggested reading':' · evidence '+weight+'/100')));
    last=reason;
    if (kind==='tech') proof(a,edge.source[1],edge.source[2]);
    else if (kind==='stack') { proof(a,line,left); proof(b,line,right); }
    else if ((verb && kind!=='archived') || kind==='course') proof(a,detail,line);
  }
}
