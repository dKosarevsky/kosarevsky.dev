// An explicit Lens visit is the only entry point. Render on the map's existing
// clock so visibility, pause, keyboard focus and reduced motion stay in sync.
export function lens(graph,list,el,sky,journey,tools,explain,parallel,excerpt){
  const {byId,month}=graph;
  const rows=[];
  const menu=el('select'),summary=el('p','','atlas-note'),facts=el('div','','atlas-why');
  const fly=el('button','Fly through portal →','atlas-fly');
  menu.setAttribute('aria-label','Inspect a wormhole');
  menu.style.cssText='width:100%;padding:12px 6px;background:#0c171f;border:1px solid #507078;color:#aceaff;border-radius:8px';
  for(const a of graph.sky){
    for(const [b,choices] of graph.all?a.portals:tools.destinations(graph,a.portals)){
      if(a.id>b.id)continue;
      for(const r of choices){
        const change=!month&&graph.shifts?.find(([u,v])=>u===a.id&&v===b.id);
        const item={a,b,r,change};
        rows.push(item);
        menu.add(new Option((change?'✦ ':'')+a.name+' ↔ '+b.name+' / '+r.label));
      }
    }
  }
  graph.optic=graph.gate=graph.inside=null;
  if(!rows.length){
    list.append(el('p','No crossings here. Try Meaning at Present.','atlas-note'));
    return;
  }
  list.append(el('small',rows.length+' routes · '+(graph.all?'All links':graph.intent),'atlas-label'),menu,summary,fly,facts);
  const compareBox=el('div'),compareButton=el('button','Compare routes · same destination','atlas-more');
  fly.after(compareButton,compareBox);
  compareButton.onclick=async()=>{
    try{
      const {compare}=await import('./realities.js');
      if(compareBox.isConnected)compare(compareBox,graph,current.r.path,tools,explain,el,journey,parallel);
    }catch{compareButton.textContent='Unable to compare. Retry';}
  };
  let current,focus;
  const pack=tools.sources(graph.digest).catch(()=>null);
  function inspect(item){
    if(!item||item===current)return;
    current=item;
    compareBox.replaceChildren();
    menu.selectedIndex=rows.indexOf(item);
    const {a,b,r,change}=item;
    const members=r.path.map(id=>byId.get(id)),first=members[0],last=members.at(-1);
    const direct=members.length===2;
    const edge=direct&&graph.edges.find(([x,y])=>x===first.id&&y===last.id||y===first.id&&x===last.id);
    const reason=direct?explain(edge,first.id):members[1].name;
    item.text=[first.name,reason,last.name];
    summary.textContent=item.text.join(' → ');
    fly.onclick=()=>journey(r.path,true,summary.textContent);
    facts.replaceChildren(el('small',direct?edge[2]==='domain'?'Author recommendation':edge[2]==='similar'?'Text similarity':'Documented relationship':r.tier===2?'Shared infrastructure or format':'Shared idea'));
    if(!direct){
      const skip=el('button','What if? Exclude '+reason,'atlas-more');
      skip.onclick=()=>{
        const edges=tools.ranked(graph,graph.edges.filter(([a,b])=>b!==members[1].id));
        const ids=tools.route(edges,first.id,last.id);
        if(ids.length)journey(ids,true,'Without '+reason);
        else skip.textContent='No remaining route in this mode';
      };
      facts.append(skip);
    }
    if(change)facts.append(el('p',change[4]+' · '+(change[2]?change[2]+' → ':'New crossing · ')+change[3]));
    if(!direct){
      const seen=members[1].children.filter(n=>n.dates?.[0]).sort((x,y)=>x.dates[0].localeCompare(y.dates[0]));
      if(seen.length)facts.append(el('p','Repository timeline · '+seen.map(n=>n.dates[0]+' '+n.name).join(' → ')));
    }
    pack.then(data=>{
      if(current!==item||!facts.isConnected)return;
      if(!data){facts.append(el('p','Could not load evidence.'));return;}
      for(const n of [first,last]){
        facts.append(el('p',n.name+' · '+(n.copy||n.role||n.kind)));
        if(direct){
          if(edge[0]===n.id && data.revisions[n.id] && data.proofs && !['similar','domain','archived','stack'].includes(edge[2]))
            {tools.cite(facts,el,n,data,edge[4],edge[5]);excerpt(facts,el,n,data,{file:edge[4],line:edge[5]});}
        }else{
          const hit=data.detail.features[n.id]?.[reason];
          const e=graph.edges.find(([x,y])=>x===n.id&&y===members[1].id);
          const role=reason==='Service deployment'?'Infrastructure':reason==='Databases'&&hit?.[2]==='Example'?'Example':hit?.[2];
          facts.append(el('small',[role,tools.origin(e.source[0])].filter(Boolean).join(' · ')));
          if(hit){
            tools.cite(facts,el,n,data,...hit);
            excerpt(facts,el,n,data,{file:hit[0],line:hit[1]});
          }
        }
      }
    });
  }
  // Compare actual source operations separately from graph links.
  pack.then(data=>{
    if(!facts.isConnected||!data||month)return;
    const cases=data.detail.flows?.filter(([a,b])=>byId.has(a)&&byId.has(b));
    if(!cases?.length)return;
    const compare=el('details','','atlas-why');
    compare.append(el('summary','Compare inputs and outputs · '+cases.length),
      el('p','Matching format or HTTP method and path. Check the schema and endpoint before assuming compatibility.'));
    for(const [a,b,label,f,i,g,j,level] of cases){
      compare.append(el('p',(level||'Format only')+' · '+label+' → '+label.replace('Write ','Read ').replace('Call ','Serve ')));
      tools.cite(compare,el,byId.get(a),data,f,i);
      tools.cite(compare,el,byId.get(b),data,g,j);
    }
    facts.after(compare);
  });
  inspect(rows.find(r=>r.change)||rows[0]);
  menu.onchange=()=>{inspect(rows[menu.selectedIndex]);sky.focus();};
  let active;
  graph.inside=(x,y)=>active&&Math.hypot(x-active.x,y-active.y)<=active.r;
  graph.gate=()=>fly.click();
  graph.optic=(c,positions,hot,t,light,layers,w,h)=>{
    if(hot!==focus){
      focus=hot;
      if(hot)inspect(rows.find(({a,b})=>a===hot||b===hot));
    }
    const {a,b,text}=current,p=positions.get(a),q=positions.get(b);
    const x=w/2,y=h*.46,r=Math.min(105,w*.218,h*.185);
    active={x,y,r};
    c.save();
    c.fillStyle='#020714ba';c.fillRect(0,0,w,h);
    for(const [i,g] of [p,q].entries()){
      const tint=g.g.color,s=i?1:-1;
      const u=g.x,v=g.y;
      c.beginPath();c.moveTo(u,v);
      c.quadraticCurveTo(x+s*r*1.2,y-s*r*1.5,x,y);
      c.strokeStyle=tint;c.lineWidth=1.2;c.stroke();
      light(u,v,22,tint);
    }
    c.translate(x,y);
    light(0,0,r*1.95,b.color,.65);
    c.save();c.beginPath();c.arc(0,0,r,0,7);c.clip();
    c.fillStyle='#030714';c.fill();
    c.rotate(t*.14);
    const galaxy=layers.get(b.id);
    if(galaxy)c.drawImage(galaxy,-1.3*r,-1.3*r,2.6*r,2.6*r);
    for(let i=0;i<115;i++){
      const d=r*((i*.619+t*.16)%1),v=i*2.4+t*.18;
      c.fillStyle=i%4?b.color:'#fff';
      c.fillRect(Math.cos(v)*d,Math.sin(v)*d,1.4,1.4);
    }
    c.restore();
    const rim=c.createRadialGradient(0,0,.6*r,0,0,r);
    rim.addColorStop(0,b.color+'00');rim.addColorStop(.9,b.color+'38');rim.addColorStop(1,'#ffffffaa');
    c.fillStyle=rim;c.beginPath();c.arc(0,0,r,0,7);c.fill();
    for(let i=0;i<5;i++){
      const start=i*1.3+t*(i%2?.42:-.3);
      c.beginPath();c.arc(0,0,r+3+i*3,start,start+(i?1.6:6.3));
      c.strokeStyle=i%2?a.color:b.color;c.lineWidth=i===1?2:1;c.stroke();
    }
    c.textAlign='center';c.textBaseline='middle';
    c.font='bold 11px system-ui';c.fillStyle='white';
    c.fillText('FLY  ↗',0,r*.52);
    text.forEach((s,i)=>{
      const yy=[-r-36,0,r+36][i];
      c.font=(i===1?'bold 16':'13')+'px system-ui';
      const width=Math.min(w-24,c.measureText(s).width+24);
      c.fillStyle='#040916ee';c.beginPath();c.roundRect(-width/2,yy-14,width,28,10);c.fill();
      c.fillStyle=[a.color,'#fff',b.color][i];c.fillText(s,0,yy,width-14);
    });
    c.restore();
  };
}
