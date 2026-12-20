import {readFileSync} from 'node:fs';
import {network} from './atlas-web.mjs';

// Frozen v5 and v6 relevance judgments. Unreviewed destinations stay outside the metric.
const review=JSON.parse(readFileSync(new URL('./atlas-reviewed.json',import.meta.url),'utf8'));
const key=(a,b)=>[a,b].sort().join('|');
const labels=new Map(review.map(([a,b,y])=>[key(a,b),y]));
const overlap=(old,ids)=>ids.filter(id=>old.includes(id)).length/new Set([...ids,...old]).size;

export function stabilize(previous,k) {
  // Reuse a network name only while its original root is still public and in the family.
  for (const [name,ids] of Object.entries(k.systems)) {
    if (!name.endsWith(' network')) continue;
    const candidate=Object.entries(previous?.systems||{}).find(([prior,members])=>
      prior.endsWith(' network') && !Object.hasOwn(k.systems,prior) &&
      (ids.some(id=>id.split('/').at(-1)+' network'===prior) || ids.every(id=>k.concepts?.[prior.slice(0,-8)]?.includes(id))) && overlap(members,ids)>=.6);
    if (candidate) {delete k.systems[name];k.systems[candidate[0]]=ids;}
  }
}

export function rankings(sky) {
  return [3,5].map(n=>{
    const eligible=sky.filter(h=>h.portals.length>=n);
    const top=eligible.map(h=>h.portals.slice(0,n).map(([p])=>labels.get(key(h.name,p.name))));
    const complete=top.filter(row=>row.every(y=>y!=null));
    return {n,hits:complete.flat().filter(Boolean).length,slots:n*complete.length,
      judged:top.flat().filter(y=>y!=null).length,total:n*top.length};
  });
}

export function assess(k,previous) {
  const {sky,bridges,roots,edges,count,concepts}=network(k);
  const tagged=new Set(concepts.flatMap(h=>h.children.map(n=>n.id)));
  const scores=rankings(sky);
  const before=previous?.topics && previous?.tech && previous?.edges?rankings(network(previous).sky):[];
  const unseen=bridges.filter(([a,b])=>!labels.has(key(a.name,b.name)));
  const weak=roots.filter(n=>!n.stub && !edges.some(([a,b,t])=>t!=='tech' && t!=='concept' && (a===n.id||b===n.id)) &&
    concepts.filter(h=>h.children.includes(n) && h.children.length<8 && !['t','f'].includes(h.facet)).length<2);
  const broad=concepts.filter(h=>h.children.length>=Math.max(6,Math.ceil(tagged.size*.08)));
  const safe=s=>s.replace(/[^a-zA-Z0-9 .&_-]/g,'').slice(0,60);
  const old=previous?.systems||{};
  const same=Object.entries(k.systems).filter(([label,ids])=>old[label] && overlap(old[label],ids)>=.8).length;
  const positives=['agent-anvil|agent-arch','agent-anvil|albu-mcp','aif|aif-core','AnimaDao|animadao-action'];
  const negatives=['AnimaDao|anima-dao','agent-alibi|streamsplit','agent-anvil|animo','aximo|blackhole','agent-arch|music-fest'];
  const pairs=new Set(edges.slice(0,count).map(([a,b])=>key(a,b)));
  const reviewed=bridges.filter(([a,b])=>labels.has(key(a.name,b.name))).length;
  return ['Reviewed destinations '+reviewed+'/'+bridges.length,...scores.map(s=>'P@'+s.n+' '+s.hits+'/'+s.slots),
    'Prior snapshot (current rules) '+before.map(s=>s.hits+'/'+s.slots).join(', '),
    'Judged slots @3/@5 '+scores.map(s=>s.judged+'/'+s.total).join(', '),
    'Unreviewed '+(unseen.map(([a,b])=>safe(a.name)+' ↔ '+safe(b.name)).join(', ')||'none'),
    'Broad terms '+broad.map(h=>safe(h.name)).join(', '),
    'Sparse projects '+weak.map(n=>safe(n.id)).join(', '),
    'Positive fixtures '+positives.filter(p=>pairs.has(p)).length+'/'+positives.length,
    'False links in negative fixtures '+negatives.filter(p=>pairs.has(p)).length+'/'+negatives.length,
    'Concept coverage '+roots.filter(n=>!n.stub && tagged.has(n.id)).length+'/'+roots.filter(n=>!n.stub).length,
    'Source pairs '+k.edges.filter(e=>!['stack','similar'].includes(e[2])).length+'/'+count,
    'Stable families (Jaccard ≥ 0.8) '+same+'/'+Object.keys(old).length
  ].join(' · ');
}
