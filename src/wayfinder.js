// File scope limits the claim made by a link, including secondary witnesses.
export function scope([a,b,type,,file='']){
  if(type==='archived')return 'Historical record';
  if(type==='course'||type==='ref'&&[a,b].includes('iu7'))return 'Course archive';
  if(file.includes('/case-studies/'))return 'Case study · '+file.split('/case-studies/')[1].split('/')[0];
  if(file.startsWith('.github/workflows/'))return 'CI workflow';
  if(/^action\.ya?ml$/.test(file))return 'Action configuration';
  if(/(^|\/)(tests?|fixtures)\/|(^|\/)test_/.test(file))return 'Test';
  if(/(^|\/)(experiments?|benchmarks?)\//.test(file))return 'Experiment';
  if(/(^|\/)(scripts|tools|build)\//.test(file))return 'Build script';
  if(type==='optional')return 'Optional package';
  if(type==='depends')return 'Package manifest';
  if(type==='imports')return 'Source import';
  if(type==='ref')return 'Documentation link';
  return file.endsWith('.md')?'Author description':'Source file';
}

export async function why(panel,edge,byId,el,explain,{sources,cite,origin}) {
  let data;
  const [from,to,type]=edge;
  if (edge.digest && !['domain','similar','archived'].includes(type)) {
    try {
      data=await sources(edge.digest);
      edge.proofs=data.proofs.filter(([a,b])=>a===from&&b===to || a===to&&b===from);
      if (type==='tech') edge.source=data.tech[byId.get(to).name][edge.slot];
    } catch {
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
    const reason=kind==='inspired' && detail?.includes('/case-studies/')?'A case in '+x+' draws on an example from '+y:verb ? x+' · '+explain([a,b,kind,weight,detail],a)+' · '+y :
      kind==='stack' ? 'Both projects list '+detail+' as a dependency' :
      kind==='domain' ? 'I paired these projects around a shared idea — '+detail :
      kind==='tech' ? x+' · '+y :
      kind==='course' ? x+' links to '+y+' in the BMSTU course archive' :
      kind==='concept' ? x+' explores '+y :
      'E5 matched their descriptions'+(detail?' around '+detail:' within the same section');
    const [source]=edge.source||[];
    const role=data?.detail?.roles[y]?.[edge.slot]||'Project';
    const hit=data?.detail?.features[a]?.[y];
    const conflict=kind==='tech' && data?.detail?.conflicts?.[a]?.[y];
    if(conflict){
      panel.append(el('small','Review · README may contradict the sample'));
      proof(a,'README.md',conflict);
    }
    if(kind==='similar'){
      const same=byId.get(a).group===byId.get(b).group;
      panel.append(el('p',reason+'.'),el('small',(weight<65?'Hypothesis':'Suggestion')+
        ' · similarity '+weight+'/100 · threshold '+(detail?same&&byId.get(a).group!==7?60:64:73)+
        (same?' · same section':' · across sections')),
        el('p','No direct reference was found in the sampled files.'));
      continue;
    }
    const tag=kind==='tech'?role+' · '+(source==='import'||source==='test'?'Observed':source==='manifest'?'Declared':'Indicative')+' · '+({test:'Test import',tree:'File',language:'GitHub language',import:'Code import',manifest:'Manifest',description:'Author description'})[source]:
      kind==='concept'?hit?.[2]||origin(source):verb || kind==='course'?scope([a,b,kind,weight,detail]):kind==='domain'?'Handpicked':kind==='stack'?'Shared package':'Shared topic';
    if (last!==reason||verb) panel.append(el('p',reason+'.'),el('small',tag+(['concept','tech'].includes(kind)?'':kind==='domain'?' · suggested reading':' · evidence '+weight+'/100')));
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

// All options share endpoints and a slice. Show equal routes only once.
export function paths(graph,ids,tools){
  const ends=[ids[0],ids.at(-1)], rows=new Map(), missing=[];
  function add(label,mode,edges,walk=tools.route(edges,...ends)){
    if(!tools.validWalk(edges,walk)){missing.push(label);return;}
    const key=JSON.stringify(walk);
    if(!rows.has(key))rows.set(key,{walk,mode,labels:[]});
    rows.get(key).labels.push(label);
  }
  const meaning=tools.ranked({...graph,ends,intent:'Meaning'});
  const thematic=meaning.filter(([,id])=>!meaning.fallback.has(id)||ends.includes(id));
  add('Deep meaning','Meaning',thematic);
  const stack=tools.ranked({...graph,ends,intent:'Engineering'});
  const short=tools.shortest(stack,...ends);
  add('Fewest hops','Engineering',stack,short);
  for(const mode of ['Engineering','Evidence','Discovery','Evolution']){
    const edges=mode==='Engineering'?stack:tools.ranked({...graph,ends,intent:mode});
    const walk=tools.route(edges,...ends);
    add(mode==='Evolution' && walk.length && !tools.chronological(graph.byId,walk)?'Evolution (mixed dates)':mode,mode,edges,walk);
  }
  const options=[...rows.values()];
  for(const row of options){
    row.current=JSON.stringify(row.walk)===JSON.stringify(ids);
    row.stack=row.walk.slice(1,-1).filter(id=>id.startsWith('Technology:')||meaning.fallback.has(id));
    row.delta=row.walk.length-short.length;
  }
  return {options,missing};
}

export function compare(box,graph,ids,el,go,tools){
  const {options,missing}=paths(graph,ids,tools);
  const name=id=>graph.byId.get(id).name;
  const max=Math.max(...options.map(r=>r.walk.length-1));
  const start=name(ids[0]),end=name(ids.at(-1));
  box.append(el('p',start+' → '+end));
  for(const {walk,mode,labels,current,stack,delta} of options){
    const n=walk.length-1;
    const btn=el('button');
    btn.type='button';
    btn.setAttribute('aria-pressed',String(current));
    const head=el('strong',labels.join(' / '));
    head.append(el('span',n+(n===1?' hop':' hops')+(delta?' · +'+delta:'')));
    const bar=el('i');
    bar.style.width=100*n/max+'%';
    for(const id of walk.slice(1)){
      const tick=el('i');
      if(stack.includes(id))tick.className='tool-stop';
      bar.append(tick);
    }
    const via=walk.slice(1,-1).map(name);
    const preview=via.length>4?[...via.slice(0,2),'…',via.at(-1)]:via;
    btn.append(head,bar,el('small',(stack.length?'Via stack · ':'')+
      (preview.join(' → ')||'Direct connection')));
    btn.onclick=()=>go(walk,mode);
    box.append(btn);
  }
  if(missing.length)box.append(el('p','No route · '+missing.join(', ')));
  box.append(el('p','+ counts extra hops above the shortest path. Gold marks shared infrastructure or tools. Select a path to inspect each step.'));
}
