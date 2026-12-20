// Fetch text only. Never run project code, follow README URLs or pass credentials to these hosts.
import { makeAtlas } from '../assets/atlas-data.js';
import { projects } from '../assets/projects.js';
import { setTimeout as delay } from 'node:timers/promises';

export async function readPublic(url, html = false) {
  const origin = new URL(url).origin;
  for (let attempt=0; attempt<3; attempt++) {
    try {
      let next = new URL(url);
      for (let i=0; i<4; i++) {
        if (next.origin !== origin || next.username || next.password) return '';
        const response = await fetch(next, {redirect:'manual',signal:AbortSignal.timeout(12000)});
        if (response.status !== 200) {
          await response.body?.cancel();
          if (html && [301,302,303,307,308].includes(response.status) && response.headers.has('location')) {
            next = new URL(response.headers.get('location'),next);
            continue;
          }
          if (response.status === 429 || response.status >= 500) throw Error('Temporary upstream error');
          return '';
        }
        if (html && !/^text\/html\b/i.test(response.headers.get('content-type'))) {
          await response.body?.cancel();
          return '';
        }
        const chunks = [];
        let length = 0;
        for await (const chunk of response.body) {
          chunks.push(chunk);
          length += chunk.length;
          if (length >= 65536) break;
        }
        return Buffer.concat(chunks).subarray(0,65536).toString('utf8');
      }
      return '';
    } catch {
      if (attempt === 2) {
        if (html) return '';
        throw Error('Could not read public GitHub documents after three attempts');
      }
      await delay(500 * (attempt+1));
    }
  }
}

const manifests = ['README.md','package.json','pyproject.toml','Cargo.toml','action.yml','action.yaml'];
export function sourceFiles(paths) {
  const workflows = paths.filter(p=>/^\.github\/workflows\/[\w.-]+\.ya?ml$/.test(p)).sort().slice(0,12);
  return [...manifests.filter(p=>paths.includes(p)), ...workflows];
}

export async function collect(data, metadata, read = readPublic, inventory) {
  const docs = makeAtlas(projects,data)
    .filter(n=>!n.parent && !['Activity','Gist','Fork'].includes(n.kind))
    .map(n => ({
      label: /^(repo|site):/.test(n.id) ? undefined : n.group,
      id:n.id, name:n.name, repo:n.repo, copy:n.copy, language:n.language,
      host:n.links.find(([host])=>host.endsWith('.kosarevsky.dev'))?.[0],
      ...metadata.get(n.repo), files:{},
    }));
  const tasks = [];
  for (const doc of docs) {
    if (doc.repo) {
      tasks.push(async () => {
        const files = inventory ? sourceFiles(await inventory(doc.repo)) : manifests;
        for (const file of files) {
          const base = 'https://raw.githubusercontent.com/'+doc.repo+'/HEAD/';
          const text = await read(base+file);
          if (text) doc.files[file] = text;
        }
      });
    }
    if (doc.host && data.sites.some(s=>doc.host===s+'.kosarevsky.dev')) {
      tasks.push(async () => { doc.html = await read('https://'+doc.host+'/',true); });
    }
  }
  await Promise.all(Array.from({length:6},async () => {
    while (tasks.length) await tasks.shift()();
  }));
  const readmes = docs.filter(d=>d.files['README.md']).length;
  console.log('Semantic inputs: %d projects, %d READMEs, %d manifests and workflows, %d websites',docs.length,readmes,
    docs.reduce((count,d)=>count+Object.keys(d.files).length,0)-readmes,docs.filter(d=>d.html).length);
  if (docs.length > 30 && readmes < 10) throw Error('Insufficient public documents for the atlas');
  return docs;
}
