import { writeFile, appendFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import {feedback} from './atlas-feedback.mjs';
import { assess,stabilize,routeAudit } from './atlas-quality.mjs';
import { delivery,compact } from './atlas-delivery.mjs';
import { paths as curated } from '../assets/atlas-data.js';
import { collect } from './atlas-sources.mjs';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import * as seed from '../assets/atlas-index.js';

const domain = 'kosarevsky.dev';
const github = 'https://api.github.com';
const cf = 'https://api.cloudflare.com/client/v4';
const { owners } = seed;
const byName = (a,b) => a[1].localeCompare(b[1], 'en');
const isOwner = login => owners.some(o => o.toLowerCase() === login.toLowerCase());

async function request(url, token) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
        signal: AbortSignal.timeout(20000), redirect: 'error',
      });
      if (res.status === 409 && new URL(url).pathname.endsWith('/commits')) return [];
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const body = await res.json();
      if (body.incomplete_results === true) throw new Error('GitHub search timed out');
      return body;
    } catch (err) {
      if (attempt === 2) throw new Error(new URL(url).hostname + ' request failed: ' + err.message);
      await delay(2000 * (attempt + 1));
    }
  }
}

export async function pages(path, get) {
  const rows = [];
  for (let page = 1; page <= 100; page++) {
    const url = new URL(github + path);
    url.searchParams.set('per_page', 100);
    url.searchParams.set('page', page);
    const data = await get(url.href);
    if (Array.isArray(data)) {
      rows.push(...data);
      if (data.length < 100) return rows;
    } else {
      if (data.incomplete_results !== false || !Number.isInteger(data.total_count) || !Array.isArray(data.items)) {
        throw new Error('Incomplete GitHub search response');
      }
      rows.push(...data.items);
      if (rows.length >= Math.min(1000, data.total_count)) return rows;
      if (!data.items.length) throw new Error('Truncated GitHub search response');
    }
  }
  throw new Error('GitHub pagination limit exceeded');
}

function homepage(value, sites) {
  if (!URL.canParse(value)) return;
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.port || u.username || u.password || u.search || u.hash) return;
  if (sites.includes(u.hostname.split('.')[0]) && u.hostname.endsWith('.' + domain)
      && u.hostname.split('.').length === 3) return u.href;
  if (owners.some(o => u.hostname === o.toLowerCase() + '.github.io')) return u.href;
}

export function repoRows(rows, index, sites) {
  const result = [];
  for (const r of rows) {
    if (r.private !== false || r.visibility !== 'public' || r.owner?.login !== owners[index]) continue;
    if (!/^[\w.-]+$/.test(r.name) || typeof r.fork !== 'boolean') throw new Error('Malformed repository');
    const base = seed.repos.find(([i,n]) => i === index && n === r.name);
    const row = [index, r.name, r.language || '', Number(r.fork)];
    const site = homepage(r.homepage, sites) || base?.[4];
    if (base && !base[5]) {
      if (site) row.push(site);
    } else {
      // Namespaced keys keep new repositories separate from editorial IDs and other owners.
      row.push(site || null, {group: 7});
    }
    result.push(row);
  }
  if (!result.length) throw new Error('Empty public repository list for ' + owners[index]);
  return result.sort(byName);
}

async function contributions(get) {
  const query = 'author:' + owners[0] + ' is:public -user:' + owners[0] + ' -org:' + owners[1] + ' -org:' + owners[2];
  const commits = await pages('/search/commits?sort=committer-date&q=' + encodeURIComponent(query), get);
  const pulls = await pages('/search/issues?sort=created&q=' + encodeURIComponent('is:pr ' + query), get);
  const external = name => /^[\w-]+\/[\w.-]+$/.test(name) && !isOwner(name.split('/')[0]);
  const activity = new Set(commits.filter(c => c.repository?.private === false)
    .map(c => c.repository.full_name).filter(external));
  const prOnly = new Set();
  for (const pr of pulls) {
    if (!pr.repository_url?.startsWith(github + '/repos/')) continue;
    const name = pr.repository_url.slice((github + '/repos/').length);
    if (!external(name) || activity.has(name)) continue;
    prOnly.add(name);
    activity.add(name);
  }
  return {activity: [...activity].sort(), prOnly: [...prOnly].sort()};
}

