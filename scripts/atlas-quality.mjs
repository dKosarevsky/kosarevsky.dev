import {judgment} from './atlas-feedback.mjs';
import {partition} from '../src/realities.js';
import {network} from './atlas-web.mjs';

const key=(a,b)=>[a,b].sort().join('|');
const overlap=(old,ids)=>ids.filter(id=>old.includes(id)).length/new Set([...ids,...old]).size;

export function stabilize(previous,k) {
  // Collections remain searchable during probation. Require two snapshots,
  // a stable core and a subject link beyond the defining label.
  if(k.collections)k.homes=k.collections.filter(name=>{
    const ids=k.concepts[name], prior=previous?.concepts?.[name];
    if(ids.length<3 || !previous?.collections?.includes(name)||!prior||overlap(prior,ids)<.75)return false;
    const team=new Set(ids),support=new Set();
    const parents=k.detail?.parents||{};
    for(const [a,b,type] of k.edges)
      if(team.has(a)&&team.has(b)&&!['similar','stack'].includes(type)){support.add(a);support.add(b);}
    for(const [label,members] of Object.entries(k.concepts)){
      // Distinct file operations can corroborate an existing subject.
      // A format on its own is still ineligible as a home.
      if(label!==name&&['Parquet','JSON Lines'].includes(label)){
        const users=members.filter(id=>team.has(id)&&k.detail?.features?.[id]?.[label]?.[2]==='Implementation');
        if(users.length>=2)for(const id of users)support.add(id);
      }
      if(label===name||parents[label]===name||parents[name]===label||['Databases','Web APIs','Web applications','Service deployment','Administration panels','Schema contracts','JSON Lines','Parquet'].includes(label))continue;
      const shared=members.filter(n=>team.has(n));
      if(shared.length>1)for(const n of shared)support.add(n);
    }
    return support.size>=2 && !['Administration panels','JSON Lines','Parquet','Schema contracts'].includes(name);
  });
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
    const top=eligible.map(h=>h.portals.slice(0,n).map(([p,choices])=>judgment(h.name,p.name,choices?.[0])));
    const complete=top.filter(row=>row.every(y=>y!=null));
    return {n,hits:complete.flat().filter(Boolean).length,slots:n*complete.length,
      judged:top.flat().filter(y=>y!=null).length,total:n*top.length};
  });
}

// Loss of support can mean a changed sample. Show candidates for review,
// never infer a deletion or disclose a project that is no longer public.
export function drift(k,previous){
  if(!previous?.topics)return [];
  const active=id=>Object.hasOwn(k.topics,id)&&!k.stubs?.includes(id);
  const lost=[];
  for(const [a,b,t] of previous.edges||[])if(active(a)&&active(b)&&
    !k.edges.some(([u,v,w])=>key(a,b)===key(u,v)&&w===t))lost.push([a,t,b]);
  for(const kind of ['concepts','tech']){
    for(const [name,rows] of Object.entries(previous[kind]||{})){
      const ids=list=>list.map(row=>kind==='tech'?row[0]:row);
      const live=new Set(ids(k[kind]?.[name]||[]));
      for(const id of ids(rows))if(active(id)&&!live.has(id))lost.push([id,kind,name]);
    }
  }
  return lost;
}

export function reach(graph){
  const {groups}=partition(graph,'Ideas',true);
  const n=groups.reduce((s,row)=>s+row.length,0);
  return [groups.reduce((s,r)=>s+r.length*(r.length-1),0),n*(n-1)];
}

