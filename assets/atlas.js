import { groups, makeAtlas, snapshot, explain } from './atlas-data.js';
import { createSky, galaxies } from './atlas-space.js';

// The live sky and its accessible list work without loading the close-up renderer.
export function initAtlas(host,projects,motion) {
  const $=s=>host.querySelector(s);
  const all=makeAtlas(projects);
  for (const n of all) n.color=groups[n.group][1];
  const slice=(month,project,layer)=>{
    const graph=snapshot(all,month);
    return layer?project(graph,layer,data=>galaxies(data,month)):galaxies(graph,month);
  };
  const graph=slice(null);
  const canvas=$('.atlas-sky'),list=$('.atlas-list'),signal=$('.atlas-signal');
  let panel,pending,serial=0;
  const sky=createSky(canvas,g=>open('select',g));
  const roots=graph.roots;
  function stats({roots,nodes,count},month){
    const domains=new Set(roots.flatMap(n=>n.links.map(([l])=>l)).filter(l=>l.endsWith('.kosarevsky.dev')));
    $('#atlas-stats').textContent=roots.filter(n=>n.repo).length+' repositories  /  ' +
      (month?nodes.filter(n=>n.kind==='Gist').length+' gists':domains.size+' subdomains')+'  /  '+count+' connections';
  }
  stats(graph);
  const range=$('input[type=range]');
  const months=[...new Set([...graph.changes.map(row=>row[0]),...Object.values(graph.toolsSeen?.[1]||{}),...Object.values(graph.seen?.[1]||{}),...all.flatMap(({dates:[start,end,counts={},releases=[]]=[]})=>[start,end,...Object.keys(counts),...releases]).filter(Boolean)])].sort();
  range.max=String(months.length);
  range.value=range.max;
  const input=$('input[type=search]');
  for (const field of host.querySelectorAll('.atlas-tools,.atlas-trails,.atlas-index label,.atlas-layers')) field.hidden=false;
  $('.atlas-controls').hidden=!sky;
  $('.atlas-layers').hidden=!sky;
  if (!sky) $('.atlas-stage').hidden=true;
  $('.atlas-nav').textContent='Universe 12.0 · '+graph.sky.length+' galaxies';
  signal.textContent='Each bright star is a project. Select a galaxy.';
  list.replaceChildren();
  if(roots.some(n=>n.arrived)){
    const recent=document.createElement('button');
    recent.className='atlas-more';
    recent.textContent='New this month · Explore arrivals';
    recent.onclick=()=>open('recent');
    list.append(recent);
  }
  for (const g of graph.sky) {
    const btn=document.createElement('button');
    btn.className='atlas-row';
    btn.style.setProperty('--hue',g.color);
    for (const [tag,s] of [['span',g.name],['small',g.children.length+' stars']]) {
      const label=document.createElement(tag);label.textContent=s;btn.append(label);
    }
    btn.onclick=()=>open('select',g);
    btn.onfocus=btn.onpointerenter=()=>sky?.focus(g);
    btn.onblur=btn.onpointerleave=()=>sky?.focus();
    list.append(btn);
  }
  async function open(action,value) {
    const ticket=++serial;
    if (!panel) {
      try {
        pending ||= import('./atlas-panel.js');
        const { initPanel }=await pending;
        if (ticket!==serial) return;
        const index=range.value,q=input.value;
        panel=initPanel(host,all,motion,{stats,groups,slice,explain,sky,months});
        if (action==='range') range.value=index;
        if (action==='search') input.value=q;
      } catch (e) {
        pending=null;
        signal.textContent='Could not load details. Try again.';
        console.error(e);
        return;
      }
    }
    panel.open(action,value);
  }
  for (const button of host.querySelectorAll('[data-map],[data-view],[data-layer]')) {
    button.onclick=()=>open('button',button);
  }
  $('[data-intent]').onchange=()=>open('intent');
  range.oninput=()=>open('range');
  input.oninput=()=>open('search');
  function setMotion(on) {
    motion=on;
    if (panel) return panel.setMotion(on);
    sky?.setMotion(on);
    $('[data-map=play]').disabled=!on;
    $('[data-map=motion]').disabled=!on;
    $('[data-map=motion]').textContent=on?'Ⅱ':'▷';
  }
  setMotion(motion);
  sky?.show(graph);
  if (location.hash==='#atlas' && new URLSearchParams(location.search).has('map')) open('link');
  return {setMotion,arrive:world=>open('arrival',world)};
}