// Installation tokens cannot read user gists. Keep anonymous reads on that endpoint only.
export function githubReader(token, read = request) {
  return url => read(url, new URL(url).pathname.endsWith('/gists') ? undefined : token);
}

// Aligned with repository rows followed by gists. Unknown dates are never backfilled.
function months(created, updated) {
  const month = value => /^\d{4}-(0[1-9]|1[0-2])-/.test(value) ? value.slice(0,7) : '';
  const start = month(created), last = month(updated);
  return start ? [start,last >= start ? last : ''] : [];
}

export function releases(start,rows) {
  return Object.keys(activityMonths(start,rows.filter(r=>!r.draft && !r.prerelease).map(r=>r.published_at))).sort();
}

// Keep first observations separate from reconstructed repository creation dates.
// Sparse exceptions keep the common initial observation month cheap to transmit.
export function observations(old,k,docs,month) {
  const valid=s=>typeof s==='string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s) && s<=month;
  const [start,changes={}]=old?.seen||[];
  const base=valid(start)?start:month;
  const extra={};
  for (const [label,ids] of Object.entries(k.concepts)) for (const id of ids) {
    const key=label+'|'+id;
    const first=valid(start) && old.concepts[label]?.includes(id)?(valid(changes[key])?changes[key]:base):month;
    if (first!==base) extra[key]=first;
  }
  k.seen=[base,extra];
  // Track first observations of current technology memberships independently.
  const [since,prior={}]=old?.toolsSeen||[];
  const startTools=valid(since)?since:month;
  const newer={};
  for(const [name,rows] of Object.entries(k.tech||{})) for(const [id] of rows) {
    const key=name+'|'+id;
    const kept=valid(since) && old.tech?.[name]?.some(([p])=>p===id);
    const date=kept?(valid(prior[key])?prior[key]:startTools):month;
    if(date!==startTools) newer[key]=date;
  }
  k.toolsSeen=[startTools,newer];
  // A first sync establishes the baseline. Retain arrivals for the UTC month,
  // without reintroducing projects removed from the public inventory.
  if(old?.topics){
    const incoming=Object.keys(k.topics||{}).filter(id=>!k.stubs?.includes(id) &&
      (!Object.hasOwn(old.topics,id)||old.stubs?.includes(id)||old.arrivals?.[0]===month&&old.arrivals[1].includes(id)));
    if(incoming.length)k.arrivals=[month,incoming];
  }
  k.predictions={};
  k.reviews={};
  for (const {repo,id,stub,label} of docs) {
    if (!repo || stub) continue;
    const record=old?.predictions?.[repo];
    const group=x=>Number.isInteger(x)&&x>=0&&x<=7;
    const kept=Array.isArray(record)&&record.length===3&&valid(record[0])&&record.slice(1).every(group);
    if(kept)k.predictions[repo]=record;
    else if (label==null && group(k.raw?.[repo]) && group(k.topics?.[id])) k.predictions[repo]=[month,k.raw[repo],k.topics[id]];
    // Freeze the first later human judgment independently of subsequent reclassification.
    if (!kept) continue;
    const review=old?.reviews?.[repo];
    if(Array.isArray(review)&&valid(review[0])&&review[0]>=record[0]&&group(review[1]))k.reviews[repo]=review;
    else if(group(label))k.reviews[repo]=[month,label];
  }
  delete k.raw;
}

export function activityMonths(start, commits) {
  const counts = {};
  for (const date of commits) {
    const month = date?.slice(0,7);
    if (start && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month>=start) {
      counts[month]=(counts[month] || 0)+1;
    }
  }
  return counts;
}

