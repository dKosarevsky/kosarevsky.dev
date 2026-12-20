// A projection of the visible month. Hubs join stars without materializing
// a clique. Keep the same incidences for rendering, selection and the audit.
export function partition(graph,mode,hide=false,strict=false,omit) {
  const nodes=graph.roots.filter(n=>n.role&&!n.stub&&n.id!==omit),sets=new Map(nodes.map(n=>[n.id,new Set([n.id])]));
  const links=[];
  for(const edge of graph.edges){
    const [a,b,type]=edge;
    if(a===omit||b===omit)continue;
    if(mode!=='Stack'&&edge.source?.[0]==='u')continue;
    const hub=type==='tech'||type==='concept';
    if(mode==='Evidence'&&hub || mode==='Stack'&&type!=='tech' || mode==='Ideas'&&type==='tech')continue;
    if((strict||mode==='Evidence')&&['domain','similar','stack','archived'].includes(type))continue;
    if(hide&&/^(Concept:(Databases|Service deployment|Web APIs|Web applications)|Technology:(Docker( Compose)?|GitHub Actions))$/.test(b))continue;
    if(!sets.has(a))continue;
    if(!sets.has(b)){
      if(!hub&&!graph.byId.get(b)?.parent)continue;
      sets.set(b,new Set([b]));
    }
    const x=sets.get(a),y=sets.get(b);
    if(x!==y)for(const id of y){x.add(id);sets.set(id,x);}
    links.push([a,b]);
  }
  const groups=[...new Set(sets.values())].map(s=>nodes.filter(n=>s.has(n.id))).sort((a,b)=>b.length-a.length);
  return {groups,links};
}

