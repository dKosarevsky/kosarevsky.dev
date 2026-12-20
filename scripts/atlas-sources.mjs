// Fetch text only. Never run project code, follow README URLs or pass credentials to these hosts.
import { makeAtlas } from '../assets/atlas-data.js';
import { projects } from '../assets/projects.js';
import { setTimeout as delay } from 'node:timers/promises';

const byTopic = [
  'agent-wrangler AI-Talks CU-personal_assistant DALLE-2 BlackFriday-GPTs-Prompts albu-mcp albu-tta agent-anvil agent-anvil-action agent-anvil-demo-agent agent-anvil-leaderboard agent-reliability-benchmark agents-forum axiom axiom-edge axiom-prompt-lab laconian',
  'a-move-ago agent-alibi agents-salvo astro-courier zero-corpus spherical-snake starship-janitor',
  'blackhole cha parallel-worlds yu math_modelling modelling_labs opencv_labs',
  'agent-arch agent-patterns-site keys-214 py-typing bmstu_BGQW db_cp edu_blog geekbrains hw_golang infosec_labs iu7 jun myODS SEF_lab algo',
  'animo aximo aximo-voice music-fest',
  'ajpegli lifeboat shapewitness streamsplit ignoreimpact axiom-lct-fsp clipy dentist npx_card parsers video_downloader web-dev zebrate trix AnimaDao animadao-action animadao-core aif aif-core driftdoctor aqualisys',
  'airflow-s dbt_duckdb dtc-de highload_server networks smtp_client',
  'dKosarevsky kosarevsky.dev',
].map(row => row.split(' '));

export const editorial = Object.fromEntries(byTopic.flatMap((ids,group)=>ids.map(id=>[id,group])));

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

