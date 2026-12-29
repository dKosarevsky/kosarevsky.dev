import assert from 'node:assert/strict';
import {details} from './atlas-delivery.mjs';
import { readFile, readdir, stat, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SourceTextModule } from 'node:vm';
import { projects, filterProjects } from '../assets/projects.js';
import { tours } from '../assets/tours.js';
import { picks } from './studio.mjs';
import { editorial } from './atlas-sources.mjs';
import { makeAtlas, groups, connections } from '../assets/atlas-data.js';
import { repos, owners, sites, snippets, activity, knowledge, dates } from '../assets/atlas-index.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (name) => readFile(path.join(root, name), 'utf8');
const html = await read('index.html');
assert.match(html, /<html lang="en">/, 'The site must be in English');
const app = await read('assets/app.js');
const css = await read('assets/style.css');
const notFound = await read('404.html');
assert.match(notFound, /<html lang="en">/, 'The 404 page must be in English');
assert.doesNotMatch(html + notFound + app + css, /data-(?:lang|i18n)\b|kosarevsky-language|lang=(?:ru|zh)|(?:i18n|locale)\.js/, 'Language switching must be removed');
assert.doesNotMatch(html + notFound + app, /[\p{Script=Cyrillic}\p{Script=Han}]/u, 'Public copy must be English only');
assert.equal(projects.length, 22);
assert.deepEqual(projects.map((p) => p.id), ['chess', 'herdr', 'fortran', 'teleport', 'laconian', 'anvil', 'edge', 'lifeboat', 'orbit', 'yu', 'cha', 'parallel-worlds', 'alpha-surgeon', 'zero-corpus', 'auric', 'astro', 'salvo', 'aximo', 'mcp', 'shapewitness', 'streamsplit', 'jpeg']);
assert.match(html, /<sup>22<\/sup>/);
assert.match(html, /id="project-count">22 PROJECTS</);
assert.equal(new Set(projects.map((p) => p.id)).size, projects.length, 'Project IDs must be unique');
const atlas = makeAtlas(projects);
const atlasIds = new Set(atlas.map(n => n.id));
assert.equal(atlasIds.size, atlas.length, 'Duplicate atlas node');
assert.equal(new Set(picks).size,6);
for(const id of picks) assert.ok(projects.find(p=>p.id===id)?.url,'Missing public pick '+id);
assert.equal(tours.length,3);
for(const tour of tours) {
  assert.equal(new Set(tour.map(([id])=>id)).size,3);
  for(const [id] of tour) {
    const node=atlas.find(n=>n.id===id);
    assert.ok(node?.links[0]?.[1].startsWith('https://'),'Tour needs a public stop '+id);
  }
}
const classified = atlas.filter(n=>!n.parent && !['Activity','Gist','Fork'].includes(n.kind));
assert.deepEqual(new Set(Object.keys(knowledge.topics)), new Set(classified.map(n=>n.id)));
for (const n of classified) {
  assert.equal(knowledge.topics[n.id],n.group,n.id);
  if (n.repo && !n.id.startsWith('repo:')) assert.equal(n.group,editorial[n.id],n.id);
}
assert.equal(dates.length,repos.length+snippets.length);
assert.ok(dates.every(pair=>Array.isArray(pair) && (!pair.length ||
  (/^\d{4}-(0[1-9]|1[0-2])$/.test(pair[0]) && (!pair[1] || pair[1]>=pair[0])))));
