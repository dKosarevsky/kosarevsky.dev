import { groups, makeAtlas, connections } from './atlas-data.js';
import { drawAtlas } from './atlas-view.js';

export function initAtlas(host, projects, motion) {
  const $ = s => host.querySelector(s);
  const input = $('input'), list = $('.atlas-list'), nav = $('.atlas-nav');
  const nodes = makeAtlas(projects);
  const related = connections(nodes);
  const roots = nodes.filter(n => !n.parent);
  const topics = groups.map(([name,color],i) => ({
    name, color, group:i, hub:true, children:roots.filter(n => n.group === i),
  }));
  for (const n of nodes) {
    n.color = topics[n.group].color;
    n.search = [n.name,n.id,n.repo,n.language,n.kind,n.copy,topics[n.group].name,...n.links.flat(),
      n.id === 'kosarevsky.dev' ? 'www.kosarevsky.dev' : ''].join(' ').toLowerCase();
  }
  const activity = roots.find(n => n.id === 'activity');
  activity.children = nodes.filter(n => n.parent);
  const count = nodes.filter(n => !n.parent && n.repo).length;
  const sites = new Set(nodes.flatMap(n => n.links.map(([label]) => label)).filter(label => label.endsWith('.kosarevsky.dev'))).size;
  $('#atlas-stats').textContent = count + ' repositories  /  ' + sites + ' subdomains  /  ' + topics.length + ' topics';
  let branch, selected, matches, paused = false;
  const view = drawAtlas($('canvas'), topics, choose, back, related);
  $('label').hidden = false;
  $('.atlas-controls').hidden = !view;
  $('.atlas-stage').hidden = !view;
  function el(tag, text, cls) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  }
  function row(n) {
    const button = el('button', '', 'atlas-row');
    button.type = 'button';
    button.style.setProperty('--hue',n.color);
    button.append(el('span',n.parent ? n.repo : n.name),el('small',n.children?.length || (n.kind === 'Repository' ? n.language || 'Code' : n.kind)));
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
    const ids = new Set(related.filter(set => set.includes(n.id)).flat());
    return roots.filter(item => item !== n && ids.has(item.id));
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
    const title = el('span',selected ? selected.kind : matches ? matches.length+' results' : branch?.name || 'Explore by topic');
    title.setAttribute('role','status');
    nav.append(title);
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
      if (n.repo) detail.append(el('p',n.repo,'mono'));
      if (n.copy) detail.append(el('p',n.copy));
      detail.append(links(n));
      list.append(detail);
      const peers = connected(n);
      if (peers.length) list.append(el('small','Related work','atlas-label'),...peers.map(row));
      const all = el('button','Browse '+topics[n.group].name,'atlas-more');
      all.onclick = () => choose(topics[n.group],true);
      list.append(all);
    } else {
      if (branch === activity && !matches) list.append(el('p',activity.copy,'atlas-note'),links(activity));
      const items = matches || branch?.children || topics;
      if (!items.length) list.append(el('p','No matches. Try a topic, language or domain.','atlas-note'));
      list.append(...items.map(row));
    }
    list.scrollTop = 0;
    view?.show(matches || branch?.children || topics,selected,selected ? connected(selected) : [],branch);
    if (focus) (nav.querySelector('button') || input).focus({preventScroll:true});
  }
  function choose(n,focus = false) {
    if (!n) return back();
    if (n.children) {
      input.value = '';
      matches = selected = null;
      branch = n;
    } else {
      selected = n;
      if (!matches || !matches.includes(n)) {
        input.value = '';
        matches = null;
        branch = n.parent ? activity : topics[n.group];
      }
    }
    render(focus);
  }
  function back() {
    if (selected) selected = null;
    else if (matches) { input.value = ''; matches = null; }
    else if (branch === activity) branch = topics[7];
    else branch = null;
    render(true);
  }
  function reset() {
    input.value = '';
    selected = matches = branch = null;
    view?.reset();
    render();
  }
  input.oninput = () => {
    const q = input.value.trim().toLowerCase();
    selected = branch = null;
    matches = q ? nodes.filter(n => n.search.includes(q)).sort((a,b) =>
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
  control('home').onclick = reset;
  function setMotion(on) {
    motion = on;
    const enabled = motion && !paused;
    control('motion').textContent = enabled ? 'Ⅱ' : '▷';
    control('motion').setAttribute('aria-label',enabled ? 'Pause map' : motion ? 'Resume map' : 'Enable motion in the site footer');
    control('motion').disabled = !motion;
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
  render();
  setMotion(motion);
  return {setMotion};
}
