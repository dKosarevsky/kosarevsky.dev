import {story,search,clusters} from './atlas-story.js';
import { drawAtlas } from './atlas-view.js';

export function initPanel(host, all, motion, {stats,groups,slice,explain,sky,months}) {
  const $ = s => host.querySelector(s);
  const input = $('input[type=search]'), list = $('.atlas-list'), nav = $('.atlas-nav');
  const range = $('input[type=range]'), play = $('[data-map=play]'), now = $('[data-map=now]');
  const modes = [...host.querySelectorAll('[data-view]')];
  const activity = all.find(n=>n.id==='activity');
  activity.children = all.filter(n=>n.parent);
  for (const n of all) {
    n.color = groups[n.group][1];
    n.search = [n.name,n.id,n.repo,n.language,n.role,n.kind,n.copy,groups[n.group][0],...n.links.flat(),
      n.id === 'kosarevsky.dev' ? 'www.kosarevsky.dev' : ''].join(' ').toLowerCase();
  }
  const trail=new Set(), overview = [], related = [];
  let graph, nodes, roots, byId, topics, month, timer, mode=sky?'sky':'topics';
  let branch, parent, selected, matches, tracing, paused = false;
  let tools, serial=0, arrival, sequence=0, unexpected=false, page=0;
  const signal=$('.atlas-signal');
  $('.atlas-trails').hidden=false;
  async function explore(fn) {
    const ticket=serial;
    try { tools ||= await import('./atlas-explore.js'); }
    catch { signal.textContent='Could not load routes. Try again.'; return; }
    if (ticket===serial) fn(tools);
  }
  const canvas=$('.atlas-closeup');
  const view=drawAtlas(canvas,overview,choose,back,related,explain,semanticZoom);
  const box=$('.atlas-flight');
  let trip,pulse,storyline,fx,optics,layer='',allLinks=false,orbit,flights;
  const intent=$('[data-intent]');
  const routesFor=()=>tools.ranked(graph);
  const find=(a,b)=>tools.route(routesFor(),a,b);
  intent.onchange=()=>{
    stop();
    graph.intent=intent.value;
    if (tracing?.length) return explore(()=>{
      const path=find(tracing[0].id,tracing.at(-1).id);
      if(path.length) return journey(path,false);
      tracing=[];render();signal.textContent='No route here · choose another project or mode.';
    });
    if(matches && input.value) input.oninput();
    else render();
    signal.textContent=({Evidence:'Documented project links only',Engineering:'Prefer shared tools and protocols',Evolution:'Prefer earlier to later repository dates',Meaning:'Prefer shared goals and ideas',Discovery:'Prefer crossings between fields'})[intent.value];
  };
  async function effects(fn) {
    const ticket=serial;
    try { fx ||= await import('./atlas-layers.js'); }
    catch { signal.textContent='Could not load this view. Try again.';return; }
    if(ticket===serial)fn(fx);
  }
  const openSky=()=>mode==='sky' && !selected && !branch && !matches && !tracing;
  function display(space) {
    $('.atlas-layers').hidden=!!trip || !sky;
    if (space) view?.suspend();
    canvas.hidden=space;
    if (!space) sky?.hide();
    $('.atlas-controls').hidden=!!trip;
    $('.atlas-hint').hidden=!!trip;
    box.hidden=!trip;
  }
  function startFlight(reel) { explore(()=>effects(({flight,forks,parallel})=>{
    if(!reel) flights ||= parallel(graph,tracing.map(n=>n.id),tools);
    const field=s=>box.querySelector(s);
    trip=flight(reel||tracing,explain,(a,b)=>related.find(([x,y])=>
      x===a.id && y===b.id || x===b.id && y===a.id),{
      graph,reel,storyline,forks:forks(field('select'),reel?[[]]:flights,graph,ids=>journey(ids,true)),caption:field('strong'),detail:field('p'),pause:field('[data-pause]'),
      next:field('[data-next]'),prev:field('[data-prev]'),refresh:()=>sky.focus(),
    },finishFlight,motion && !paused);
    display(true);
    sky.show(graph,trip);
    if (!host.classList.contains('atlas-wide')) box.scrollIntoView({block:'center',behavior:'instant'});
    field('[data-next]').focus({preventScroll:true});
  }));}
  function finishFlight() {
    trip=null;
    render();
    (list.querySelector('.atlas-fly')||discover).focus({preventScroll:true});
  }
  box.querySelector('[data-exit]').onclick=finishFlight;
  function highlight(n) {
    if (openSky()) sky?.focus(n);
    else view?.highlight(n);
  }
  range.max = String(months.length);
  range.value = range.max;
  $('.atlas-tools').hidden = false;
  $('#atlas-history').hidden = !months.length;
  $('.atlas-time').hidden = !months.length;
  $('label').hidden = false;
  $('.atlas-controls').hidden = !view;
  $('.atlas-stage').hidden = !view;
  function el(tag, text, cls) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  }
  function row(n, reason) {
    const button = el('button', '', 'atlas-row');
    button.type = 'button';
    button.style.setProperty('--hue',n.color);
    button.append(el('span',n.parent ? n.repo : n.also?[n.name,...n.also].join(' / '):n.name),el('small',(n.hub && n.kind && matches ? n.kind : n.children?.length) || (n.kind === 'Repository' ? n.language || 'Code' : n.kind)));
    if (n.portals) button.lastElementChild.textContent=n.children.length+' stars';
    else if (n.stub) button.lastElementChild.textContent='Scaffold';
    else if (n.date || n.type || n.kind==='Person') button.lastElementChild.textContent=n.date || n.type || n.kind;
    else if (n.role && n.role!=='Project') button.lastElementChild.textContent=n.role;
    if (typeof reason === 'string') {
      button.classList.add('atlas-relation');
      button.lastElementChild.textContent = reason;
    }
    if(typeof reason!=='string' && matches && n.name==='AnimaDao')button.lastElementChild.textContent='Dependency analysis'+(n.hub?' · Family':'');
    if(typeof reason!=='string' && matches && n.id==='anima-dao')button.lastElementChild.textContent='Music';
    if(typeof reason!=='string' && n.cuts?.length && n.portals.length===1)button.lastElementChild.textContent='One exit';
    if(typeof reason!=='string' && branch?.tasks?.has(n))button.lastElementChild.textContent=branch.tasks.get(n);
    if(n.arrived && !month) button.firstChild.prepend('New · ');
    button.onclick = () => choose(n,true);
    button.onpointerenter = button.onfocus = () => highlight(n);
    button.onpointerleave = button.onblur = () => highlight(null);
    return button;
  }
  function links(n) {
    const line = el('div','','atlas-links');
    for (const [label,url] of n.links) {
      const a = el('a',label+' ↗');
      a.href = url;
      if (url.startsWith('#')) a.onclick = exitWide;
      else { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      line.append(a);
    }
    return line;
  }
  function unique(items) {
    const seen=new Map();
    return items.filter(n=>{
      if (!n.hub || !n.children || n.kind==='Technology') return true;
      const key=n.children.map(x=>x.id).sort().join('|');
      if (seen.has(key)) {
        const first=seen.get(key);
        (first.also ||= new Set()).add(n.name);
        return false;
      }
      seen.set(key,n);
      return true;
    });
  }
  function connected(n) {
    return related.filter(([a,b])=>a===n.id || b===n.id)
      .map(([a,b])=>byId.get(a===n.id ? b : a));
  }
  function relation(a,b,target=list) {
    const edge = related.find(([x,y])=>x===a.id && y===b.id || x===b.id && y===a.id);
    target.append(row(b,explain(edge,a.id)+(graph.intent==='Evolution'&&b.dates?.[0]?' · '+b.dates[0]:'')));
    const box=el('details','','atlas-why');
    box.append(el('summary','Why connected?'+(edge.both?' ↔':'')));
    box.ontoggle=()=>{
      if (box.open && box.childElementCount===1) explore(({why})=>why(box,edge,byId,el,explain));
    };
    target.append(box);
  }
  let destination='',comparing=false;
  function share(ids) {
    const button=el('button','Copy link');
    button.onclick=async()=>{
      const url=new URL(location.pathname,location.origin);
      url.hash='atlas';
      for (const id of ids) url.searchParams.append('map',id);
      if (month) url.searchParams.set('at',month);
      if(intent.selectedIndex)url.searchParams.set('via',intent.value);
      try { await navigator.clipboard.writeText(url.href); button.textContent='Copied'; }
      catch { window.prompt('Copy this link',url.href); }
    };
    nav.append(button);
  }
  function trace(path) {
    tracing=path.map(id=>byId.get(id));
    storyline=null;
    render(true);
  }
  function renderPaths() {
    if (tracing.length) {
      if (storyline) list.append(el('p',storyline,'atlas-note'));
      if (sky) {
        const fly=el('button','✦ Semantic warp · Fly this route','atlas-fly');
        fly.onclick=()=>startFlight();list.append(fly);
      }
      const ids=tracing.map(n=>n.id);
      share(ids);
      flights=null;

      const compare=el('details','','route-compare');
      compare.append(el('summary','Compare paths'));
      compare.ontoggle=()=>{
        if(!compare.isConnected)return;
        comparing=compare.open;
        if(comparing && compare.childElementCount===1)explore(t=>t.compare(compare,graph,ids,el,(path,mode)=>{
          graph.intent=intent.value=mode;
          trace(path);
          list.querySelector('.route-compare summary').focus({preventScroll:true});
        }));
      };
      list.append(compare);
      compare.open=comparing;
      const options=el('div');
      list.append(options);
      explore(()=>effects(({parallel})=>{
        flights ||= parallel(graph,ids,tools);
        if(graph.intent==='Evolution')options.append(el('p',tools.chronological(byId,ids)?'In creation order · influence unknown':'Thematic detour · dates missing or out of order','atlas-note'));
        if(flights.label)options.append(el('p',flights.label(ids),'atlas-note'));
        for(const other of flights.slice(1)){
          const btn=el('button',flights.label(other)+' · '+(other.slice(1,-1).map(id=>byId.get(id).name).join(' → ')||'Direct link'),'atlas-more');
          btn.onclick=()=>trace(other);
          options.append(btn);
        }
      }));
      list.append(row(selected,'Starting point'+(selected.dates?.[0]?' · '+selected.dates[0]:'')));
      let target=list;
      if(ids.length>5){
        target=el('details','','atlas-steps');
        target.append(el('summary','Via '+(tracing.filter((n,i)=>i&&i<ids.length-1&&n.hub).slice(0,3).map(n=>n.name).join(' → ')||tracing[ids.length>>1].name)+' · Show all '+(ids.length-1)+' hops'));
        list.append(target);
      }
      for (let i=1; i<tracing.length; i++) relation(tracing[i-1],tracing[i],target);
      view?.show(tracing,null,[],null,tracing);
    } else {
      const paths = tools.routesFrom(routesFor(),selected.id);
      const routes = roots.filter(n=>n!==selected && paths.has(n.id) && n.search.includes(destination)).map(n=>paths.get(n.id))
        .sort((a,b)=>a.length-b.length);
      list.append(el('p','Choose a destination from '+selected.name+'.','atlas-note'));
      if (!routes.length) list.append(el('p','No reachable match. Try another name.','atlas-note'));
      for (const path of routes) {
        const button = row(byId.get(path.at(-1)),(path.length-1)+(path.length===2?' link':' links'));
        button.onclick = () => trace(path);
        list.append(button);
      }
      view?.show(routes.map(p=>byId.get(p.at(-1))),null,[],null);
    }
    list.scrollTop=0;
    if (document.activeElement!==input) nav.querySelector('button').focus({preventScroll:true});
  }
  function render(focus = false) {
    serial++;
    orbit=null;
    clearInterval(pulse);
    const choosing=tracing && !tracing.length;
    input.placeholder=choosing?'Find a destination':connecting?'Choose a starting project':'Search projects and ideas';
    input.setAttribute('aria-label',input.placeholder);
    if (!choosing) destination='';
    if (choosing || tracing) input.value=destination;
    else input.value=matches?(matches.query||input.value):'';
    trip=null;
    display(openSky());
    if (tracing?.length) signal.textContent=tracing[0].name+' → '+tracing.at(-1).name;
    else {
      const born=month && graph.systems.filter(h=>h.children.filter(n=>n.dates[0]<month).length<2);
      const active=month && topics.map(t=>[t.name,t.children.reduce((v,n)=>v+(n.dates[2]?.[month]||0),0)]).sort((a,b)=>b[1]-a[1]);
      const chapter=timeline.filter(h=>h.date && h.date<=month).at(-1);
      signal.textContent=month ? (chapter?chapter.name+' · ':'')+ (born.length ? 'New group · '+born.map(h=>h.name).join(' / ') :
        active[0][1] ? 'Most active · '+active[0][0]+' · '+active[0][1]+' commits' : 'GitHub history · '+month)
        : arrival && branch?.name===arrival.system ? arrival.name+' / '+arrival.system :
        openSky() && layer==='Lens'?'Select a crossing in the list or focus a galaxy.':openSky() && graph.dual?'Each beam follows one project. Pick a group.':openSky()?(graph.sky.some(g=>g.cuts)?'Gold arcs mark unique crossings.':'Pick a galaxy.'):'Select a star or zoom into a group';
    }
    if (month && graph.since && month>=graph.since) {
      const delta=graph.changes.filter(r=>r[0]===month);
      signal.textContent+=' · '+delta.filter(r=>r[3]).length+' new links';
    }
    nav.replaceChildren();
    list.replaceChildren();
    const depth = selected || branch || matches;
    if (depth) {
      const b = el('button','← Back');
      b.type = 'button';
      b.onclick = back;
      nav.append(b);
    }
    const title = el('span',selected ? selected.role || selected.kind : matches ? matches.length+' results' : branch?.name || ({sky:(layer||'Living Universe 14.0')+' · '+graph.sky.length+(layer?' groups':' galaxies'),story:'My story',tech:'Technology',topics:'Explore by topic',concepts:'Shared ideas',systems:'Explore ecosystems'})[mode]);
    title.setAttribute('role','status');
    nav.append(title);
    if(!tracing?.length)comparing=false;
    if (tracing) {
      title.textContent = tracing.length ? graph.intent : 'Find a path';
      return renderPaths();
    }
    if (selected) {
      const n = selected;
      share([n.id]);
      const detail = el('div','','atlas-detail');
      detail.style.setProperty('--hue',n.color);
      if (n.preview) {
        const img = el('img');
        img.src = n.preview;
        img.alt = '';
        detail.append(img);
      }
      detail.append(el('h4',n.name),el('small',[n.role,topics[n.group].name,n.language].filter(Boolean).join(' / ')));
      if (n.dates?.[0]) {
        const [born,last] = n.dates;
        detail.append(el('p','Created '+born+(last && (!month || last<=month)?' · Updated '+last:''),'mono'));
      }
      if (['agent-arch','agent-patterns-site'].includes(n.id)) detail.append(el('p','Read online in English or Russian.'));
      const release=n.dates?.[3]?.filter(date=>!month||date<=month).at(-1);
      if (release) detail.append(el('p','Latest release · '+release,'mono'));
      if (n.repo) detail.append(el('p',n.repo,'mono'));
      if (n.stub) detail.append(el('p','Scaffold · excluded from automatic links.'));
      if (n.copy) detail.append(el('p',n.copy));
      detail.append(links(n));
      list.append(detail);
      if (n.role) {
        const inspect=el('button','◎ Explore system','atlas-fly atlas-inspect');
        inspect.onclick=()=>explore(()=>effects(f=>{
          orbit=f.system({graph,n,el,list,nav,view,tools,row,choose,close:()=>render(true)});
        }));
        list.append(inspect);
        const dna=el('details','','atlas-dna');
        dna.append(el('summary','Knowledge DNA · Compare'));
        dna.ontoggle=()=>{if(dna.open && dna.childElementCount===1) effects(f=>f.dna(dna,graph,n,el,choose,explain,journey));};
        list.append(dna);
      }
      const peers = unique(connected(n));
      const memberships=graph.systems.filter(h=>h.children.includes(n));
      if (memberships.length>1) list.append(el('p','Member of '+memberships.map(h=>h.name).join(' · '),'atlas-note'));
      if (peers.length) {
        const path = el('button','Find a path ↗','atlas-path');
        path.type = 'button';
        path.onclick = () => explore(()=>{ tracing=[]; unexpected=false; render(); });
        nav.replaceChild(path,title);
        list.append(el('small','Connections · '+peers.length,'atlas-label'));
        for (const peer of peers) relation(n,peer);
        if (peers.some(p=>!p.hub)) list.append(el('p','Scores rank links by evidence strength. They are not probabilities.','atlas-note'));
      }
      for (const hub of graph.systems.filter(h=>h.children.includes(n) &&
          !peers.some(p=>p.hub && p.children.length===h.children.length && p.children.every(x=>h.children.includes(x))))) {
        const button = el('button',hub.name+' ecosystem ↗','atlas-more');
        button.onclick = () => { setMode('systems'); choose(hub,true); };
        list.append(button);
      }
      if (n.repo && n.role && graph.digest) {
        const box=el('details','','atlas-why atlas-sources');
        box.append(el('summary','Source signals'));
        box.ontoggle=()=>{if (box.open && box.childElementCount===1)
          explore(({signals})=>signals(box,el,n,graph.digest));};
        list.append(box);
      }
      const all = el('button','Browse '+topics[n.group].name,'atlas-more');
      all.onclick = () => { setMode('topics'); choose(topics[n.group],true); };
      list.append(all);
    } else {
      if (openSky() && layer) {
        if(layer==='Lens')optics.lens(graph,list,el,sky,journey,tools,explain,fx.parallel,fx.excerpt);
        fx.legend(graph,el,list,sky,choose,explore);
        if (layer==='Evolution') fx.compare(list,graph,month,months,slice,el);
      }
      if(openSky()&&!month&&roots.some(n=>n.arrived)){
        const newStars=el('button','New this month · Explore arrivals','atlas-more');
        newStars.onclick=recent;
        list.append(newStars);
      }
      if (matches?.note) list.append(el('p',matches.note,'atlas-note'));
      if (matches?.walk?.length) {
        const btn=el('button','Trace · '+matches.walk.map(id=>byId.get(id).name).join(' → '),'atlas-more');
        btn.onclick=()=>journey(matches.walk,false,matches.note);
        list.append(btn);
      }
      if (branch?.kind==='Concept' && !matches) {
        list.append(el('small',({d:'Domain',c:'Concept',a:'Algorithm',r:'Architecture',p:'Protocol',f:'Format',v:'Activity',b:'Artifact',m:'Mechanic',t:'Technology'})[branch.facet]||'Concept','atlas-label'));
        const box=el('details','','atlas-why atlas-evolution');
        box.append(el('summary','Idea evolution · '+branch.children.length+' projects'));
        box.ontoggle=()=>{
          if (!box.open) {clearInterval(pulse);highlight(null);return;}
          if (box.childElementCount===1) explore(()=>effects(({evolution})=>evolution(tools,box,graph,branch,el,row,highlight,step=>{
            stop();
            if (step() && motion && !paused) pulse=setInterval(()=>{if(!step()) clearInterval(pulse);},1450);
          },month)));
        };
        list.append(box);
      }
      if (branch?.portals && !matches && !layer) share([branch.id]);
      if (branch === activity && !matches) list.append(el('p',activity.copy,'atlas-note'),links(activity));
      if (branch?.date) {
        const jump=el('button','Show '+branch.date+' on the timeline ↗','atlas-more');
        jump.onclick=()=>{mode='sky'; range.value=months.indexOf(branch.date); seek();};
        list.append(el('p','First indexed repository in this chapter · '+branch.children[0].name,'atlas-note'),jump);
      }
      if (branch?.also) list.append(el('p','Same projects · '+[...branch.also].join(' / '),'atlas-note'));
      if (branch?.alias || branch?.family) list.append(el('p','Also grouped under '+(branch.alias||branch.family.name),'atlas-note'));
      if (branch?.type) list.append(el('p',branch.type+' · '+branch.children.length+' projects','atlas-note'));
      if (branch?.portals?.length && !matches) {
        const links=el('details','','atlas-portals');
        list.append(links);
        explore(({destinations})=>{
        const routes=graph.all?branch.portals:destinations(graph,branch.portals);
        links.append(el('summary','✧ Wormholes · '+routes.length+' / '+branch.portals.length));
        if(routes.length<branch.portals.length)links.append(el('p','All links shows other priorities.'));
        for (const [target,choices,strength] of routes) {
          const [best,...others]=choices;
          const btn=row(target,(branch.cuts?.includes(target)?'Only crossing · ':'')+best.label+' ↗');
          btn.onclick=()=>journey(best.path,true);
          links.append(btn);

          const more=el('details','','atlas-why');
          more.append(el('summary','Why this route?'+(others.length?' · '+others.length+' more':'')),
            el('p',best.path.map(id=>byId.get(id).name).join(' → ')),
            el('p',['Primary','On focus','Filter'][best.tier]+' · evidence '+best.score+' · bridge '+Math.round(strength*100)));
          for (const {label,path} of others) {
            const alt=el('button',label,'atlas-more');
            alt.onclick=()=>journey(path,true);
            more.append(alt);
          }
          links.append(more);
        }
        });
      }
      if (!branch && !matches && mode==='story') list.append(el('p','Chapters begin with the earliest dated repository in each field.','atlas-note'));
      if (branch?.clusters?.length && !matches) {
        if(branch.id==='Sky:Engineering'){
          const more=el('details','','atlas-portals');
          more.append(el('summary','Group by tool'));
          for(const h of graph.tech){
            const children=h.children.filter(n=>branch.children.includes(n));
            if(children.length>1)more.append(row({...h,children,parentGalaxy:branch}));
          }
          list.append(more);
        }
        list.append(el('small',branch.id==='Sky:Engineering'?'Group by task':'Constellations · Zoom into a theme','atlas-label'));
      }
      const items = visibleItems();
      if (mode!=='sky' && overview.length>12 && items!==overview && !matches && !branch) {
        const more=el('button','More '+(mode==='concepts'?'concepts':'groups')+'  '+(page+1)+' / '+Math.ceil(overview.length/12)+' →','atlas-more');
        more.onclick=()=>{ page=(page+1)%Math.ceil(overview.length/12); render(); list.firstChild.focus({preventScroll:true}); };
        list.append(more);
      }
      if (month && items===overview) {
        const fresh = nodes.filter(n=>n.fresh && !n.stub);
        list.append(el('p',fresh.map(n=>(n.dates[3]?.includes(month)?'Released · ':n.dates[0]===month?'New · ':'Updated · ')+n.name+(n.dates[2]?.[month]?' ('+n.dates[2][month]+')':'')).join('  /  '),'atlas-note'));
      }
      if (!items.length) list.append(el('p',matches?'No matches. Try a topic, language or domain.':'No groups in this month. Try Topics.','atlas-note'));
      list.append(...items.map(row));
      if (branch?.clusters?.length && !matches) {
        list.append(el('small','All stars','atlas-label'),...branch.children.map(row));
      }
      if (branch?.guests?.length && branch.kind==='Ecosystem' && !matches) {
        list.append(el('small','Shared with other galaxies','atlas-label'),...branch.guests.map(row));
      }
    }
    list.scrollTop = 0;
    if (openSky()) sky.show(graph);
    else if(!selected && matches?.walk?.length){
      const path=matches.walk.map(id=>byId.get(id));
      view?.show(path,null,[],null,path);
    }
    else view?.show(visibleItems(),selected,selected ? unique(connected(selected)) : [],branch);
    if (focus) (nav.querySelector('button') || input).focus({preventScroll:true});
  }
  function visibleItems() {
    if (matches) return matches;
    if (!branch) {
      if (mode==='sky' || overview.length<=12) return overview;
      const size=Math.ceil(overview.length/Math.ceil(overview.length/12));
      return overview.slice(page*size,(page+1)*size);
    }
    if (branch.clusters?.length) return [...branch.clusters,...branch.children.filter(n=>!branch.clusters.some(c=>c.children.includes(n)))];
    if (branch.kind==='Field') return unique(branch.children);
    if (!branch.systems?.length) return branch.children;
    return [...branch.systems,...branch.children.filter(n=>!branch.systems.some(h=>h.children.includes(n)))];
  }
  function semanticZoom(inward,hot) {
    if(orbit) {orbit.zoom(inward,hot);return true;}
    if (tracing) return false;
    if (!inward && (branch || selected || matches)) { back(); return true; }
    if (!inward) return false;
    if (selected) {
      const inspect=list.querySelector('.atlas-inspect');
      if(inspect){inspect.click();return true;}
      const box=list.querySelector('details');
      if (!box || box.open) return false;
      box.open=true;
      list.scrollTop=box.getBoundingClientRect().top-list.getBoundingClientRect().top+list.scrollTop-58;
    } else {
      const item=hot || visibleItems()[0];
      if (!item) return false;
      choose(item);
    }
    return true;
  }
  function choose(n,focus = false) {
    stop();
    if (!n) return back();
    if(n.visit)return n.visit();
    if (tracing && !tracing.length && n!==selected) {
      const path = find(selected.id,n.id);
      if (path.length) return trace(path);
      signal.textContent='No path with this priority.';return;
    }
    tracing=null; unexpected=false; storyline=null;
    if (n.children) {
      input.value = '';
      matches = selected = null;
      parent=branch?.systems?.includes(n) || branch?.clusters?.includes(n) || branch?.kind==='Field' && branch.children.includes(n) ? branch : null;
      if (!parent && mode!=='sky' && mode!=='story' && n.kind) {
        mode = ({Ecosystem:'systems',Concept:'concepts',Technology:'tech',Person:'story',Milestone:'story',Institution:'story'})[n.kind]||mode;
        updateMode();
      }
      if(n.parentGalaxy)parent=n.parentGalaxy;
      clusters(n,graph);
      branch = n;
    } else {
      if(n.role)trail.add(n.id);
      selected = n;
      if (connecting) {
        connecting=false;
        return explore(()=>{tracing=[];matches=null;input.value='';render();input.focus({preventScroll:true});});
      }
      if (!matches || !matches.includes(n)) {
        input.value = '';
        matches = null;
        if (!branch?.children.includes(n)) {
          parent=null;
          branch = n.parent ? activity : overview.find(h=>h.children.includes(n));
        }
      }
    }
    render(focus);
  }
  function back() {
    stop();
    if (trip) return finishFlight();
    if(orbit)return orbit.zoom(false);
    connecting=false;
    if (tracing) {
      if (unexpected) { unexpected=false; tracing=selected=null; }
      else tracing=tracing.length ? [] : null;
    }
    else if (selected) selected = null;
    else if (matches) { input.value = ''; matches = null; }
    else if (branch === activity) branch = topics[7];
    else { branch=parent; parent=null; }
    render(true);
  }
  function reset() {
    input.value = '';
    tracing = selected = matches = branch = parent = storyline = null;
    page=0; unexpected=connecting=false;
    view?.reset();
    render();
  }
  input.oninput = () => {
    stop();
    const q = input.value.trim().toLowerCase();
    if (tracing && !tracing.length) {
      destination=q;
      render();
      return;
    }
    tracing = selected = branch = parent = null; unexpected=false;
    matches=connecting?roots.filter(n=>n.role && n.search.includes(q) && connected(n).length):q?unique(search(nodes,graph,q)):null;
    if (matches) matches.query=input.value;
    render();
    if (matches && !connecting && (!matches.length || /connect|between|relat|link|from|journey|reach| to /.test(q))) explore(({ask})=>{
      const {items,walk,note}=ask(graph,q);
      if(note) matches=[];
      matches=unique([...new Set([...matches,...items])]);
      matches.query=input.value;
      matches.walk=walk;matches.note=note;
      render();
    });
  };
  input.onkeydown = e => {
    if (e.key==='Enter' && tracing && !tracing.length) {e.preventDefault();list.querySelector('button')?.click();return;}
    if (e.key === 'Enter' && matches?.length) { e.preventDefault(); choose(matches[0],true); }
    if (e.key === 'ArrowDown') { e.preventDefault(); list.querySelector('button')?.focus(); }
  };
  const control = name => $('[data-map="'+name+'"]');
  let connecting=false;
  function journey(path,fly,summary) {
    storyline=summary;
    stop();
    tracing=path.map(id=>byId.get(id));
    selected=tracing[0]; unexpected=true;
    signal.textContent=selected.name+' → '+tracing.at(-1).name;
    render(true);
    if (fly && sky) startFlight();
  }
  const discover = control('discover');
  discover.onclick=()=>{
    stop();
    const kind=$('#atlas-route').value;
    if(kind==='cinema' && sky){
      const reel=graph.story.filter(h=>h.date);
      if(reel.length>1)return startFlight(reel);
      signal.textContent='Too few chapters. Try Present.';
      return;
    }
    if (kind==='history') {
      if (!play.disabled) play.click();
      else setMode('story');
      return;
    }
    if (kind==='connect') {
      if (selected && !tracing && !selected.hub) {
        return explore(()=>{tracing=[];unexpected=false;render();input.focus({preventScroll:true});});
      }
      setMode('topics');
      matches=roots.filter(n=>n.role && connected(n).length);
      connecting=true;
      render();
      signal.textContent='Choose a starting project, then a destination.';
      input.focus({preventScroll:true});
      return;
    }
    connecting=false;
    explore(tools=>{
      if(kind==='director') return effects(f=>{
        const origin=tracing?.at(-1)||selected||matches?.find(n=>n.role)||branch;
        const path=f.direct(graph,origin,sequence++,tools);
        if(path.length)journey(path,true,'Director · '+[...new Set(path.map(id=>byId.get(id)).map(n=>n.hub?n.name:groups[n.group][0]))].join(' → '));
        else signal.textContent='No tour from here. Try Meaning or another star.';
      });
      const guide=tools.expedition(graph,kind);
      if (guide) {
        if (guide.path.length) return journey(guide.path,true,guide.story);
        signal.textContent='No route here. Try Meaning at Present.';
        return;
      }
      if (kind==='book') {
        const path=find('agent-arch','albumentations-team/AlbumentationsX');
        if (path.length) return journey(path,true);
        signal.textContent='This route is available at Present.';
        return;
      }
      const ai=kind==='ai';
      const path=tools.unexpected(graph,kind==='surprise'?Math.floor(Math.random()*roots.length):sequence++,ai||unexpected?null:selected,ai);
      if (!path.length) {
        signal.textContent='No cross-project route here. Try another star.';
        return;
      }
      journey(path,kind==='surprise');
    });
  };
  control('out').onclick = () => openSky()?setMode('topics'):view.zoom(.8);
  control('in').onclick = () => openSky()?choose(sky.current()):view.zoom(1.25);
  function stop() {
    clearInterval(timer);
    clearInterval(pulse);
    timer = null;
    play.textContent = month ? '▷ Continue' : '▷ Replay my journey';
  }
  function setMode(next) {
    if (arrival) {
      arrival=null;
      host.style.removeProperty('--signal');
      view?.tint();
    }
    mode = next;
    updateMode();
    reset();
  }
  function updateMode() {
    page=0;
    for (const button of modes) button.setAttribute('aria-pressed',button.dataset.view===mode);
    const items=mode==='concepts' && graph.folders.length?graph.folders:graph[mode];
    overview.splice(0,overview.length,...items.filter(h=>h.children.length));
  }
  let timeline;
  function seek() {
    month = months[range.valueAsNumber];
    now.textContent = month || 'Present';
    now.setAttribute('aria-label',month ? 'Return to present from '+month : 'Present');
    range.setAttribute('aria-valuetext',now.textContent);
    const prior=graph;
    graph=slice(month,fx?.project,layer);
    if(graph.dual&&prior?.month!==month)graph.reality=prior?.reality;
    graph.trail=trail;graph.all=allLinks;graph.intent=intent.value;graph.month=month;
    for(const b of host.querySelectorAll('[data-layer]')) b.setAttribute('aria-pressed',b.dataset.layer===layer);
    if (timer && prior && +range.value) {
      if(layer==='Evolution')graph.growth=fx.spread(prior,graph);
      graph.newHomes=new Set(graph.sky.filter(g=>!prior.sky.some(h=>h.id===g.id)).map(g=>g.id));
      graph.newArcs=new Set(graph.bridges.map(b=>b[5]).filter(k=>!prior.bridges.some(b=>b[5]===k)));
    }
    graph.story=story(graph);
    timeline ||= graph.story;
    ({nodes,roots,byId,topics}=graph);
    for (const n of nodes) n.fresh = !!month && (n.dates.includes(month) || n.dates[3]?.includes(month) || !!n.dates[2]?.[month]);
    if (month) for (const topic of topics) topic.children.sort((a,b)=>a.dates[0].localeCompare(b.dates[0]));
    related.splice(0,related.length,...graph.edges);
    stats(graph,month);
    setMode(mode);
    if(graph.growth)signal.textContent='Timeline · '+graph.growth;
    if (graph.newArcs?.size) signal.textContent+=' · '+graph.newArcs.size+' new wormholes';
    if (!timer || !month) stop();
  }
  for (const b of host.querySelectorAll('[data-layer]')) b.onclick=()=>effects(()=>{
    const show=()=>{stop();layer=b.dataset.layer;mode='sky';seek();};
    if(b.dataset.layer==='Lens')return explore(async()=>{
      const id=serial;
      try{optics ||= await import('./observatory.js');}
      catch{signal.textContent='Lens unavailable. Try again.';return;}
      if(id===serial)show();
    });
    show();
  });
  function recent(){
    matches=roots.filter(n=>n.arrived);
    render(true);
  }
  control('trail').onclick=()=>{
    stop();reset();
    matches=[...trail].reverse().map(id=>byId.get(id)).filter(Boolean);
    matches.note='Projects visited on this page · visible at '+now.textContent;
    render(true);
  };
  control('all').onclick=()=>{
    allLinks=!allLinks;
    control('all').setAttribute('aria-pressed',allLinks);
    graph.all=allLinks;stop();if(branch?.portals)render();else setMode('sky');
  };
  for (const button of modes) button.onclick = () => { stop(); setMode(button.dataset.view); };
  range.oninput = () => { stop(); seek(); };
  control('home').onclick = now.onclick = () => {
    stop(); intent.value='Meaning';layer='';allLinks=false;control('all').setAttribute('aria-pressed',false);mode=sky?'sky':'topics'; range.value=range.max; seek();
  };
  play.onclick = () => {
    if (timer) return stop();
    mode=sky?'sky':'topics';
    if (!month) range.value='0';
    play.textContent='Ⅱ Pause journey';
    timer=setInterval(()=>{
      range.stepUp();
      seek();
    },Math.max(500,Math.round(40000/months.length)));
    seek();
  };
  if ('IntersectionObserver' in window) new IntersectionObserver(entries=>{
    if (!entries.at(-1).isIntersecting) stop();
  }).observe(host);
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) stop(); });
  input.onfocus = stop;
  for (const c of host.querySelectorAll('canvas')) c.addEventListener('pointerdown',stop);
  function setMotion(on) {
    motion = on;
    const enabled = motion && !paused;
    control('motion').textContent = enabled ? 'Ⅱ' : '▷';
    control('motion').setAttribute('aria-label',enabled ? 'Pause map' : motion ? 'Resume map' : 'Enable motion in the site footer');
    control('motion').disabled = !motion;
    play.disabled = !enabled;
    play.title = enabled ? 'Follow my GitHub history' : 'Enable motion or use the slider';
    if (!enabled) stop();
    view?.setMotion(enabled);
    sky?.setMotion(enabled);
    trip?.setMotion(enabled);
  }
  control('motion').onclick = () => { paused = !paused; setMotion(motion); };
  function exitWide() {
    host.classList.remove('atlas-wide');
    control('expand').setAttribute('aria-label','Expand map');
    control('expand').textContent = '⛶';
  }
  control('expand').onclick = () => {
    if (host.classList.contains('atlas-wide')) return exitWide();
    host.classList.add('atlas-wide');
    control('expand').setAttribute('aria-label','Collapse map');
    control('expand').textContent = '×';
  };
  document.addEventListener('keydown', e => {
    const wide = host.classList.contains('atlas-wide');
    if (e.key === 'Escape' && (wide || host.contains(document.activeElement))) {
      e.preventDefault();
      if (trip) finishFlight();
      else if (wide) exitWide();
      else back();
    }
    if (wide && e.key === 'Tab') {
      const focusable = [...host.querySelectorAll('canvas,button:enabled,input,select,a,summary')].filter(el=>el.getClientRects().length);
      if (e.shiftKey && document.activeElement === focusable[0]) { e.preventDefault(); focusable.at(-1).focus(); }
      else if (!e.shiftKey && document.activeElement === focusable.at(-1)) { e.preventDefault(); focusable[0].focus(); }
    }
  });
  seek();
  setMotion(motion);
  return {setMotion,open(action,world) {
    if(action==='recent')return recent();
    if(action==='intent')return intent.onchange();
    if (action==='stop') {
      control('home').onclick();
      const item=byId.get(world);
      if(item) choose(item);
      return item;
    }
    if (action==='link') {
      control('home').onclick();
      const q=new URLSearchParams(location.search), ids=q.getAll('map');
      if([...intent.options].some(o=>o.value===q.get('via')))graph.intent=intent.value=q.get('via');
      const i=months.indexOf(q.get('at'));
      if (i>=0) { range.value=i; seek(); }
      const single=graph.sky.find(h=>h.id===ids[0]) || byId.get(ids[0]);
      if (ids.length===1 && single) return choose(single);
      return explore(({validWalk})=>{
        if (validWalk(related,ids)) journey(ids,false);
        else signal.textContent='This route is no longer available. Choose a galaxy to explore.';
      });
    }
    if (action==='select') {
      if(world?.visit)return world.visit();
      const item=graph.sky.find(h=>h.id===world?.id);
      if(item) {
        const focused=document.activeElement.matches('canvas');
        choose(item,!focused);
        if(focused)canvas.focus({preventScroll:true});
      }
      return;
    }
    if (action==='range') return range.oninput();
    if (action==='search') return input.oninput();
    if (action==='button') return world.onclick();
    if (action!=='arrival') return;
    stop(); range.value=range.max; mode='systems'; seek();
    arrival=world;
    const hub=graph.systems.find(h=>h.name===world.system);
    if (!hub) return;
    host.style.setProperty('--signal',world.color);
    hub.color=world.color;
    view?.tint(world.color);
    choose(hub);
  }};
}