assert.equal(new Set(knowledge.edges.map(([a,b])=>[a,b].sort().join('|'))).size,knowledge.edges.length);
for (const [a,b,kind,,file,line] of [...knowledge.edges,...knowledge.proofs]) {
  assert.ok(!knowledge.stubs.includes(a) && !knowledge.stubs.includes(b));
  assert.ok(atlasIds.has(a) && atlasIds.has(b) && a!==b);
  if (!['stack','similar'].includes(kind)) {
    assert.ok(Number.isInteger(line) && line>0);
    assert.ok(/^(?:(?:[\w-]+\/){0,4}[\w-]+\.(?:rs|js|mjs|py|md|ts|tsx|jsx)|README\.md|pyproject\.toml|package\.json|Cargo\.toml|action\.ya?ml|\.github\/workflows\/[\w.-]+\.ya?ml)$/.test(file));
  }
}
assert.equal(knowledge.sections.length,Object.keys(knowledge.concepts).length);
assert.equal(knowledge.types.length,knowledge.sections.length);
assert.match(knowledge.types,/^[dcarpfvbmt]+$/);
for (const [id,links] of Object.entries(details(knowledge.detail).modules)) {
  assert.ok(atlasIds.has(id) && links.length<=4);
  for (const [file,line,target] of links) {
    assert.ok(file!==target && Number.isInteger(line) && line>0);
    for (const path of [file,target]) assert.ok(/^[\w./-]+$/.test(path) && !path.includes('..') && !path.startsWith('/'));
  }
}
for (const [i,ids] of Object.values(knowledge.concepts).entries()) {
  assert.match(knowledge.evidence[i],/^[tfsgaeu]+$/);
  assert.equal(knowledge.evidence[i].length,ids.length);
}
for (const point of Object.values(knowledge.positions)) {
  assert.ok(point.length===2 && point.every(x=>Number.isInteger(x) && Math.abs(x)<=100));
}
for (const rows of Object.values(knowledge.tech)) {
  assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);
  for (const [id,signal,file,line] of rows) {
    assert.ok(atlasIds.has(id) && !knowledge.stubs.includes(id));
    assert.ok(['language','tree','manifest','import','description','test'].includes(signal));
    if (file) assert.ok(/^[\w./-]+$/.test(file) && !file.includes('..') && !file.startsWith('/'));
    if (signal==='import' || signal==='manifest') assert.ok(file && Number.isInteger(line) && line>0);
  }
}
for (const table of [knowledge.concepts,knowledge.systems]) {
  for (const ids of Object.values(table)) {
    assert.equal(new Set(ids).size,ids.length);
    assert.ok(ids.every(id=>atlasIds.has(id)));
  }
}
for (const [a,b,kind,weight] of connections(atlas)) {
  assert.ok(atlasIds.has(a) && atlasIds.has(b) && a!==b);
  assert.ok(['case','documents','method','experiment','verifies','evaluates','demonstrates','competes','shares-domain','teaches','explores','course','evolved','extends','documented','ref','imports','uses','optional','depends','domain','part','complements','implements','inspired','stack','similar'].includes(kind) && weight>0 && weight<=100);
}
assert.deepEqual(owners, ['dKosarevsky','agent-axiom','Absolentia']);
assert.ok(owners.every((_,i) => repos.some(([owner]) => owner === i)));
assert.equal(new Set(repos.map(([i,name]) => i+'/'+name.toLowerCase())).size, repos.length);
assert.equal(atlas.filter(n => n.repo && !n.parent).length, repos.length);
const links = new Set(atlas.flatMap(n => n.links.map(([,href]) => href)));
for (const [owner, name, , fork] of repos) {
  const node = atlas.find(n => !n.parent && n.repo === owners[owner] + '/' + name);
  assert.equal(node.repo, owners[owner] + '/' + name);
  assert.equal(node.kind === 'Fork', Boolean(fork));
  assert.ok(links.has('https://github.com/' + node.repo));
}
for (const n of atlas) {
  assert.ok(groups[n.group] && n.links.length, n.id);
  if (n.parent) assert.ok(atlasIds.has(n.parent));
  for (const [,href] of n.links) {
    if (href.startsWith('#')) assert.ok(projects.some(p => href === '#project-'+p.id));
    else assert.equal(new URL(href).protocol, 'https:');
  }
}
for (const p of projects) assert.ok(atlas.some(n => n.name === p.name), p.name);
const domains = [...links].filter(href => href.startsWith('https:')).map(href => new URL(href).hostname);
assert.ok(sites.length && sites.every(s => /^[a-z0-9-]+$/.test(s)));
assert.deepEqual([...new Set(domains.filter(host => host.endsWith('.kosarevsky.dev')))].sort(),
  sites.map(s => s+'.kosarevsky.dev').sort());
