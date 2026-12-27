import * as index from './atlas-index.js';

export const groups = [
  ['AI & agents', '#c8ff64'], ['Games', '#ffae78'], ['Research', '#70deff'],
  ['Books & learning', '#fdd577'], ['Music & voice', '#ff93c5'], ['Tools', '#94aaff'],
  ['Data & systems', '#61e5bb'], ['Open source', '#c3a1ff'],
];

const notes = {
  'agent-arch': ['Agent Architecture', 'A practical book about designing AI agents.'],
  'agent-patterns-site': ['AI Agent Design Patterns', 'A book in English and Russian with runnable Python experiments.', 'https://agent-axiom.github.io/agent-patterns-site/'],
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
  animo: ['Animo', 'Design for a local speech synthesizer. Currently in the planning stage.'],
  'agent-anvil-action': ['Anvil Action', 'Run Agent Anvil in GitHub Actions.'],
  'agent-anvil-leaderboard': ['Anvil Leaderboard', 'Explore submissions for Agent Anvil.'],
  'agent-anvil-demo-agent': ['Anvil Demo Agent', 'A reference agent for leaderboard submissions.'],
  ignoreimpact: ['IgnoreImpact', 'See which files your Docker build includes or leaves out.'],
  'axiom-prompt-lab': ['Axiom Prompt Lab', 'Benchmarks for compact prompts.'],
  'aximo': ['Aximo'], 'shapewitness': ['ShapeWitness', '', 'https://pypi.org/project/shapewitness/'],
  streamsplit: ['StreamSplit', '', 'https://www.npmjs.com/package/@agent-axiom/streamsplit'],
};

export const paths = [
  ['agent-arch','search-arch','Search agent architecture'],
  ['agent-arch','agent-anvil','Designing and testing agents'],
  ['agent-alibi','agents-salvo','Games for humans and agents'],
  ['orbit','astro-courier','From orbital mechanics to a space game'],
  ['streamsplit','shapewitness','Compact test fixtures'],
  ['modelling_labs','math_modelling','Modelling coursework'],
];

export function connections(nodes, knowledge = index.knowledge) {
  const ids = new Set(nodes.filter(n=>!n.stub).map(n => n.id));
  const edges = new Map();
  function add(a,b,kind,weight,...detail) {
    if (!ids.has(a) || !ids.has(b) || a === b) return;
    const key = [a,b].sort().join('|');
    if (!edges.has(key)) edges.set(key, [a,b,kind,weight,...detail]);
  }
  for (const edge of knowledge?.edges || []) add(...edge);
  for (const [a,b,why] of paths) add(a,b,'domain',80,why);
  return [...edges.values()].sort((a,b)=>b[3]-a[3]);
}

function special([a,,kind,weight,detail], from) {
  if(kind==='similar')return (weight<65?'Hypothesis':'E5 suggestion')+(detail?' · '+detail:'');
  if(kind==='inspired' && detail?.includes('/case-studies/'))return a===from?'Case inspired by':'Inspired a case in';
}

function describe(edge, from) {
  const [a,,kind,,detail]=edge;
  return special(edge,from) || {
    case:a===from?'Studies a case from':'Featured in a case study',
    documents:a===from?'Documents':'Documented by',method:'Shares a method',
    verifies:a===from?'Verifies':'Verified by',
    experiment:a===from?'Experiments with':'Used in an experiment',
    evaluates:a===from?'Evaluates':'Evaluated by',
    demonstrates:a===from?'Demonstrates':'Demonstrated by',
    competes:'Competes with','shares-domain':'Shares a domain',
    teaches:a===from?'Teaches':'Taught in',
    explores:a===from?'Explores':'Explored in',
    archived:'Observed in this month',
    depends: a === from ? 'Depends on' : 'Required by',
    optional: a === from ? 'Optional dependency' : 'Optional component of',
    imports: a === from ? 'Imports' : 'Imported by',
    uses: a === from ? 'Uses' : 'Used by',
    part: a === from ? 'Part of' : 'Includes',
    implements: a === from ? 'Implements' : 'Implemented by',
    inspired: a === from ? 'Inspired by' : 'Inspired',
    complements: 'Complements',
    evolved: a === from ? 'Evolved from' : 'Led to',
    extends: a === from ? 'Extends' : 'Extended by',
    documented: a === from ? 'Documented in' : 'Documents',
    tech: a === from ? 'Uses technology' : 'Built with this',
    course: 'Course material',
    concept: a === from ? 'Explores this concept' : 'Project in this concept',
    domain: detail,
    ref: a === from ? 'Links to this project' : 'Links here',
    stack: 'Both use '+detail,
  }[kind];
}

