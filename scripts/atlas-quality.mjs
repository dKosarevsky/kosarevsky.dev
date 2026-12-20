import {readFileSync} from 'node:fs';
import {network} from './atlas-web.mjs';

// Frozen v5 relevance judgments. Unreviewed destinations stay outside the metric.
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
      ids.some(id=>id.split('/').at(-1)+' network'===prior) && overlap(members,ids)>=.6);
    if (candidate) {delete k.systems[name];k.systems[candidate[0]]=ids;}
  }
}

export function assess(k,previous) {
  const {sky,bridges,roots,edges,count,concepts}=network(k);
  const tagged=new Set(concepts.flatMap(h=>h.children.map(n=>n.id)));
  const precision=n=>{
    const lists=sky.map(h=>h.portals.map(([peer])=>labels.get(key(h.name,peer.name))))
      .filter(l=>l.length>=n && l.slice(0,n).every(y=>y!=null));
    return 'P@'+n+' '+lists.flatMap(l=>l.slice(0,n)).filter(Boolean).length+'/'+(n*lists.length);
  };
  const old=previous?.systems||{};
  const same=Object.entries(k.systems).filter(([label,ids])=>old[label] && overlap(old[label],ids)>=.8).length;
  const positives=['agent-anvil|agent-arch','agent-anvil|albu-mcp','aif|aif-core','AnimaDao|animadao-action'];
  const negatives=['AnimaDao|anima-dao','agent-alibi|streamsplit','agent-anvil|animo','aximo|blackhole','agent-arch|music-fest'];
  const pairs=new Set(edges.slice(0,count).map(([a,b])=>key(a,b)));
  const reviewed=bridges.filter(([a,b])=>labels.has(key(a.name,b.name))).length;
  return ['Reviewed destinations '+reviewed+'/'+bridges.length,precision(3),precision(5),
    'Positive fixtures '+positives.filter(p=>pairs.has(p)).length+'/'+positives.length,
    'False links in negative fixtures '+negatives.filter(p=>pairs.has(p)).length+'/'+negatives.length,
    'Concept coverage '+roots.filter(n=>!n.stub && tagged.has(n.id)).length+'/'+roots.filter(n=>!n.stub).length,
    'Source pairs '+k.edges.filter(e=>!['stack','similar'].includes(e[2])).length+'/'+count,
    'Stable families (Jaccard ≥ 0.8) '+same+'/'+Object.keys(old).length
  ].join(' · ');
}
