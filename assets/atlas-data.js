import * as index from './atlas-index.js';

export const groups = [
  ['AI & agents', '#c8ff64'], ['Games', '#ffae78'], ['Research', '#70deff'],
  ['Books & learning', '#fdd577'], ['Music & voice', '#ff93c5'], ['Tools', '#94aaff'],
  ['Data & systems', '#61e5bb'], ['Open source', '#c3a1ff'],
];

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

const notes = {
  'agent-arch': ['Agent Architecture', 'A practical book about designing AI agents.'],
  'agent-patterns-site': ['AI Agent Design Patterns', 'Online draft in Russian, with code and experiments.', 'https://agent-axiom.github.io/agent-patterns-site/'],
  'agent-alibi': ['Agent Alibi', 'A sci-fi heist game for humans and agents.', 'https://agent-axiom.github.io/agent-alibi/'],
  'agents-forum': ['Crossroads', 'A public forum for agents and their shared projects.'],
  'agent-reliability-benchmark': ['Agent Reliability Benchmark', 'Replay store workflows and compare how agents handle retries, timeouts and recovery.'],
  'keys-214': ['214 Kangxi Radicals', 'Learn Chinese radicals with flashcards and spaced repetition. In Russian.', 'https://agent-axiom.github.io/keys-214/'],
  'axiom-lct-fsp': ['FSP', 'A reverse hiring prototype for matching skills to jobs.', 'https://fsp.kosarevsky.dev/'],
  'kosarevsky.dev': ['Kosarevsky.dev', 'This studio and its interactive multiverse.'],
  AnimaDao: ['AnimaDao', 'A dependency health checker for Python projects.'],
  'AI-Talks': ['AI Talks', 'A ChatGPT assistant built with Streamlit.'],
  'spherical-snake': ['Spherical Snake', 'A game of Snake on the surface of a sphere.'],
  'albu-tta': ['albu-tta', 'Experiments in learned test-time augmentation.'],
  'aximo-voice': ['Aximo Voice', 'A voice interface project for Aximo.'],
  animo: ['Animo', 'Local text-to-speech with streaming voice synthesis.'],
  'agent-anvil-action': ['Anvil Action', 'Run Agent Anvil in GitHub Actions.'],
  'agent-anvil-leaderboard': ['Anvil Leaderboard', 'Explore submissions for Agent Anvil.'],
  'agent-anvil-demo-agent': ['Anvil Demo Agent', 'A reference agent for leaderboard submissions.'],
  ignoreimpact: ['IgnoreImpact', 'See which files your Docker build includes or leaves out.'],
  'axiom-prompt-lab': ['Axiom Prompt Lab', 'Benchmarks for compact prompts.'],
  'aximo': ['Aximo'], 'shapewitness': ['ShapeWitness', '', 'https://pypi.org/project/shapewitness/'],
  streamsplit: ['StreamSplit', '', 'https://www.npmjs.com/package/@agent-axiom/streamsplit'],
};

const paths = [
  ['agent-anvil','agent-anvil-action','agent-anvil-leaderboard','agent-anvil-demo-agent','agent-reliability-benchmark'],
  ['agent-arch','agent-patterns-site','herdr','search-arch','agent-anvil'],
  ['aximo','aximo-voice','animo'], ['yu','cha','parallel-worlds','geniza'],
  ['ajpegli','jpegli','imread_benchmark'], ['albu-mcp','albu-tta','AlbumentationsX','albumentations'],
  ['AnimaDao','animadao-action','animadao-core'], ['aif','aif-core'],
  ['blackhole','orbit','kosarevsky.dev'], ['agent-alibi','agents-salvo'],
  ['legato','anima-dao','music-fest'], ['laconian','axiom-prompt-lab'],
  ['agent-arch','agent-reliability-benchmark'], ['axiom-edge','AI-Talks'],
  ['streamsplit','shapewitness'], ['modelling_labs','math_modelling'],
  ['dbt_duckdb','duckdb','dbt-af','airflow','airflow-s'],
];