export function assess(k,previous) {
  const lost=drift(k,previous);
  const graph=network(k),{sky,bridges,roots,edges,count,concepts}=graph;
  const tagged=new Set(concepts.flatMap(h=>h.children.map(n=>n.id)));
  const scores=rankings(sky);
  const prior=previous?.topics && previous?.tech && previous?.edges?network(previous):null;
  const before=prior?rankings(prior.sky):[];
  const now=reach(graph),then=prior?reach(prior):[0,0];
  const warnings=[];
  if(now[0]*then[1]<then[0]*now[1])warnings.push('reach without infrastructure');
  for(const [i,s] of before.entries()){
    const t=scores[i];
    if(t.slots===s.slots && t.hits<s.hits)warnings.push('P@'+s.n);
    if(t.judged*s.total<s.judged*t.total)warnings.push('review coverage @'+s.n);
  }
  const isReviewed=(a,b)=>judgment(a.name,b.name,a.portals.find(([t])=>t===b)[1][0])!=null;
  const unseen=bridges.filter(([a,b])=>!isReviewed(a,b));
  const weak=roots.filter(n=>!n.stub && !edges.some(([a,b,t])=>t!=='tech' && t!=='concept' && (a===n.id||b===n.id)) &&
    concepts.filter(h=>h.children.includes(n) && h.children.length<8 && !['t','f'].includes(h.facet)).length<2);
  const broad=concepts.filter(h=>h.children.length>=Math.max(6,Math.ceil(tagged.size*.08)));
  const safe=s=>s.replace(/[^a-zA-Z0-9 .&_-]/g,'').slice(0,60);
  const old=previous?.systems||{};
  const same=Object.entries(k.systems).filter(([label,ids])=>old[label] && overlap(old[label],ids)>=.8).length;
  const positives=['agent-anvil|agent-arch','agent-anvil|albu-mcp','aif|aif-core','AnimaDao|animadao-action'];
  const negatives=['AnimaDao|anima-dao','agent-alibi|streamsplit','agent-anvil|animo','aximo|blackhole','agent-arch|music-fest'];
  const pairs=new Set(edges.slice(0,count).map(([a,b])=>key(a,b)));
  const reviewed=bridges.filter(([a,b])=>isReviewed(a,b)).length;
  const ratings=bridges.flatMap(([a,b])=>a.portals.find(([h])=>h===b)[1].map(c=>judgment(a.name,b.name,c)));
  if(negatives.some(p=>pairs.has(p)))warnings.push('negative fixtures');
  return ['Reach without infrastructure '+now.join('/')+' previously '+then.join('/'),
    'Regression review '+(warnings.join(', ')||'clear'),
    'Reviewed reasons '+ratings.filter(y=>y!=null).length+'/'+ratings.length+' · topical '+ratings.filter(Boolean).length,
    'Reviewed destinations '+reviewed+'/'+bridges.length,...scores.map(s=>'P@'+s.n+' '+s.hits+'/'+s.slots),
    'Prior snapshot (current rules) '+before.map(s=>s.hits+'/'+s.slots).join(', '),
    'Judged slots @3/@5 '+scores.map(s=>s.judged+'/'+s.total).join(', '),
    'Unreviewed '+(unseen.map(([a,b])=>safe(a.name)+' ↔ '+safe(b.name)).join(', ')||'none'),
    'Broad terms '+broad.map(h=>safe(h.name)).join(', '),
    'Sparse projects '+weak.map(n=>safe(n.id)).join(', '),
    'Positive fixtures '+positives.filter(p=>pairs.has(p)).length+'/'+positives.length,
    'False links in negative fixtures '+negatives.filter(p=>pairs.has(p)).length+'/'+negatives.length,
    'Concept coverage '+roots.filter(n=>!n.stub && tagged.has(n.id)).length+'/'+roots.filter(n=>!n.stub).length,
    'Source pairs '+k.edges.filter(e=>!['stack','similar'].includes(e[2])).length+'/'+count,
    'Lost signals for review '+lost.length+' '+lost.slice(0,8).map(x=>x.map(safe).join(' / ')).join(', '),
    'Stable families (Jaccard ≥ 0.8) '+same+'/'+Object.keys(old).length
  ].join(' · ');
}

import {makeAtlas,snapshot} from '../assets/atlas-data.js';
import {projects} from '../assets/projects.js';
import {galaxies} from '../assets/atlas-space.js';
import {ranked,routesFrom,chronological,destinations} from '../assets/atlas-explore.js';