// The seed and tests understand the full vocabulary. Each deployed bundle
// only needs verbs that occur in this release, plus reversible history.
export function vocabulary(k) {
  const kinds=new Set(['archived','course','tech','concept',...k.edges.map(e=>e[2])]);
  return Object.fromEntries([...kinds].filter(t=>!['domain','similar','stack'].includes(t))
    .map(t=>[t,['from','to'].map(id=>describe(['from','to',t],id))]));
}

export function explain(edge,from){
  if(typeof __ATLAS_RELATIONS__==='undefined')return describe(edge,from);
  const [a,,kind,,detail]=edge;
  if(kind==='domain')return detail;
  if(kind==='stack')return 'Both use '+detail;
  const label=special(edge,from);
  if(label)return label;
  return __ATLAS_RELATIONS__[kind][a===from?0:1];
}

// Production coordinates follow the inventory order. Seed data still uses IDs.
export function point(k,id){
  const rows=k?.positions;
  return Array.isArray(rows)?rows[Object.keys(k.topics).indexOf(id)]:rows?.[id];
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
    return { id, dates: dates[i], name: p?.name || title || name, group: fork ? 7 : auto?.group ?? knowledge?.topics?.[id] ?? 7,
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
    // The book's custom domain and GitHub Pages mirror share a published edition.
    const matching = nodes.filter(n => n.kind === 'Repository' &&
      (n.repo.split('/')[1].toLowerCase() === slug ||
       slug==='agent-patterns' && n.repo==='agent-axiom/agent-patterns-site'));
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
  // Canonical projects remain external, including when an activity ages out of search.
  for (const repo of ['google/jpegli','albumentations-team/AlbumentationsX']) {
    if (knowledge?.edges?.some(e=>e[1]===repo) && !activity.includes(repo)) {
      nodes.push({id:repo,repo,name:repo,kind:'Upstream',group:7,parent:'activity',
        links:[['Original project','https://github.com/'+repo]]});
    }
  }
  // Curated placements remain explicit. Automated entries are reclassified on every build.
  for (const node of nodes) {
    if (knowledge?.stubs?.includes(node.id)) node.stub=true;
    const inferred = knowledge?.topics?.[node.id];
    if (inferred != null && (node.id.startsWith('repo:') || node.id.startsWith('site:')) && node.kind !== 'Fork') {
      node.group = inferred;
    }
  }
  for (const n of nodes) {
    if (n.parent || n.stub || ['Activity','Gist','Fork'].includes(n.kind)) continue;
    n.traffic=knowledge?.traffic?.[n.id];
    n.arrived=knowledge?.arrivals?.[1].includes(n.id);
    n.pos=point(knowledge,n.id);
    n.role = knowledge?.formats?.[n.id] || (
      ['dKosarevsky','npx_card'].includes(n.id)?'Profile':n.id==='anima-dao'?'Creative work':n.id==='animo'?'Design':
      ['agent-arch','agent-patterns-site'].includes(n.id)?'Book':
      n.group===1?'Game':n.group===2?'Research':'Project');
  }
  return nodes;
}

// Build a time slice before computing any paths so future nodes cannot leak into a route.
export function snapshot(all, month, knowledge = index.knowledge) {
  const nodes = month ? all.filter(n=>n.dates?.[0] && n.dates[0]<=month) : all;
  const byId = new Map(nodes.map(n=>[n.id,n]));
  const roots = nodes.filter(n=>!n.parent);
  const edges = connections(nodes,knowledge);
  const [since,changes=[]]=knowledge.history||[];
  if (month && since && month>=since) {
    for (const [date,a,b,added] of [...changes].reverse()) {
      if (date<=month || !byId.has(a) || !byId.has(b)) continue;
      const i=edges.findIndex(e=>e.slice(0,2).includes(a) && e.slice(0,2).includes(b));
      if (added && i>=0) edges.splice(i,1);
      if (!added && i<0) edges.push([a,b,'archived',70]);
    }
  }
  const count = edges.length;
  for (const edge of edges) {
    if (edge[2]==='ref' && edge.slice(0,2).includes('iu7')) edge[2]='course';
  }
  for (const edge of edges) {
    edge.digest=knowledge.sources;
    edge.observed=changes.filter(([date,a,b,on])=>on && (!month||date<=month) && edge.slice(0,2).includes(a) && edge.slice(0,2).includes(b)).at(-1)?.[0];
    if (knowledge.reverse?.some(([a,b])=>a===edge[1] && b===edge[0])) edge.both=true;
  }
  for (const proof of knowledge.proofs || []) {
    const edge=edges.find(([a,b])=>a===proof[0] && b===proof[1] || a===proof[1] && b===proof[0]);
    if (edge) {
      (edge.proofs ||= []).push(proof);
      if (edge[0]===proof[1]) edge.both=true;
    }
  }
  const topics = groups.map(([name,color],group)=>({
    name,color,group,hub:true,children:roots.filter(n=>n.group===group),
  }));
  function hubs(table,kind) {
    const result = [];
    for (const [i,[name,ids]] of Object.entries(table || {}).entries()) {
      const [since,entries]=kind==='Technology'?knowledge.toolsSeen||[]:knowledge.seen||[];
      const children = ids.map(id=>byId.get(id)).filter(n=>n && !n.stub &&
        !(month && since && month>=since && kind!=='Ecosystem' && entries?.[name+'|'+n.id]>month));
      if (children.length<(kind==='Technology'?1:2)) continue;
      const group = children[0].group;
      const hub = {name,id:kind+':'+name,kind,group,color:groups[group][1],hub:true,children};
      if (kind==='Concept') {
        hub.section=knowledge.sections?.[i];
        hub.facet=knowledge.types?.[i]||'c';
      }
      if (kind==='Concept' || kind==='Technology') {
        byId.set(hub.id,hub);
        for (const n of children) {
          const tech=kind==='Technology';
          const edge=[n.id,hub.id,tech?'tech':'concept',tech?25:50];
          edge.digest=knowledge.sources;
          edge.frequency=children.length;
          if (tech) {
            edge.slot=ids.indexOf(n.id);
            edge.source=knowledge.tech[name][edge.slot].slice(1);
          }
          else edge.source=[knowledge.evidence?.[i]?.[ids.indexOf(n.id)]||'a'];
          if (!tech) {
            edge.facet=hub.facet;
            edge.cut=!month && knowledge.cuts?.includes(name);
            edge[3]=Math.max(15,76-children.length*4-(edge.source[0]==='a'?12:edge.source[0]==='u'?30:0)
              -(['Databases','Language models','Developer productivity','Web applications','Web APIs'].includes(name)?16:0));
          }
          edges.push(edge);
        }
      }
      result.push(hub);
    }
    return result;
  }
  const concepts = hubs(knowledge.concepts,'Concept');
  const systems = hubs(knowledge.systems,'Ecosystem');
  const collections=concepts.filter(c=>knowledge.collections?.includes(c.name))
    .map(c=>({...c,eligible:knowledge.homes?.includes(c.name),type:'Collection',kind:'Ecosystem',id:'Ecosystem:'+c.name+' collection'}));
  const tech=hubs(Object.fromEntries(Object.entries(knowledge.tech||{}).map(([label,rows])=>
    [label,rows.map(r=>r[0])])),'Technology');
  for (const h of systems) {
    h.type=h.name==='BMSTU'?'Institution':/^(Interactive |Agent Architecture)| collection$/.test(h.name)?'Collection':'Family';
    const twin=concepts.find(c=>c.children.length===h.children.length && c.children.every(n=>h.children.includes(n)));
    if (twin) { h.alias=twin.name; twin.family=h; }
  }
  for (const topic of topics) {
    topic.systems=systems.filter(h=>h.children.filter(n=>n.group===topic.group).length>=2);
  }
  const folders=['Agents & models','Sound & music','Games','Research & culture','Data & vision','Engineering & learning']
    .map((name,i)=>({name,kind:'Field',id:'Field:'+i,color:groups[i][1],group:i,hub:true,
      children:concepts.filter(h=>h.section===i)})).filter(h=>h.children.length);
  return {shifts:knowledge.shifts,toolsSeen:knowledge.toolsSeen,web:knowledge.web,aliases:knowledge.aliases,seen:knowledge.seen,digest:knowledge.sources,nodes,byId,roots,edges,count,topics,concepts,systems,collections,tech,folders,since,changes};
}
