import {web} from './atlas-web.mjs';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';

// The build runner keeps the complete source sample until the final
// evidence budget is applied. Never ship this intermediate field.
export function compact(k) {
  if(!k.detail)return k;
  const bytes=gzipSync(JSON.stringify(k.detail),{level:9});
  bytes[9]=255;
  return {...k,detail:bytes.toString('base64')};
}

export function details(value) {
  return typeof value==='string'?JSON.parse(gunzipSync(Buffer.from(value,'base64'))):value;
}

// The public inventory has more citations and pinned commits than the seed.
// Trim only optional witnesses, keeping distinct roles ahead of repeated ones.
// Always retain primary files, source revisions and direct-link proofs.
function citations(evidence,tech) {
  const {detail}=evidence;
  function encode(){
    const digest=createHash('sha256').update(JSON.stringify(evidence)).digest('hex').slice(0,12);
    return [digest,JSON.stringify([digest,evidence])];
  }
  let result=encode();
  const fits=()=>gzipSync(result[1],{level:9}).length<9*1024;
  if(fits() || !detail?.more)return result;
  const drops=[];
  for(const [id,items] of Object.entries(detail.more)) {
    for(const [label,value] of Object.entries(items)) {
      const remove=()=>{
        delete items[label];
        if(!Object.keys(items).length)delete detail.more[id];
      };
      if(!label.startsWith('Technology:')){
        const primary=detail.features[id]?.[label]?.[2];
        drops.push([primary===value[2]?1:3,remove]);
        continue;
      }
      const name=label.slice(11);
      const slot=tech[name].findIndex(([project])=>project===id);
      const roles=detail.roles[name];
      const primary=roles[slot].split(' + ')[0];
      const seen=new Set([primary]);
      for(const row of value){
        const tag=row[2];
        drops.push([seen.has(tag)?0:tag==='Declared'?2:4,()=>{
          value.splice(value.indexOf(row),1);
          roles[slot]=[...new Set([primary,...value.map(r=>r[2])])].join(' + ');
          if(!value.length)remove();
        }]);
        seen.add(tag);
      }
    }
  }
  // Preserve roles and canonical locations before spending bytes on
  // speculative operation matches. Each retained pair keeps both witnesses.
  for(const flow of detail.flows||[])drops.push([2,()=>detail.flows.splice(detail.flows.indexOf(flow),1)]);
  drops.sort(([a],[b])=>a-b);
  for(const [i,[priority,drop]] of drops.entries()){
    drop();
    if(i%8===7 || drops[i+1]?.[0]!==priority){
      result=encode();
      if(fits())break;
    }
  }
  return result;
}

// Keep raw paths, source commits and extra citations off the overview's critical path.
// Changes to evidence alone must still invalidate the scheduled publication.
export function delivery(source) {
  const line=/^export const knowledge = (.*);$/m;
  const {revisions={},proofs,tech,detail:stored,raw,...k}=JSON.parse(line.exec(source)[1]);
  const detail=details(stored);
  const evidence={revisions,proofs,detail,tech:Object.fromEntries(Object.entries(tech)
    .map(([name,rows])=>[name,rows.map(([,type,file,line])=>file?[type,file,line]:[type])]))};
  k.aliases=detail?.aliases;
  k.web=web({...k,tech});
  if(k.positions && !Array.isArray(k.positions))k.positions=Object.keys(k.topics).map(id=>k.positions[id]);
  const [digest,payload]=citations(evidence,tech);
  k.sources=digest;
  k.tech=Object.fromEntries(Object.entries(tech).map(([label,items])=>[label,items.map(([id])=>[id])]));
  k.reverse=proofs.filter(([a,b])=>k.edges.some(([x,y])=>a===y && b===x)).map(([a,b])=>[a,b]);
  return {index:source.replace(line,()=> 'export const knowledge = '+JSON.stringify(k)+';'),
    evidence:payload};
}
