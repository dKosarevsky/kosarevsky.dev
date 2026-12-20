import { groups, makeAtlas, snapshot, explain, route, routesFrom } from './atlas-data.js';
import { drawAtlas } from './atlas-view.js';

export function initAtlas(host, projects, motion) {
  const $ = s => host.querySelector(s);
  const input = $('input[type=search]'), list = $('.atlas-list'), nav = $('.atlas-nav');
  const all = makeAtlas(projects);
  const months = [...new Set(all.flatMap(n=>n.dates || []).filter(Boolean))].sort();
  const range = $('input[type=range]'), play = $('[data-map=play]'), now = $('[data-map=now]');
  const modes = [...host.querySelectorAll('[data-view]')];
  const activity = all.find(n=>n.id==='activity');
  activity.children = all.filter(n=>n.parent);
  for (const n of all) {
    n.color = groups[n.group][1];
    n.search = [n.name,n.id,n.repo,n.language,n.kind,n.copy,groups[n.group][0],...n.links.flat(),
      n.id === 'kosarevsky.dev' ? 'www.kosarevsky.dev' : ''].join(' ').toLowerCase();
  }
  const overview = [], related = [];
  let graph, nodes, roots, byId, topics, month, timer, mode='topics';
  let branch, selected, matches, tracing, paused = false;
  const view = drawAtlas($('canvas'), overview, choose, back, related, explain);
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
    button.append(el('span',n.parent ? n.repo : n.name),el('small',(n.hub && n.kind && matches ? n.kind : n.children?.length) || (n.kind === 'Repository' ? n.language || 'Code' : n.kind)));
    if (typeof reason === 'string') {
      button.classList.add('atlas-relation');
      button.lastElementChild.textContent = reason;
    }
    button.onclick = () => choose(n,true);
    button.onpointerenter = button.onfocus = () => view?.highlight(n);
    button.onpointerleave = button.onblur = () => view?.highlight(null);
    return button;
  }
  function links(n) {
    const line = el('div','','atlas-links');
    for (const [label,url] of n.links) {
      const a = el('a',label+' ↗');
      a.href = url;
      if (url.startsWith('#')) a.onclick = () => {
        exitWide();
        if (!document.querySelector(url)) document.querySelector('button[data-filter="all"]').click();
      };
      else { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      line.append(a);
    }
    return line;
  }
  function connected(n) {
    return related.filter(([a,b])=>a===n.id || b===n.id)
      .map(([a,b])=>byId.get(a===n.id ? b : a));
  }
  function relation(a,b) {
    const edge = related.find(([x,y])=>x===a.id && y===b.id || x===b.id && y===a.id);
    const [source,target,kind,weight,file,line,left,right] = edge;
    list.append(row(b,explain(edge,a.id)));
    if (kind==='concept') return;
    function evidence(id,path,number,label) {
      const detail = el(number?'a':'span',label,'atlas-evidence');
      if (number) {
        detail.href = 'https://github.com/'+byId.get(id).repo+'/blob/HEAD/'+path+'#L'+number;
        detail.target = '_blank';
        detail.rel = 'noopener noreferrer';
        detail.textContent += ' L'+number+' ↗';
      }
      list.append(detail);
    }
    const score = weight+'/100 · ';
    if (kind==='stack') {
      evidence(source,line,left,score+byId.get(source).name);
      evidence(target,line,right,byId.get(target).name);
    } else {
      const label = kind==='similar' ? 'E5 similarity' : line ? file.split('/').at(-1) : 'Curated';
      evidence(source,file,line,score+label);
    }
  }
  function renderPaths() {
    if (tracing.length) {
      list.append(row(selected,'Starting point'));
      for (let i=1; i<tracing.length; i++) relation(tracing[i-1],tracing[i]);
      view?.show(tracing,null,[],null,tracing);
    } else {
      const paths = routesFrom(related,selected.id);
      const routes = roots.filter(n=>n!==selected && paths.has(n.id)).map(n=>paths.get(n.id))
        .sort((a,b)=>a.length-b.length);
      list.append(el('p','Choose a destination from '+selected.name+'.','atlas-note'));
      for (const path of routes) {
        const button = row(byId.get(path.at(-1)),(path.length-1)+(path.length===2?' link':' links'));
        button.onclick = () => { tracing=path.map(id=>byId.get(id)); render(true); };
        list.append(button);
      }
      view?.show(routes.map(p=>byId.get(p.at(-1))),null,[],null);
    }
    list.scrollTop=0;
    nav.querySelector('button').focus({preventScroll:true});
  }
  function render(focus = false) {
    nav.replaceChildren();
    list.replaceChildren();
    const depth = selected || branch || matches;
    if (depth) {
      const b = el('button','← Back');
      b.type = 'button';
      b.onclick = back;
      nav.append(b);
    }
    const title = el('span',selected ? selected.kind : matches ? matches.length+' results' : branch?.name || ({topics:'Explore by topic',concepts:'Shared ideas',systems:'Explore ecosystems'})[mode]);
    title.setAttribute('role','status');
    nav.append(title);
    if (tracing) {
      title.textContent = tracing.length ? 'Shortest path' : 'Find a path';
      return renderPaths();
    }
    if (selected) {
      const n = selected;
      const detail = el('div','','atlas-detail');
      detail.style.setProperty('--hue',n.color);
      if (n.preview) {
        const img = el('img');
        img.src = n.preview;
        img.alt = '';
        detail.append(img);
      }
      detail.append(el('h4',n.name),el('small',[topics[n.group].name,n.language].filter(Boolean).join(' / ')));
      if (n.dates?.[0]) {
        const [born,last] = n.dates;
        detail.append(el('p','Created '+born+(last && (!month || last<=month)?' · Updated '+last:''),'mono'));
      }
      if (n.repo) detail.append(el('p',n.repo,'mono'));
      if (n.copy) detail.append(el('p',n.copy));
      detail.append(links(n));
      list.append(detail);
      const peers = connected(n);
      if (peers.length) {
        const path = el('button','Find a path ↗','atlas-path');
        path.type = 'button';
        path.onclick = () => { tracing=[]; render(); };
        nav.replaceChild(path,title);
        list.append(el('small','Connections · '+peers.length,'atlas-label'));
        for (const peer of peers) relation(n,peer);
        if (peers.some(p=>!p.hub)) list.append(el('p','Scores rank links by evidence strength. They are not probabilities.','atlas-note'));
      }
      for (const hub of graph.systems.filter(h=>h.children.includes(n))) {
        const button = el('button',hub.name+' ecosystem ↗','atlas-more');
        button.onclick = () => { setMode('systems'); choose(hub,true); };
        list.append(button);
      }
      const all = el('button','Browse '+topics[n.group].name,'atlas-more');
      all.onclick = () => { setMode('topics'); choose(topics[n.group],true); };
      list.append(all);
    } else {
      if (branch === activity && !matches) list.append(el('p',activity.copy,'atlas-note'),links(activity));
      const items = matches || branch?.children || overview;
      if (month && items===overview) {
        const fresh = nodes.filter(n=>n.fresh);
        list.append(el('p',fresh.map(n=>(n.dates[0]===month?'New · ':'Updated · ')+n.name).join('  /  '),'atlas-note'));
      }
      if (!items.length) list.append(el('p',matches?'No matches. Try a topic, language or domain.':'No groups in this month. Try Topics.','atlas-note'));
      list.append(...items.map(row));
    }
    list.scrollTop = 0;
    view?.show(matches || branch?.children || overview,selected,selected ? connected(selected) : [],branch);
    if (focus) (nav.querySelector('button') || input).focus({preventScroll:true});
  }
  function choose(n,focus = false) {
    stop();
    if (!n) return back();
    if (tracing && !tracing.length && n!==selected) {
      const path = route(related,selected.id,n.id);
      if (path.length) {
        tracing=path.map(id=>byId.get(id));
        return render();
      }
    }
    tracing=null;
    if (n.children) {
      input.value = '';
      matches = selected = null;
      if (n.kind==='Ecosystem' || n.kind==='Concept') {
        mode = n.kind==='Ecosystem'?'systems':'concepts';
        updateMode();
      }
      branch = n;
    } else {
      selected = n;
      if (!matches || !matches.includes(n)) {
        input.value = '';
        matches = null;
        if (!branch?.children.includes(n)) branch = n.parent ? activity : overview.find(h=>h.children.includes(n));
      }
    }
    render(focus);
  }
  function back() {
    stop();
    if (tracing) tracing=tracing.length ? [] : null;
    else if (selected) selected = null;
    else if (matches) { input.value = ''; matches = null; }
    else if (branch === activity) branch = topics[7];
    else branch = null;
    render(true);
  }
  function reset() {
    input.value = '';
    tracing = selected = matches = branch = null;
    view?.reset();
    render();
  }
  input.oninput = () => {
    stop();
    const q = input.value.trim().toLowerCase();
    tracing = selected = branch = null;
    matches = q ? [...nodes.filter(n=>n.search.includes(q)),...graph.concepts,...graph.systems]
      .filter(n=>!n.hub || n.name.toLowerCase().includes(q)).sort((a,b) =>
      Number(b.name.toLowerCase().startsWith(q))-Number(a.name.toLowerCase().startsWith(q))) : null;
    render();
  };
  input.onkeydown = e => {
    if (e.key === 'Enter' && matches?.length) { e.preventDefault(); choose(matches[0],true); }
    if (e.key === 'ArrowDown') { e.preventDefault(); list.querySelector('button')?.focus(); }
  };
  const control = name => $('[data-map="'+name+'"]');
  control('out').onclick = () => view.zoom(.8);
  control('in').onclick = () => view.zoom(1.25);
  function stop() {
    clearInterval(timer);
    timer = null;
    play.textContent = month ? '▷ Continue' : '▷ Replay my journey';
  }
  function setMode(next) {
    mode = next;
    updateMode();
    reset();
  }
  function updateMode() {
    for (const button of modes) button.setAttribute('aria-pressed',button.dataset.view===mode);
    overview.splice(0,overview.length,...graph[mode].filter(h=>h.children.length));
  }
  function seek() {
    month = months[range.valueAsNumber];
    now.textContent = month || 'Present';
    now.setAttribute('aria-label',month ? 'Return to present from '+month : 'Present');
    range.setAttribute('aria-valuetext',now.textContent);
    graph = snapshot(all,month);
    ({nodes,roots,byId,topics}=graph);
    for (const n of nodes) n.fresh = !!month && n.dates.includes(month);
    if (month) for (const topic of topics) topic.children.sort((a,b)=>a.dates[0].localeCompare(b.dates[0]));
    related.splice(0,related.length,...graph.edges);
    const sites = new Set(nodes.flatMap(n=>n.links.map(([label])=>label)).filter(label=>label.endsWith('.kosarevsky.dev')));
    $('#atlas-stats').textContent = roots.filter(n=>n.repo).length+' repositories  /  '+
      (month ? nodes.filter(n=>n.kind==='Gist').length+' gists' : sites.size+' subdomains')+'  /  '+graph.count+' connections';
    setMode(mode);
    if (!timer || !month) stop();
  }
  for (const button of modes) button.onclick = () => { stop(); setMode(button.dataset.view); };
  range.oninput = () => { stop(); seek(); };
  control('home').onclick = now.onclick = () => {
    stop(); mode='topics'; range.value=range.max; seek();
  };
  play.onclick = () => {
    if (timer) return stop();
    mode='topics';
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
  $('canvas').addEventListener('pointerdown',stop);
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
      if (wide) exitWide();
      else back();
    }
    if (wide && e.key === 'Tab') {
      const focusable = [...host.querySelectorAll('canvas,button:enabled,input,a')];
      if (e.shiftKey && document.activeElement === focusable[0]) { e.preventDefault(); focusable.at(-1).focus(); }
      else if (!e.shiftKey && document.activeElement === focusable.at(-1)) { e.preventDefault(); focusable[0].focus(); }
    }
  });
  seek();
  setMotion(motion);
  return {setMotion};
}