export async function githubIndex(sites, get, metadata = new Map()) {
  const repos = [], dates = [];
  for (const [index, login] of owners.entries()) {
    const rows = await pages('/users/' + login + '/repos?type=owner&sort=full_name', get);
    const accepted = repoRows(rows,index,sites);
    for (const [,name,,fork] of accepted) {
      const r = rows.find(r=>r.name===name && r.owner?.login===login && r.private===false && r.visibility==='public');
      dates.push(months(r.created_at,r.pushed_at));
      if (!fork) metadata.set(login+'/'+name,{description:r.description || '',topics:r.topics || []});
    }
    repos.push(...accepted);
  }
  const gists = await pages('/users/' + owners[0] + '/gists', get);
  const snippets = gists.filter(g => g.public === true && g.owner?.login === owners[0] && /^[a-f0-9]+$/.test(g.id))
    .map(g => [g.id, Object.keys(g.files)[0]?.slice(0,96) || 'Gist']).sort((a,b) => a[0].localeCompare(b[0]));
  for (const [id] of snippets) {
    const gist = gists.find(g=>g.id===id);
    dates.push(months(gist.created_at,gist.updated_at));
  }
  return {owners,repos,snippets,dates,sites,...await contributions(get)};
}

// Never include DNS targets, comments, account identifiers or raw responses in the output.
export function candidate(record) {
  if (!['A','AAAA','CNAME','Worker'].includes(record.type) || record.comment?.includes('atlas:hide')) return;
  const slug = record.name?.toLowerCase().split('.')[0];
  if (!slug || record.name !== slug + '.' + domain || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug)) return;
  if (/^(www\d*|mail\d*|mx\d*|smtp|pop3?|imap|webmail|autodiscover|autoconfig|ftp|vpn|ssh|admin|auth|sso|api|internal|private|dev|test|stage|staging|preview|dashboard|monitor|ns\d*)(-|$)/.test(slug)) return;
  if (seed.sites.includes(slug) || record.type === 'Worker' || record.proxied === true ||
      /\.(github\.io|pages\.dev|workers\.dev)\.?$/i.test(record.content) ||
      record.comment?.includes('atlas:public')) return slug;
}

async function publicPage(slug) {
  const origin = 'https://' + slug + '.' + domain;
  try {
    let url = new URL(origin);
    for (let i=0; i<4; i++) {
      const res = await fetch(url, {redirect:'manual',signal:AbortSignal.timeout(8000)});
      await res.body?.cancel();
      if (res.status === 200) return /^text\/html\b/i.test(res.headers.get('content-type'));
      if (![301,302,303,307,308].includes(res.status) || !res.headers.has('location')) return false;
      url = new URL(res.headers.get('location'),url);
      if (url.origin !== origin || url.username || url.password) return false;
    }
  } catch { /* Try newly configured sites again on the next run. */ }
  return false;
}

export async function cloudflare(zone, get, check = publicPage) {
  if (!/^[a-f0-9]{32}$/.test(zone)) throw new Error('Invalid Cloudflare zone ID');
  const names = new Set();
  for (let page=1; ; page++) {
    const data = await get(cf + '/zones/' + zone + '/dns_records?per_page=100&page=' + page);
    const info = data.result_info;
    if (!data.success || !Array.isArray(data.result) || info?.page !== page ||
        !Number.isInteger(info.total_pages) || page > info.total_pages || !data.result.length) {
      throw new Error('Incomplete Cloudflare response');
    }
    for (const r of data.result) {
      const slug = candidate(r);
      if (slug) names.add(slug);
    }
    if (page === info.total_pages) break;
  }
  if (!names.size) throw new Error('No project domains found in Cloudflare');
  const sites = [];
  for (const slug of names) {
    if (seed.sites.includes(slug) || await check(slug)) sites.push(slug);
  }
  return sites.sort();
}

export function serialize(data) {
  return Object.entries(data).map(([key,value]) => 'export const ' + key + ' = ' + JSON.stringify(value) + ';\n').join('');
}

// Compare identifiers only. Never import or evaluate the deployed module.
export function changes(before,after) {
  const sets=k=>[Object.keys(k.topics),k.edges.map(([a,b,t])=>[a,b,t].join('|')),
    Object.keys(k.concepts),Object.keys(k.systems),Object.entries(k.tech||{}).flatMap(([name,rows])=>rows.map(r=>name+'|'+r[0]))].map(a=>new Set(a));
  const old=sets(before);
  return sets(after).map((group,i)=>{
    const previous=old[i];
    const plus=[...group].filter(x=>!previous.has(x)).length;
    return [group.size,plus,previous.size+plus-group.size];
  });
}