export function realities(graph,el,list,sky,choose,parents){
  const title=el('p','','atlas-note'),buttons=el('div','','dna'),results=el('div');
  let [mode,hide,strict,last,omit]=graph.reality||['Ideas',false,false,new Map()];
  const opts=['Ideas','Stack','Evidence','Hide infrastructure','Hide inferred & curated'];
  const controls=opts.map((label,i)=>{
    const b=el('button',label);
    b.onclick=()=>{
      if(i===3)hide=!hide;
      else if(i===4)strict=!strict;
      else mode=label;
      update();
    };
    buttons.append(b);
    return b;
  });
  const pick=el('select'),label='What if? Remove one node';
  pick.setAttribute('aria-label',label);
  const load=()=>{
    pick.replaceChildren(new Option(label+' · Reset',''));
    for(const n of [...graph.roots.filter(n=>n.role&&!n.stub),...mode==='Ideas'?graph.concepts:mode==='Stack'?graph.tech:[]])
      pick.add(new Option(n.name+' · '+(n.role||n.kind),n.id));
    pick.value=omit||'';
    if(pick.selectedIndex<0)pick.selectedIndex=0;
    omit=pick.value;
  };
  pick.onchange=()=>{omit=pick.value;update();};
  list.replaceChildren(el('small','Reality layers · Parallel','atlas-label'),buttons,pick,title,results);
  list.scrollTop=0;
  function update(){
    load();
    const {groups,links}=partition(graph,mode,hide,strict,omit);
    const reach=rows=>rows.reduce((s,r)=>s+r.length*(r.length-1),0);
    const base=omit&&partition(graph,mode,hide,strict).groups;
    const lost=base&&reach(base.map(r=>r.filter(n=>n.id!==omit)))-reach(groups);
    controls.forEach((b,i)=>{
      b.setAttribute('aria-pressed',i===3?hide:i===4?strict:mode===opts[i]);
      b.disabled=i===3?mode==='Evidence':i===4&&mode!=='Ideas';
    });
    title.textContent=(omit?lost+' ordered pairs disconnected · ':'')+groups.length+(groups.length===1?' group':' groups')+' · '+links.length+' links · '+(groups[0]?.length||0)+' in largest group. '+
      (mode==='Evidence'?'Cited relationships, including coursework.':mode==='Stack'?'Shared technologies.':'Direct links and shared ideas.')+
      ' Rings show degree. Select a star to inspect it.';
    results.replaceChildren();
    if(omit){
      const cut=base.flatMap(row=>row.filter(n=>n.id!==omit&&!groups[0]?.includes(n)&&row.some(p=>groups[0]?.includes(p))));
      if(cut.length)results.append(el('p','Separated · '+cut.map(n=>n.name).join(', '),'atlas-note'));
    }
    const stars=[],points=new Map(),arcs=[],adj=new Map();
    for(const [i,row] of groups.entries()){
      const box=el('details','','atlas-why');
      box.append(el('summary',row.length===1?row[0].name:row.length+' stars · '+row[0].name+' + others'));
      const color=i?['#ffb880','#c5a1ff','#f28dcf','#9fffb6'][i%4]:'#77dffd';
      for(const n of row){
        const p={id:n.id,name:n.name,children:[],color,visit:()=>choose(n,true)};
        const button=el('button',n.name,'atlas-more');
        button.onclick=p.visit;
        button.onfocus=button.onpointerenter=()=>sky.focus(p);
        box.append(button);
        stars.push(p);points.set(p.id,p);
      }
      results.append(box);
    }
    // A compact phyllotactic core and outer islands. The angular order
    // is stable inside a component. Preserve the previous screen positions.
    const core=groups[0]?.length||0;
    for(const [i,p] of stars.entries()){
      const inner=i<core,angle=inner?i*2.4:(i-core)*6.283/(stars.length-core);
      const radius=inner?(core===stars.length?.94:.7)*Math.sqrt((i+.4)/core):.79+.19*((i-core)%3)/2;
      p.x=radius*Math.cos(angle);p.y=radius*Math.sin(angle);
      const prior=last.get(p.id);
      if(prior)p.old={u:prior.u,v:prior.v};
    }
    for(const [a,b] of links){
      if(points.has(b)){
        const p=points.get(a),q=points.get(b);
        p.children.push(q);q.children.push(p);arcs.push([p,q]);
        continue;
      }
      if(!adj.has(b))adj.set(b,[]);
      adj.get(b).push(points.get(a));
    }
    for(const [id,parents] of adj){
      if(parents.length<2)continue;
      for(const p of parents)p.children.push(graph.byId.get(id));
      arcs.push(parents);
    }
    if(mode==='Ideas'&&parents){
      const hidden=el('details','','atlas-why'),pairs=[];
      for(const [i,p] of stars.entries())for(const q of stars.slice(i+1)){
        const a=graph.byId.get(p.id),b=graph.byId.get(q.id);
        if(a.group===b.group||p.children.includes(q))continue;
        const common=p.children.filter(h=>q.children.includes(h)&&h.kind==='Concept'&&h.children.length<8);
        const independent=common.filter(h=>!common.some(c=>parents[c.name]===h.name));
        if(independent.length>1)pairs.push([p,q,independent]);
      }
      if(pairs.length){
        hidden.append(el('summary','Hidden connections · '+pairs.length),
          el('p','Across fields, without a direct link in this view. Pick a pair to inspect a shared idea.'));
        for(const [a,b,common] of pairs.sort((a,b)=>b[2].length-a[2].length)){
          const link=el('button',a.name+' + '+b.name+' · '+common.map(h=>h.name).join(', '),'atlas-more');
          link.onclick=()=>choose(common[0],true);
          hidden.append(link);
        }
        results.prepend(hidden);
      }
    }
    last=points;
    graph.reality=[mode,hide,strict,last,omit];
    let start;
    sky.show({...graph,sky:stars,hint:mode+' · '+stars.length+' projects · Select a star',dual(c,w,h,t,hot,hits,light){
      start??=t;
      const f=t?Math.max(0,1-(t-start)*1.5)**3:0;
      c.save();c.translate(w/2,h*.46);
      for(const p of stars){
        const x=p.x*(w*.46),y=p.y*(h*.37);
        p.u=x+((p.old?.u??x)-x)*f;p.v=y+((p.old?.v??y)-y)*f;
        if(!f)p.old=null;
      }
      for(const row of arcs){
        const on=row.includes(hot);
        const mean=k=>row.reduce((s,p)=>s+p[k],0)/row.length;
        const x=mean('u'),y=mean('v');
        c.beginPath();
        for(const p of row){c.moveTo(p.u,p.v);c.lineTo(x,y);}
        c.strokeStyle=on?'#d5ff8e':hot?'#729abb14':'#78c7ff37';c.stroke();
        if(on)light(x,y,13,'#caff7f');
      }
      for(const p of stars){
        const {u:x,v:y,color}=p,r=4+Math.min(13,p.children.length);
        hits.push({x:x+w/2,y:y+h*.46,g:p,r:14});
        light(x,y,r*2.2,color,p===hot?1:.65);
        c.beginPath();c.arc(x,y,r+Math.sin(t*2)*.6,0,6.29);c.strokeStyle=color+'80';c.stroke();
        c.fillStyle=p===hot?'#cbff83':'white';c.fillRect(x-1.5,y-1.5,3,3);
      }
      c.restore();
    }});
  }
  update();
}

// Keep the same endpoints. Explanations always follow the traversal direction.
export function compare(box,g,path,tools,explain,el,journey,parallel){
  const other=parallel(g,path,tools)[1]||[];
  const pair=el('div','','route-pair');
  box.replaceChildren(pair);
  for(const [i,ids] of [path,other].entries()){
    const col=el('div');
    pair.append(col);
    if(!ids.length){col.append(el('p','No separate path in nine hops.'));continue;}
    const name=id=>g.byId.get(id).name;
    const fly=el('button',i?'Detour ↗':'Selected ↗','atlas-more');
    fly.onclick=()=>journey(ids,true);
    col.append(fly,el('strong',name(ids[0])));
    ids.slice(1).forEach((b,j)=>{
      const a=ids[j],edge=g.edges.find(([x,y])=>a===x&&b===y||a===y&&b===x);
      const type=edge[2];
      const signal=type==='concept'?tools.origin(edge.source[0]):
        ({tech:'Technology',domain:'Curated',similar:'Inferred',stack:'Shared dependency',archived:'Historical'})[type]||'Source';
      const label=el('small',signal+' · '+explain(edge,a));
      if(signal==='Source')label.style.color='#cbff83';
      col.append(label,el('strong',name(b)));
    });
  }
}
