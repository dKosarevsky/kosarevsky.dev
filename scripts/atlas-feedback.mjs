// Judgments apply to a concrete example and its meaning. A change of
// representative or relation is a new question, even for the same galaxies.
import {readFileSync} from 'node:fs';
import {network} from './atlas-web.mjs';
const review=JSON.parse(readFileSync(new URL('./atlas-reviewed.json',import.meta.url),'utf8'));
const key=(a,b)=>[a,b].sort().join('|');
const labels=new Map();
const signatures=new Map(),batch=new Map();
function signature(a,b,path,type) {
  return JSON.stringify([key(a,b),type,path[0]<path.at(-1)?path:[...path].reverse()]);
}
for(const [a,b,v,path,type,category] of review) {
  if(!labels.has(key(a,b)))labels.set(key(a,b),v);
  const id=signature(a,b,path,type);
  if(signatures.has(id))throw Error('Duplicate review '+id);
  signatures.set(id,v);
  if(category)batch.set(id,category);
}
// Blind to ranking: these categories are used only in offline diagnostics.
export function reviewCategory(a,b,reason){
  return batch.get(signature(a,b,reason.path,reason.type||'concept'));
}

export function judgment(a,b,reason) {
  return reason?signatures.get(signature(a,b,reason.path,reason.type||'concept')):labels.get(key(a,b));
}

const concrete=t=>!['similar','stack','domain','archived'].includes(t);
export function feedback(k,old,month){
  const live=id=>Object.hasOwn(k.topics,id)&&!k.stubs?.includes(id);
  const edges=k.edges.filter(([a,b])=>live(a)&&live(b));
  const proven=new Set(edges.filter(e=>concrete(e[2])).map(([a,b])=>key(a,b)));
  // Retain first observation, never count the initiating snapshot as proof.
  const pending=new Map(),signals=edges.filter(e=>!concrete(e[2])).map(([a,b])=>[a,b]);
  for(const [a,b] of k.detail?.flows||[])signals.push([a,b]);
  for(const [a,b,date,confirmed] of old?.follow||[]){
    if(!live(a)||!live(b)||(!proven.has(key(a,b))&&!signals.some(([x,y])=>key(x,y)===key(a,b)))||!/^\d{4}-\d\d$/.test(date)||date>month)continue;
    pending.set(key(a,b),[a,b,date,proven.has(key(a,b))?/^\d{4}-\d\d$/.test(confirmed)&&confirmed<=month?confirmed:month:null]);
  }
  for(const [a,b] of signals){
    if(pending.size<24 && !proven.has(key(a,b))&&!pending.has(key(a,b)))pending.set(key(a,b),[a,b,month,null]);
  }
  k.follow=[...pending.values()];
  const previous=old?.topics && old.concepts && old.systems && old.tech ? network(old).sky:[];
  const changes=[];
  for(const h of network(k).sky)for(const [t,[now]] of h.portals){
    if(h.id>t.id)continue;
    const prev=previous.find(g=>g.id===h.id)?.portals.find(([g])=>g.id===t.id)?.[1][0];
    const label=p=>p.path.length===3?p.path[1].slice(8):p.type;
    if(prev && label(prev)!==label(now) && prev.path.every(id=>live(id)||id.startsWith('Concept:')&&Object.hasOwn(k.concepts,id.slice(8))))
      changes.push([h.id,t.id,label(prev),label(now),month]);
    else if(!prev && previous.length)changes.push([h.id,t.id,'',label(now),month]);
    else {
      const row=old?.shifts?.find(([a,b,,reason,date])=>a===h.id&&b===t.id&&date===month&&reason===label(now));
      if(row&&(!row[2]||Object.hasOwn(k.concepts,row[2])))changes.push(row);
    }
  }
  delete k.shifts;
  if(changes.length)k.shifts=changes.slice(0,12);
  return 'Previously suggested pairs with current source confirmation '+[...pending.values()].filter(r=>r[3]).length+'/'+pending.size+
    ' · Changed or new primary reasons '+changes.length;
}