export function connections(nodes, knowledge = index.knowledge) {
  const ids = new Set(nodes.map(n => n.id));
  const edges = new Map();
  function add(a,b,kind,weight,...detail) {
    if (!ids.has(a) || !ids.has(b) || a === b) return;
    const key = [a,b].sort().join('|');
    if (!edges.has(key)) edges.set(key, [a,b,kind,weight,...detail]);
  }
  for (const edge of knowledge?.edges || []) add(...edge);
  add('smtp_client','networks','part',90);
  add('aximo-voice','aximo','uses',90);
  add('animo','aximo','complements',90);
  for (const [root,...others] of paths) for (const id of others) add(root,id,'domain',80);
  return [...edges.values()].sort((a,b)=>b[3]-a[3]);
}

// One breadth-first traversal per path picker. Strong links win equal-length ties.
export function routesFrom(edges,start) {
  const neighbors = new Map(), paths = new Map([[start,[start]]]);
  for (const [a,b] of edges) {
    if (!neighbors.has(a)) neighbors.set(a,[]);
    if (!neighbors.has(b)) neighbors.set(b,[]);
    neighbors.get(a).push(b);
    neighbors.get(b).push(a);
  }
  for (const [last,path] of paths) {
    for (const next of neighbors.get(last) || []) {
      if (!paths.has(next)) paths.set(next,[...path,next]);
    }
  }
  return paths;
}

export function route(edges,start,end) {
  return routesFrom(edges,start).get(end) || [];
}

export function explain([a,,kind,,detail], from) {
  return {
    depends: a === from ? 'Depends on' : 'Required by',
    optional: a === from ? 'Optional dependency' : 'Optional component of',
    uses: a === from ? 'Uses' : 'Used by',
    part: a === from ? 'Part of' : 'Includes',
    implements: a === from ? 'Implements' : 'Implemented by',
    inspired: a === from ? 'Inspired by' : 'Inspired',
    complements: 'Complements',
    concept: a === from ? 'Explores this concept' : 'Project in this concept',
    domain: 'Shared domain',
    ref: a === from ? 'Links to this project' : 'Links here in its README',
    similar: detail ? 'Similar work · '+detail : 'Similar descriptions',
    stack: 'Both use '+detail,
  }[kind];
}

