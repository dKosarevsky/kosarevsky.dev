import {web} from './atlas-web.mjs';
import {createHash} from 'node:crypto';

// Keep raw paths, source commits and extra citations off the overview's critical path.
// Changes to evidence alone must still invalidate the scheduled publication.
export function delivery(source) {
  const line=/^export const knowledge = (.*);$/m;
  const {revisions={},proofs,tech,detail,raw,...k}=JSON.parse(line.exec(source)[1]);
  const evidence={revisions,proofs,detail,tech:Object.fromEntries(Object.entries(tech)
    .map(([name,rows])=>[name,rows.map(([,type,file,line])=>file?[type,file,line]:[type])]))};
  k.aliases=detail?.aliases;
  k.web=web({...k,tech});
  k.sources=createHash('sha256').update(JSON.stringify(evidence)).digest('hex').slice(0,12);
  k.tech=Object.fromEntries(Object.entries(tech).map(([label,items])=>[label,items.map(([id])=>[id])]));
  k.reverse=proofs.filter(([a,b])=>k.edges.some(([x,y])=>a===y && b===x)).map(([a,b])=>[a,b]);
  return {index:source.replace(line,()=> 'export const knowledge = '+JSON.stringify(k)+';'),
    evidence:JSON.stringify([k.sources,evidence])};
}
