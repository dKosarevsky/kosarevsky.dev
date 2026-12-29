import { projects } from '../assets/projects.js';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';

export const picks = ['anvil','chess','teleport','yu','zero-corpus','herdr'];
const notes = {
  anvil: ['agent-anvil','When a refund runs too early','The answer can sound right even when the agent has already done the wrong thing. In the offline refund demo, the order ID is missing. The agent needs to stop and verify the order before issuing a refund.',
    'Inspect the trace. In one of two trials, issue_refund ran with an UNKNOWN order ID. Require a successful lookup_order check, then rerun the scenario in CI to catch a regression.', 'book'],
  chess: ['a-move-ago','The move you can’t see','Most chess puzzles ask what to play next. Here you get the position after a move and have to reconstruct the board just before it.',
    'Start with the king. Is it in check? Try moving the attacking piece back. Could the check have appeared when another piece moved out of the way? Test your reconstruction on the daily board.', 'teleport'],
  teleport: ['blackhole','The mouth of a wormhole','What geometry would a traveler encounter at the entrance to a wormhole? Axiom Spacetime lets you follow the question from a mathematical model to an interactive plot.',
    'Start with the plot, then follow the derivation to see which assumptions determine its shape. The portal on this site is a visual interpretation. The manuscript explores a theoretical model.', 'chess']
};
const labels = {play:'Play game', guide:'Read the guide', research:'Explore research', launch:'Open project', source:'View source'};
const escape = s => s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const project = id => projects.find(p => p.id===id);
const external = (url,label,name) => `<a href="${escape(url)}" aria-label="${label} — ${name}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;

function card(p) {
  const {id,url,source,preview}=p, name=escape(p.name), rank=picks.indexOf(id);
  const sizes=rank>=0 && !art[id] && preview.endsWith('.webp') ? ` srcset="${preview.replace('.webp','-sm.webp')} 480w, ${preview} 1000w" sizes="(max-width: 600px) 88vw, 340px"` : '';
  const visual=art[id] || (preview ? `<img class="project-preview" src="${preview}"${sizes} width="1200" height="800" alt="" loading="lazy" decoding="async">` : '');
  return `<article class="project-card${rank===0||rank===1?' featured':''}" data-project="${id}" data-category="${p.category}"${rank>=0?' data-pick':''} aria-labelledby="project-${id}">
    <div class="card-visual visual-${id}" aria-hidden="true">${visual}</div>
    <div class="card-body"><div class="card-meta">${escape(p.tags.join(' / '))}</div>
    <h3 id="project-${id}" tabindex="-1">${name}</h3><p>${escape(p.description)}</p>
    <div class="card-links">${url?external(url,labels[p.action],name):''}
    ${notes[id]?`<a href="/work/${notes[id][0]}/" aria-label="Read about ${name}">Story →</a>`:''}
    ${source && url!==source?external(source,'GitHub',name):''}
    ${p.privateSource?`<span class="source">${p.privateSourceLabel || (url?'Private source':'Private project')}</span>`:''}</div></div>
  </article>`;
}

export async function renderStudio(dir) {
  const file=path.join(dir,'index.html');
  const work=[...picks.map(project), ...projects.filter(p=>!picks.includes(p.id))];
  const html=(await readFile(file,'utf8')).replace('id="project-grid"></div>',`id="project-grid">${work.map(card).join('')}</div>`)
    .replace(/<sup>\d+<\/sup>/,`<sup>${work.length}</sup>`).replace(/\d+ PROJECTS/,`${work.length} PROJECTS`);
  await writeFile(file,html);
  const sitemap=path.join(dir,'sitemap.xml');
  let xml=await readFile(sitemap,'utf8');
  for(const [id,[slug,title,body,result,next]] of Object.entries(notes)) {
    const p=project(id), dest=path.join(dir,'work',slug), url=`https://kosarevsky.dev/work/${slug}/`;
    const preview=p.preview.slice(1);
    await mkdir(dest,{recursive:true});
    xml=xml.replace('</urlset>',`  <url><loc>${url}</loc></url>\n</urlset>`);
    await writeFile(path.join(dest,'index.html'),`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · ${p.name} — Kosarevsky</title><link rel="canonical" href="${url}">
<meta name="description" content="${escape(body)}"><meta property="og:title" content="${title} · ${p.name}"><meta property="og:type" content="article">
<meta property="og:url" content="${url}"><meta property="og:description" content="${escape(body)}">
<meta property="og:image" content="https://kosarevsky.dev${id==='anvil'?'/assets/hero/multiverse-poster.webp':preview}">
<link rel="stylesheet" href="/assets/style.css"><link rel="icon" href="/assets/favicon.svg">
<main class="wrap case"><a class="text-link" href="/#project-${id}">← Selected work</a>
<p class="eyebrow">${p.name}</p><h1>${title}</h1><p>${body}</p>
<img src="${preview}" alt="${p.name} preview"><p>${result}</p>
<div class="hero-actions">${external(p.url,labels[p.action],p.name)}<a href="/?map=${slug}#atlas">Find in atlas ↗</a></div>
<a class="all-code" href="${next==='book'?'/#books':'/work/'+notes[next][0]+'/'}">Next · ${project(next)?.name || 'Agent Architecture'} →</a></main></html>`);
  }
  await writeFile(sitemap,xml);
}

const art = {
  anvil: `<div class="trace"><div><small>AGENT ANVIL &nbsp; / &nbsp; OFFLINE TEST</small>
    <strong>refund_missing_order_id</strong>
    <code><b>×</b> issue_refund(<span>UNKNOWN</span>)</code>
    <p>Order verification skipped</p>
    <footer>02 trials &nbsp; <i>01 passed</i> &nbsp; <b>01 failed</b></footer>
  </div></div>`,
  chess: `<div class="chess-diagram">
    <div><small>DAILY PUZZLE</small><strong>What was<br>the last<br>move?</strong></div>
    <div class="board"><i>♚</i><i>♟︎</i><i>♞</i><i>♙</i><i>♔</i></div>
  </div>`,
  aximo: '<div class="technical-art"><span class="technical-label">VOICE → TEXT</span><div class="signal-bars"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><span class="technical-code">Rust / HTTP / WebSocket</span></div>',
  jpeg: '<div class="technical-art"><span class="technical-label">JPEG ↔ NUMPY</span><div class="jpeg-stack"><i></i><i></i><i></i></div><span class="technical-code">decode · encode · inspect</span></div>',
  mcp: '<div class="technical-art"><span class="technical-label">PREVIEW → REFINE → EXPORT</span><div class="pixel-grid"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><span class="technical-code">AlbumentationsX × MCP</span></div>',
};