assert.equal(atlas.filter(n => n.kind === 'Gist').length, snippets.length);
assert.equal(atlas.filter(n => n.kind==='External activity').length, activity.length);
assert.ok(atlas.filter(n => n.parent).every(n => n.kind === 'External activity' || n.kind === 'Upstream'));
assert.deepEqual(atlas.find(n => n.id === 'fortran').links.map(([,url]) => url), ['#project-fortran']);
for (const href of links) {
  if (/^https:\/\/github.com\/(agent-axiom|dKosarevsky|Absolentia)\//i.test(href)) {
    assert.ok(repos.some(([i,name]) => href === 'https://github.com/'+owners[i]+'/'+name), 'Unexpected repository URL');
  }
}
console.log('PASS: atlas topics, connections, public repositories, forks, gists and project domains.');
for (const project of projects) {
  assert.ok(['tools', 'games', 'ai', 'research'].includes(project.category));
  assert.ok(!/hackathon/i.test(JSON.stringify(project)), 'Hackathon project detected');
  assert.equal(typeof project.description, 'string', `${project.id}: expected one English description`);
  assert.ok(project.description.trim(), `${project.id}: description is empty`);
  assert.doesNotMatch(project.description, /[\p{Script=Cyrillic}\p{Script=Han}]/u);
  if (project.privateSource) {
    assert.ok(!project.source, `${project.id}: private source repositories must not be linked publicly`);
  }
  if (project.url) {
    assert.ok(['play', 'guide', 'research', 'launch', 'source'].includes(project.action));
    assert.equal(new URL(project.url).protocol, 'https:');
  } else {
    assert.ok(project.privateSource, `${project.id}: a public project needs a destination`);
  }
  if (project.source) {
    assert.equal(new URL(project.source).hostname, 'github.com');
    assert.ok(/^\/(dKosarevsky|agent-axiom)\//.test(new URL(project.source).pathname));
  }
  if (project.preview) await access(path.join(root, project.preview));
}
assert.equal(filterProjects('all').length, projects.length);
for (const category of ['tools', 'games', 'ai', 'research']) {
  assert.ok(filterProjects(category).length > 0);
  assert.ok(filterProjects(category).every((p) => p.category === category));
}
assert.deepEqual(filterProjects('invalid'), []);
assert.equal(filterProjects('games').length, 6);
const surgeon = filterProjects('games').find(p => p.id === 'alpha-surgeon');
assert.equal(surgeon.action, 'play');
assert.equal(surgeon.url, 'https://alpha-surgeon.kosarevsky.dev/');
assert.equal(filterProjects('tools').length, 4);
assert.equal(filterProjects('research').length, 5);
assert.equal(projects.find((p) => p.id === 'teleport').url, 'https://blackhole.kosarevsky.dev/');
assert.equal(projects.find((p) => p.id === 'auric').url, 'https://auricoath.kosarevsky.dev/');
assert.equal(projects.find((p) => p.id === 'zero-corpus').url, 'https://zero-corpus.kosarevsky.dev/');
assert.equal(projects.find((p) => p.id === 'herdr').url, 'https://herdr.kosarevsky.dev/en/');
assert.equal(projects.find((p) => p.id === 'herdr').category, 'ai');
assert.equal(filterProjects('ai').length, 7);
assert.equal(projects.find((p) => p.id === 'laconian').url, 'https://agent-axiom.github.io/laconian/');
assert.equal(projects.find((p) => p.id === 'anvil').url, 'https://github.com/agent-axiom/agent-anvil');
for (const [id, url] of Object.entries({
  edge: 'https://github.com/agent-axiom/axiom-edge',
  lifeboat: 'https://agent-axiom.github.io/lifeboat/',
  yu: 'https://agent-axiom.github.io/yu/en/',
  cha: 'https://agent-axiom.github.io/cha/',
  'parallel-worlds': 'https://agent-axiom.github.io/parallel-worlds/?lang=en',
  astro: 'https://agent-axiom.github.io/astro-courier/',
  shapewitness: 'https://github.com/agent-axiom/shapewitness',
  streamsplit: 'https://github.com/agent-axiom/streamsplit',
})) assert.equal(projects.find((p) => p.id === id).url, url);
assert.ok(projects.find((p) => p.id === 'edge').tags.includes('PROTOTYPE'));
assert.ok(projects.find((p) => p.id === 'lifeboat').tags.includes('PREVIEW'));
assert.ok(!projects.some((p) => p.id === 'book'), 'The book must live outside project filters');
const booksSection = html.match(/<section\b[^>]*id="books"[^>]*>[\s\S]*?<\/section>/)?.[0];
assert.ok(booksSection, 'Books needs its own section');
assert.match(html, /<a href="#books">Books<\/a>/, 'Books needs a navigation link');
assert.match(booksSection, /id="project-book"/, 'Keep the old book anchor working');
assert.match(booksSection, /https:\/\/agent-axiom.github.io\/agent-arch\//);
assert.match(booksSection, /https:\/\/github.com\/agent-axiom\/agent-arch/);
assert.equal([...booksSection.matchAll(/<article\b/g)].length, 2, 'Books must contain two separate entries');
assert.match(booksSection, /id="book-agent-patterns"/);
assert.match(booksSection, /ONLINE DRAFT \/ RUSSIAN \/ 18 CHAPTERS/);
assert.match(booksSection, /href="https:\/\/agent-axiom.github.io\/agent-patterns-site\/"/);
assert.match(booksSection, /href="https:\/\/github.com\/agent-axiom\/agent-patterns-site"/);
assert.doesNotMatch(booksSection, /href="https:\/\/github.com\/agent-axiom\/agent-patterns"/, 'Do not expose the private manuscript repository');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
assert.equal(ids.length, new Set(ids).size, 'Duplicate HTML IDs');
for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
  const reference = match[1];
  if (reference.startsWith('#')) assert.ok(ids.includes(reference.slice(1)), `Broken anchor ${reference}`);
  if (reference.startsWith('./') && reference !== './') await access(path.join(root, reference));
}
for (const match of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) {
  assert.match(match[0], /rel="[^"]*noopener/, 'External link missing noopener');
}
for (const file of (await readdir(path.join(root, 'assets'))).filter((name) => name.endsWith('.js'))) {
  const source = await read(`assets/${file}`);
  new SourceTextModule(source, { identifier: file });
  for (const match of source.matchAll(/from ['"](\.\/[^'"]+)['"]/g)) {
    await access(path.resolve(root, 'assets', match[1]));
  }
}
assert.doesNotMatch(html, /<iframe\b/i, 'External music player must require activation');
assert.match(html, /https:\/\/open.spotify.com\/artist\/4YO7ubezcs9vHJLGZD9omg/);
assert.match(html, /https:\/\/music.youtube.com\/channel\/UC1dlgl7NCDtOh9qnW3jdHfA/);
assert.match(html, /id="load-player"/);
assert.match(css, /prefers-reduced-motion/);
assert.match(css, /:focus-visible/);
assert.equal((await read('CNAME')).trim(), 'kosarevsky.dev');
assert.match(await read('.github/workflows/pages.yml'), /path: \.\/dist/);
async function directoryBytes(directory) {
  let size = 0;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    size += entry.isDirectory() ? await directoryBytes(file) : (await stat(file)).size;
  }
  return size;
}
const bytes = (await stat(path.join(root, 'index.html'))).size + await directoryBytes(path.join(root, 'assets'));
assert.ok(bytes < 1_000_000, `Static payload unexpectedly large: ${bytes}`);
console.log(`PASS: English-only pages, ${projects.length} curated projects, working filter data, local assets/anchors/imports, JS syntax, motion/accessibility hooks.`);
console.log(`HTML + all local assets: ${(bytes / 1024).toFixed(1)} KiB. Project previews are lazy; Spotify requires a click.`);
assert.match(html, /id="multiverse"/);
assert.match(html, /data-node-teleport/);
assert.match(html, /data-node-reset/);
assert.match(html, /data-node-status[^>]*role="status"/);
assert.doesNotMatch(app + html, /initOrb|id="orb"|id="warp"|getContext\(['"]2d/);
await import('./check-multiverse.mjs');
