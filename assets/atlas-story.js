// Dates refer to the first observable public repository in this index, never
// a claim about the author's first release or the publication date of a book.
export function chapters(graph) {
  const dated=graph.roots.filter(n=>n.role && n.dates?.[0])
    .sort((a,b)=>a.dates[0].localeCompare(b.dates[0]) || a.id.localeCompare(b.id));
  const firsts=[
    ['First experiments',()=>true],
    ['University years',n=>graph.systems.some(s=>s.name==='BMSTU' && s.children.includes(n)) || n.id==='iu7'],
    ['Computer vision',n=>graph.concepts.some(c=>c.name==='Computer vision' && c.children.includes(n))],
    ['Engineering tools',n=>n.group===5 && n.role==='Project' && n.id!=='trix'],
    ['The age of agents',n=>n.group===0 && /agent/i.test(n.name+' '+(n.copy||''))],
    ['Interactive worlds',n=>n.role==='Game'],
    ['Research & creation',n=>n.role==='Research' && !/labs|modelling/i.test(n.id)],
    ['Writing books',n=>n.role==='Book'],
  ];
  return firsts.flatMap(([name,match])=>{
    const children=dated.filter(match);
    if (!children.length) return [];
    const n=children[0];
    if (name==='First experiments') children.splice(children.findLastIndex(p=>p.dates[0]===n.dates[0])+1);
    return [{name,children,kind:'Milestone',id:'Milestone:'+name,group:n.group,color:n.color,hub:true,date:n.dates[0]}];
  }).sort((a,b)=>a.date.localeCompare(b.date));
}

export function story(graph) {
  const personal=graph.roots.filter(n=>['dKosarevsky','npx_card','kosarevsky.dev','anima-dao'].includes(n.id));
  const author={id:'Person:DK',name:'Dmitry Kosarevsky',kind:'Person',group:7,color:'#c8ff64',hub:true,children:personal};
  const school=graph.systems.find(h=>h.type==='Institution');
  return [...(personal.length?[author]:[]),...(school?[{...school,kind:'Institution'}]:[]),...chapters(graph)];
}

export function search(nodes,graph,q) {
  const hits=new Map();
  if(/^anima[ -]?dao$/.test(q)){
    for(const id of ['AnimaDao','anima-dao']){
      const n=graph.byId.get(id);
      if(n)hits.set(n,n.name.toLowerCase()===q?-2:-1);
    }
  }
  for (const n of nodes) if (!hits.has(n) && n.search.includes(q)) hits.set(n,n.name.toLowerCase().startsWith(q)?1:3);
  for (const group of [graph.systems,graph.concepts,graph.tech,graph.story]) {
    for (const h of group) {
      const name=h.name.toLowerCase();
      if (!name.includes(q) && !h.kind.toLowerCase().includes(q)) continue;
      const hub=h.family||h;
      hits.set(hub,name===q?0:2);
      for (const n of h.children) if (!hits.has(n)) hits.set(n,4);
    }
  }
  return [...hits].sort((a,b)=>a[1]-b[1]).map(([n])=>n);
}

// Use the current slice, including its active overlays. In Engineering
// separate tasks from implementation tools, keeping every star selectable.
export function clusters(g,graph){
  if (!g.portals || g.clusters) return;
  const seen=new Set();
  g.clusters=[];
  for(const c of graph.concepts){
    const children=c.children.filter(n=>g.children.includes(n));
    const key=children.map(n=>n.id).sort().join('|');
    if(children.length<2||children.length===g.children.length||seen.has(key))continue;
    seen.add(key);
    g.clusters.push({...c,children});
  }
  if(g.id==='Sky:Engineering'){
    g.tasks=new Map();
    for(const n of g.children){
      const task=graph.concepts.filter(c=>c.children.includes(n))
        .sort((a,b)=>a.children.length-b.children.length)[0]?.name;
      if(task)g.tasks.set(n,task);
    }
  }
}