// Offline diagnostics use the same paths and date semantics as the site.
// No scores for unlabelled recommendations, no invented project links.
export function routeAudit(data) {
  const k=data.knowledge,g=galaxies(snapshot(makeAtlas(projects,data),null,k));
  const nodes=g.roots.filter(n=>n.role),text=[],baseline=new Map();
  const technical=new Set(ranked({...g,intent:'Meaning'}).fallback);
  const pairs=nodes.length*(nodes.length-1);
  for(const intent of ['Meaning','Evidence','Engineering','Evolution','Discovery']){
    g.intent=intent;
    const edges=ranked(g),counts=new Map();
    let weak=0,reached=0,dated=0,forward=0,novel=0,short=0;
    for(const x of nodes){
      const walks=routesFrom(edges,x.id);
      for(const y of nodes){
        const path=walks.get(y.id);
        if(x===y||!path)continue;
        reached++;
        if(path.some(id=>technical.has(id)))weak++;
        if(path.length<=5)short++;
        const pair=x.id+'|'+y.id;
        if(intent==='Meaning')baseline.set(pair,path.join('|'));
        else if(baseline.get(pair)!==path.join('|'))novel++;
        for(const id of path.slice(1,-1))counts.set(id,(counts.get(id)||0)+1);
        if(x.dates?.[0] && x.dates[0]<y.dates?.[0]){
          dated++;
          if(chronological(g.byId,path))forward++;
        }
      }
    }
    if(intent==='Meaning'){
      // Store only the busiest transfer points. Never precompute a fixed path.
      k.traffic=Object.fromEntries(nodes.map(n=>[n.id,Math.round(10*(counts.get(n.id)||0)/Math.max(1,reached))])
        .filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1]).slice(0,5));
      for(const n of nodes)n.traffic=k.traffic[n.id];
    }
    const top=g.sky.flatMap(h=>destinations(g,h.portals).slice(0,3).map(([t,[reason]])=>judgment(h.name,t.name,reason)));
    const judged=top.filter(v=>v!=null);
    text.push(intent+' reachable '+reached+'/'+pairs+', ≤4 hops '+short+', technical detours '+weak+', peak transit '+Math.max(0,...counts.values())+
      ', editorial matches '+judged.filter(Boolean).length+'/'+judged.length+' of '+top.length+
      (intent==='Evolution'?', chronological '+forward+'/'+dated:intent==='Discovery'?', different from Meaning '+novel:''));
  }
  const gaps=[],patterns=(k.detail?.flows||[]).map(([a,b,label])=>a+' → '+b+' / '+label);
  const features=id=>k.detail?.features?.[id]||{};
  const implemented=id=>Object.keys(features(id)).filter(n=>features(id)[n][2]==='Implementation');
  for(const [i,a] of nodes.entries())for(const b of nodes.slice(i+1)){
    if(g.edges.some(([x,y])=>x===a.id&&y===b.id||x===b.id&&y===a.id))continue;
    const left=implemented(a.id),right=implemented(b.id);
    const common=left.filter(x=>right.includes(x));
    if(common.length>=2)patterns.push(a.id+' ↔ '+b.id+' / '+common.join(', '));
    const shared=h=>h.children.includes(a)&&h.children.includes(b)&&h.children.length<=6;
    const terms=g.concepts.filter(shared),tools=g.tech.filter(shared);
    if(terms.length>=2||terms.length&&tools.length)
      gaps.push([terms.length*2+tools.length,a.id,b.id]);
  }
  const reviews=Object.entries(k.reviews||{});
  text.push('First raw / assisted predictions versus first review '+[1,2].map(i=>
    reviews.filter(([repo,[,label]])=>k.predictions[repo][i]===label).length+'/'+reviews.length).join(', '));
  text.push('README discrepancies '+Object.keys(k.detail?.conflicts||{}).length);
  text.push('Possible file flows or shared implementation patterns (review only) '+(patterns.slice(0,6).join(', ').replace(/[^\w. →↔,/-]/g,'')||'none'));
  text.push('Candidates for review only '+gaps.sort((a,b)=>b[0]-a[0]).slice(0,8).map(([,a,b])=>(a+' ↔ '+b).replace(/[^\w. ↔/-]/g,'')).join(', '));
  return text.join(' · ');
}