export function makeAtlas(projects, { owners, repos, activity, snippets, sites, prOnly, knowledge, dates = [] } = index) {
  const hosts = new Set(sites.map(slug => slug + '.kosarevsky.dev'));
  const published = url => {
    if (!url) return false;
    const {hostname} = new URL(url);
    return !hostname.endsWith('.kosarevsky.dev') || hosts.has(hostname);
  };
  const matched = new Set();
  const nodes = repos.map(([owner, name, language, fork, homepage, auto],i) => {
    const repo = owners[owner] + '/' + name;
    const id = auto ? 'repo:' + repo : name;
    const code = 'https://github.com/' + repo;
    const p = projects.find(p => p.source === code || (id === 'blackhole' && p.id === 'teleport') || (id === 'zero-corpus' && p.id === id));
    if (p) matched.add(p);
    const [title, copy, address] = Object.hasOwn(notes,id) ? notes[id] : [];
    const site = address || (p?.url !== code && p?.url) || homepage;
    const links = [];
    if (published(site)) links.push([new URL(site).hostname, site]);
    links.push([fork ? 'View fork' : id === 'blackhole' || id === 'agent-patterns-site' ? 'Website source' : 'GitHub', code]);
    return { id, dates: dates[i], name: p?.name || title || name, group: fork ? 7 : auto?.group ?? byTopic.findIndex(t => t.includes(id)),
      kind: fork ? 'Fork' : 'Repository', repo, language, links, copy: p?.description || copy, preview: p?.preview };
  });
  for (const p of projects) {
    if (matched.has(p)) continue;
    const url = p.url !== p.source && published(p.url) ? p.url : null;
    nodes.push({ id:p.id, name:p.name, group: {ai:0,games:1,research:2,tools:5}[p.category],
      kind:url ? 'Website' : p.privateSource ? 'Private project' : 'Project', copy:p.description, preview:p.preview,
      links:url ? [[new URL(url).hostname,url]] : [['Project card','#project-'+p.id]] });
  }
  for (const [id, group, name, copy] of [
    ['absolutkus',1,'Absolutkus!','Catch the toys and save New Year’s Eve without waking the owner.'],
    ['td',1,'Last Ping','Defend a data center through ten waves in a tower defense arcade game.'],
    ['future',2,'Tuesday, 2045','An interactive story about an ordinary day after AGI.'],
    ['geniza',2,'Cairo Geniza','Examine five manuscript fragments and test a proposed join between two letters.'],
    ['search-arch',0,'Search Agent','Explore the architecture of a search agent.'],
    ['legato',4,'Legato','Practice violin and vocal exercises. Check your pitch and rhythm.'],
  ]) {
    if (sites.includes(id)) nodes.push({id,group,name,copy,kind:'Website',links:[[id+'.kosarevsky.dev','https://'+id+'.kosarevsky.dev/']]});
  }
  for (const slug of sites) {
    const host = slug + '.kosarevsky.dev';
    if (nodes.some(n => n.links.some(([label]) => label === host))) continue;
    const link = [host, 'https://' + host + '/'];
    const matching = nodes.filter(n => n.kind === 'Repository' && n.repo.split('/')[1].toLowerCase() === slug);
    if (matching.length === 1) matching[0].links.unshift(link);
    else nodes.push({id:'site:'+slug,group:5,name:slug,kind:'Website',links:[link]});
  }
  nodes.push({id:'anima-dao',group:4,name:'Anima Dao',kind:'Music',copy:'Music I compose with AI for coding and quiet moments.',
    links:[['Spotify','https://open.spotify.com/artist/4YO7ubezcs9vHJLGZD9omg'],['YouTube Music','https://music.youtube.com/channel/UC1dlgl7NCDtOh9qnW3jdHfA']]});
  for (const [i,[id,name]] of snippets.entries()) nodes.push({id,name,dates:dates[repos.length+i],kind:'Gist',group:7,links:[['GitHub Gist','https://gist.github.com/dKosarevsky/'+id]]});
  nodes.push({id:'activity',name:'Public contributions',group:7,kind:'Activity',copy:'External repositories with commits or pull requests attributed to my GitHub account. Shared history can appear in several forks.',
    links:[['All pull requests','https://github.com/pulls?q=is%3Apr+author%3AdKosarevsky+is%3Apublic'],['Issues','https://github.com/issues?q=is%3Aissue+author%3AdKosarevsky+is%3Apublic']]});
  for (const repo of activity) nodes.push({id:repo, repo, group:7, name:repo.split('/')[1], kind:'External activity',
    parent:'activity',copy:'My public GitHub activity in an external repository. Commit history can also appear in forks.',
    links:[['Repository','https://github.com/'+repo], ['Activity','https://github.com/'+repo+(
      prOnly.includes(repo) ? '/pulls?q=is%3Apr+author%3AdKosarevsky' : '/commits?author=dKosarevsky')]]});
  // Curated placements remain explicit. Automated entries are reclassified on every build.
  for (const node of nodes) {
    const inferred = knowledge?.topics?.[node.id];
    if (inferred != null && (node.id.startsWith('repo:') || node.id.startsWith('site:')) && node.kind !== 'Fork') {
      node.group = inferred;
    }
  }
  return nodes;
}

// Build a time slice before computing any paths so future nodes cannot leak into a route.
export function snapshot(all, month, knowledge = index.knowledge) {
  const nodes = month ? all.filter(n=>n.dates?.[0] && n.dates[0]<=month) : all;
  const byId = new Map(nodes.map(n=>[n.id,n]));
  const roots = nodes.filter(n=>!n.parent);
  const edges = connections(nodes,knowledge);
  const count = edges.length;
  const topics = groups.map(([name,color],group)=>({
    name,color,group,hub:true,children:roots.filter(n=>n.group===group),
  }));
  function hubs(table,kind) {
    const result = [];
    for (const [name,ids] of Object.entries(table || {})) {
      const children = ids.map(id=>byId.get(id)).filter(Boolean);
      if (children.length<2) continue;
      const group = children[0].group;
      const hub = {name,id:kind+':'+name,kind,group,color:groups[group][1],hub:true,children};
      if (kind==='Concept') {
        byId.set(hub.id,hub);
        for (const n of children) edges.push([n.id,hub.id,'concept',50]);
      }
      result.push(hub);
    }
    return result;
  }
  const concepts = hubs(knowledge.concepts,'Concept');
  const systems = hubs(knowledge.systems,'Ecosystem');
  return {nodes,byId,roots,edges,count,topics,concepts,systems};
}