// Retain up to 24 monthly observations of automatic links, using current
// public identifiers only. Never copy untrusted live strings into the index.
export function history(previous, current, month) {
  const ids=new Set(Object.keys(current.topics).filter(id=>!current.stubs.includes(id)));
  const key=([a,b])=>[a,b].sort().join('|');
  const live=new Set(current.edges.map(key));
  const first=previous?.history?.[0];
  if (typeof first!=='string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(first) || first>month) return [month,[]];
  const changes=(previous.history[1]||[]).filter(([date,a,b])=>
    typeof date==='string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(date) && date<=month && date>=first && ids.has(a) && ids.has(b));
  const old=new Set(previous.edges.map(key));
  for (const [rows,set,on] of [[previous.edges,live,0],[current.edges,old,1]]) {
    for (const [a,b] of rows) if (ids.has(a) && ids.has(b) && !set.has(key([a,b]))) {
      changes.push([month,a,b,on]);
    }
  }
  const floor=new Date(month+'-01T00:00:00Z');
  floor.setUTCMonth(floor.getUTCMonth()-23);
  const start=[first,floor.toISOString().slice(0,7)].sort()[1];
  return [start,changes.filter(([date])=>date>start).map(([date,a,b,on])=>[date,a,b,Number(on===1)])];
}

async function main() {
  const {CF_ZONE_ID, CF_DNS_TOKEN, GITHUB_TOKEN, GITHUB_OUTPUT, GITHUB_EVENT_NAME} = process.env;
  let sites = seed.sites;
  if (CF_DNS_TOKEN || CF_ZONE_ID) {
    if (!CF_DNS_TOKEN || !CF_ZONE_ID) throw new Error('Cloudflare configuration incomplete');
    sites = await cloudflare(CF_ZONE_ID, url => request(url,CF_DNS_TOKEN));
    console.log('Cloudflare DNS: ' + sites.length + ' project sites');
  } else {
    console.warn('::warning::Cloudflare is not configured. Using reviewed project sites.');
  }
  const metadata = new Map();
  const data = await githubIndex(sites, githubReader(GITHUB_TOKEN), metadata);
  console.log('GitHub: %d repositories, %d gists, %d external repositories',data.repos.length,data.snippets.length,data.activity.length);
  async function inventory(repo) {
    const commits = await request(github+'/repos/'+repo+'/commits?per_page=100',GITHUB_TOKEN);
    if (!commits.length) return {paths:[]};
    const sha=commits[0].sha;
    const treeId=commits[0].commit.tree.sha;
    if (![sha,treeId].every(s=>/^[0-9a-f]{40}$/.test(s))) throw Error('Missing public revision');
    const tree = await request(github+'/repos/'+repo+'/git/trees/'+treeId+'?recursive=1',GITHUB_TOKEN);
    if (tree.truncated) console.warn('Partial file inventory for '+repo);
    if (tree.tree.length) {
      const i = data.repos.findIndex(([owner,name])=>owners[owner]+'/'+name===repo);
      const counts = activityMonths(data.dates[i][0],commits.map(c=>c.commit?.committer?.date));
      const published=releases(data.dates[i][0],await request(github+'/repos/'+repo+'/releases?per_page=30',GITHUB_TOKEN));
      if (published.length || Object.keys(counts).length) data.dates[i].push(counts);
      if (published.length) data.dates[i].push(published);
    }
    return {sha,paths:tree.tree.filter(f=>f.type==='blob').map(f=>f.path)};
  }
  const documents = await collect(data,metadata,undefined,GITHUB_TOKEN ? inventory : undefined);
  data.knowledge = JSON.parse(execFileSync('python3', ['-B','scripts/atlas-model.py',JSON.stringify(curated)], {
    input: JSON.stringify(documents), encoding:'utf8', timeout:120000,
    env: {PATH: process.env.PATH, LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH, ATLAS_MODEL: process.env.ATLAS_MODEL || 'qa/semantic/e5'},
  }));
  const {topics,edges,concepts,systems,cuts} = data.knowledge;
  if (GITHUB_TOKEN && documents.some(d=>d.repo && !d.stub && !data.knowledge.revisions[d.id])) {
    throw Error('Missing revision for a public repository');
  }
  console.log('Shared concepts whose removal would split the non-technology graph:',cuts);
  for (const doc of documents) if (doc.label==null && !doc.stub) console.log('New public project',doc.id,'predicted section',topics[doc.id]);
  console.log('Semantic atlas: %d classifications, %d links, %d concepts, %d ecosystems',
    Object.keys(topics).length,edges.length,Object.keys(concepts).length,Object.keys(systems).length);
  let previous='', baseline;
  if (GITHUB_OUTPUT || process.env.GITHUB_STEP_SUMMARY) {
    const response=await fetch('https://'+domain+'/assets/atlas-index.js',{signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('Cannot preserve public atlas history');
    previous=await response.text();
    baseline=JSON.parse(/^export const knowledge = (.*);$/m.exec(previous)[1]);
    data.knowledge.history=history(baseline,data.knowledge,new Date().toISOString().slice(0,7));
  }
  stabilize(baseline,data.knowledge);
  observations(baseline,data.knowledge,documents,new Date().toISOString().slice(0,7));
  const reviewed=documents.filter(d=>d.label!=null && data.knowledge.predictions[d.repo]);
  console.log('First predictions now reviewed',reviewed.length,'correct',reviewed.filter(d=>data.knowledge.predictions[d.repo][2]===d.label).length);
  const audit=feedback(data.knowledge,baseline,new Date().toISOString().slice(0,7))+' · '+assess(data.knowledge,baseline)+' · '+routeAudit(data);
  const review=audit.match(/Regression review ([^·]+)/)?.[1].trim();
  if(review && review!=='clear')console.warn('::warning::Atlas regression review '+review);
  console.log(audit);
  const source = serialize({...data,knowledge:compact(data.knowledge)});
  if (process.argv.includes('--dry-run')) return;
  await writeFile(new URL('../assets/atlas-index.js',import.meta.url),source);
  if (process.env.GITHUB_STEP_SUMMARY || (GITHUB_EVENT_NAME === 'schedule' && GITHUB_OUTPUT)) {
    try {
      const [right,total,independent,count]=data.knowledge.audit;
      const labels=['Projects','Automatic pairs','Concepts','Ecosystems','Technology memberships'];
      const summary=changes(baseline,data.knowledge).map(([n,plus,minus],i)=>
        '| '+labels[i]+' | '+n+' | +'+plus+' | −'+minus+' |');
      // Keep the concept-level history in the run summaries, off the public index.
      for(const key of ['concepts','collections','homes']){
        const names=k=>key==='concepts'?Object.keys(k?.concepts||{}):k?.[key]||[];
        const before=names(baseline), now=names(data.knowledge);
        const diff=(a,b)=>a.filter(n=>!b.includes(n)).map(n=>n.replace(/[^\w &-]/g,'')).join(', ')||'none';
        summary.push('',key+' added · '+diff(now,before)+' / removed · '+diff(before,now));
      }
      if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY,
        ['## Atlas changes',audit,'','Leave-one-out agreement '+right+'/'+total+' · concept support beyond ID lists '+independent+'/'+count,'','| Index | Current | Added | Removed |','|---|---:|---:|---:|',...summary,''].join('\n'));
    } catch {
      console.warn('Atlas comparison unavailable. Proceeding with validated inputs.');
    }
    if (GITHUB_EVENT_NAME!=='schedule' || !GITHUB_OUTPUT) return;
    const changed = previous !== delivery(source).index;
    await appendFile(GITHUB_OUTPUT,'changed=' + changed + '\n');
    console.log(changed ? 'Atlas changed' : 'Atlas unchanged, skipping deployment');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