const manifests = ['README.md','pubspec.yaml','requirements.txt','scripts/atlas-requirements.txt','package.json','pyproject.toml','Cargo.toml','action.yml','action.yaml'];
export function sourceFiles(paths) {
  const workflows = paths.filter(p=>/^\.github\/workflows\/[\w.-]+\.ya?ml$/.test(p)).sort().slice(0,12);
  const safe = paths.filter(p=>/^(?:[\w-]+\/){0,4}[\w-]+\.(?:py|rs|js|mjs|ts|tsx|jsx)$/.test(p) &&
    !/(^|\/)(?:vendor|build|dist|node_modules|tests?|examples?|migrations|target)\//i.test(p));
  const rank = p => {
    const base=p.split('/').at(-1);
    const relevance=/^(main|cli|lib|index|service|app|pubspec)\./.test(base)?0:
      /api|router|model|server|engine|core|inference|worker|render|parser|adapter/.test(base)?4:10;
    return relevance+p.split('/').length+(/(template|fixture|^docs\/|^scripts\/|^tools\/|^__init__|\/__init__)/.test(p)?14:0);
  };
  const code = safe.filter(p=>!/(^|\/)test_/.test(p)).sort((a,b)=>rank(a)-rank(b) || a.localeCompare(b,'en')).slice(0,5);
  const architecture=safe.filter(p=>/(?:^|\/)(?:scene|domain|routes|controller|storage|pipeline|registry|gateway|runtime)\./.test(p) && !code.includes(p)).sort().slice(0,1);
  const tooling=safe.filter(p=>/^(scripts|tools?)\/(generate|build|render|verify)[-_]/.test(p)).sort().slice(0,1);
  const secondary=paths.filter(p=>/^(?:[\w-]+\/){0,4}(?:pubspec\.yaml|[\w-]+\.(?:dart|sql|glsl|vert|frag|go|kt|cpp|cs|java|swift))$/.test(p) &&
    !/(^|\/)(?:vendor|build|dist|node_modules|tests?|examples?|migrations|target|generated)\//i.test(p))
    .sort((a,b)=>rank(a)-rank(b) || a.localeCompare(b,'en')).slice(0,3);
  const extra = paths.filter(p=>/^(?:[\w-]+\/){1,3}(?:package\.json|pyproject\.toml|Cargo\.toml|requirements\.txt|README\.md|overview\.md|architecture\.md)$/.test(p) &&
    !/(^|\/)(?:vendor|build|dist|node_modules|tests?|examples?|migrations|target)\//i.test(p))
    .sort().slice(0,5);
  const schemas=paths.filter(p=>/^(?:[\w-]+\/){0,3}[\w-]+\.schema\.json$/.test(p) &&
    !/(^|\/)(?:vendor|build|dist|node_modules|tests?|examples?|fixtures|target)\//i.test(p)).sort().slice(0,2);
  const reports = paths.filter(p=>/^(?:lab_\d+\/report|8sem\/networks)\.md$/.test(p)).sort().slice(0,10);
  return [...manifests.filter(p=>paths.includes(p)), ...workflows,...code,...architecture,...tooling.filter(p=>!code.includes(p)),...reports,...extra,...schemas,...secondary.filter(p=>!manifests.includes(p))];
}

export function isStub(paths) {
  return !paths.some(p=>!/(^\.|^LICENSE|^NOTICE|^DCO$|^CONTRIBUTING|^CODE_OF_CONDUCT)/i.test(p));
}

export async function collect(data, metadata, read = readPublic, inventory) {
  const docs = makeAtlas(projects,{...data,knowledge:{topics:editorial}})
    .filter(n=>!n.parent && !['Activity','Gist','Fork'].includes(n.kind))
    .map(n => ({
      label: /^(repo|site):/.test(n.id) ? undefined : n.group,
      created:n.dates?.[0],id:n.id, name:n.name, repo:n.repo, copy:n.copy, language:n.language,
      host:n.links.find(([host])=>host.endsWith('.kosarevsky.dev'))?.[0],
      ...metadata.get(n.repo), files:{},
    }));
  const tasks = [];
  for (const doc of docs) {
    if (doc.repo) {
      tasks.push(async () => {
        const info = inventory && await inventory(doc.repo);
        const paths=Array.isArray(info)?info:info?.paths;
        if (info?.sha) doc.sha=info.sha;
        const files = paths ? sourceFiles(paths) : manifests;
        if (paths) doc.paths=paths.filter(p=>!p.includes('/') && p.length<=40).slice(0,120);

        const tests=(paths||[]).filter(p=>/^(?:[\w-]+\/){0,4}[\w-]+(?:\.test|\.spec)?\.(?:js|py|ts|rs|tsx|mjs)$/.test(p)
          && /(?:^|\/)(?:tests?\/|test_)|\.(?:test|spec)\./.test(p)
          && !/(^|\/)(?:vendor|dist|node_modules|target)\//.test(p)).sort().slice(0,2);
        doc.samples={};
        for (const file of new Set([...files,...tests])) {
          const base = 'https://raw.githubusercontent.com/'+doc.repo+'/'+(doc.sha||'HEAD')+'/';
          const text = await read(base+file);
          if (text) (tests.includes(file)?doc.samples:doc.files)[file] = text;
        }
        if (paths) doc.stub = isStub(paths) || (isStub(paths.filter(p=>p!=='README.md')) &&
            (doc.files['README.md'] || '').trim().length<30 && !doc.description);
      });
    }
    if (doc.host && data.sites.some(s=>doc.host===s+'.kosarevsky.dev')) {
      tasks.push(async () => { doc.html = await read('https://'+doc.host+'/',true); });
    }
  }
  await Promise.all(Array.from({length:6},async () => {
    while (tasks.length) await tasks.shift()();
  }));
  for (const d of docs) if (d.html) d.stub=false;
  const readmes = docs.filter(d=>d.files['README.md']).length;
  console.log('Semantic inputs: %d projects, %d READMEs, %d supporting files, %d websites',docs.length,readmes,
    docs.reduce((count,d)=>count+Object.keys(d.files).length,0)-readmes,docs.filter(d=>d.html).length);
  if (docs.length > 30 && readmes < 10) throw Error('Insufficient public documents for the atlas');
  return docs;
}
