// Positive costs favor short, well-sourced walks. Concept hops remain possible.
export function routesFrom(edges,start) {
  const neighbors = new Map(), paths = new Map([[start,[start]]]);
  for (const [a,b,,weight] of edges) {
    if (!neighbors.has(a)) neighbors.set(a,[]);
    if (!neighbors.has(b)) neighbors.set(b,[]);
    neighbors.get(a).push([b,150-weight]);
    neighbors.get(b).push([a,150-weight]);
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
export function unexpected(graph,index,origin) {
  const {roots,edges,byId}=graph;
  const pool=roots.filter(n=>!n.stub && !['Gist','Fork','Activity'].includes(n.kind));
  const featured=pool.filter(n=>n.preview || n.copy);
  const starts=origin?[origin]:featured.length>1?featured:pool;
  let fallback;
  for (let i=0;i<starts.length;i++) {
    const first=starts[(index+i)%starts.length];
    const paths=routesFrom(edges,first.id);
    const choices=[];
    for (const end of pool) {
      const path=paths.get(end.id);
      if (!path || path.length<3 || path.length>7) continue;
      fallback ||= path;
      if (first.group===end.group || path.length<4) continue;
      const diversity=new Set(path.map(id=>byId.get(id).group)).size;
      const score=diversity*2 + (end.preview ? 3 : end.copy ? 2 : 0) - Math.abs(path.length-5);
      choices.push({path,score});
    }
    choices.sort((a,b)=>b.score-a.score);
    if (choices.length) return choices[origin ? index%choices.length : 0].path;
  }
  return fallback || [];
}

export function why(panel,edge,byId,el) {
  function proof(id,path,line) {
    if (!line || !byId.get(id)?.repo) return;
    const link=el('a',byId.get(id).name+' · '+path.split('/').at(-1)+' L'+line+' ↗');
    link.target='_blank'; link.rel='noopener noreferrer';
    link.href='https://github.com/'+byId.get(id).repo+'/blob/HEAD/'+path+'#L'+line;
    panel.append(link);
  }
  let last;
  for (const [a,b,kind,weight,detail,line,left,right] of [edge,...edge.proofs||[]]) {
    const x=byId.get(a).name, y=byId.get(b).name;
    const verb={
      depends:'declares a dependency on',optional:'can use an optional component from',
      imports:'imports code from',ref:'links to',uses:'uses',complements:'complements',
      implements:'implements',part:'is part of',inspired:'draws inspiration from',
    }[kind];
    const reason=verb ? x+' '+verb+' '+y :
      kind==='stack' ? 'Both projects list '+detail+' as a dependency' :
      kind==='domain' ? 'I paired these projects around a shared idea — '+detail :
      kind==='concept' ? x+' explores '+y :
      'E5 matched their descriptions'+(detail?' around '+detail:'');
    const tag=verb?'Source-backed':kind==='similar'?'Inferred':kind==='domain'?'Handpicked':kind==='stack'?'Shared package':'Shared topic';
    if (last!==reason) panel.append(el('p',reason+'.'),el('small',tag+(kind==='concept'?'':' · strength '+weight+'/100')));
    last=reason;
    if (kind==='stack') { proof(a,line,left); proof(b,line,right); }
    else proof(a,detail,line);
  }
}
