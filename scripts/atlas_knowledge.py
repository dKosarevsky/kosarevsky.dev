"""Infer topics and explainable, bounded links from public project evidence."""
from atlas_semantics import affirmative, communities, TYPES
from collections import Counter, defaultdict
from atlas_intelligence import enrich, ontology, infer_families
from atlas_signals import BOOK, infer, discover, layout, hierarchy
from atlas_imports import import_index
from atlas_discovery import technologies, phrases, families, formats, semantic_groups
from html.parser import HTMLParser
import json
import re
import tomllib

# Order follows groups in atlas-data.js. Keep distinct descriptions for sparse projects.
ANCHORS = [
    'AI agents, large language models, inference, machine learning, chatbots and agent evaluation',
    'A video game you can play, chess puzzle, horror adventure, arcade shooter or multiplayer game',
    'Scientific research, experiments in astronomy, physics, mathematics or historical and cultural studies',
    'Read a book, follow a tutorial, online course, study guide or educational exercises for students',
    'Music composition and sound, songs, musical instruments, audio processing and speech synthesis',
    'Software developer tools, command line utilities, plugins, libraries and productivity applications',
    'Data systems, database queries, pipelines and infrastructure, network services and servers',
]
PATTERNS = [
    r'ai|agents?|llms?|gpt|mcp|transformers|machine learning|chatbot|inference|агент\w*|нейросет\w*',
    r'games?|gaming|gameplay|arcade|puzzle|chess|horror|platformer|platforming|battleship|shooter|roguelike|игр[ауы]|шахмат\w*|хоррор',
    r'science|research|civilizations|mineralogy|physics|simulation|astronomy|solar system|planetary|manuscript|mathematical|math|mathematics|astrophysics|исследован\w*|физик\w*',
    r'books?|learn|courses?|education|tutorial|textbook|exercises|книг\w*|учеб\w*|курс\w*',
    r'music|audio|speech|voice|tts|synthesis|violin|piano|музык\w*|голос\w*|речи',
    r'cli|tools?|toolkit|library|utility|plugin|sdk|command line|утилит\w*|инструмент\w*',
    r'data|database|sql|server|network|infrastructure|pipeline|etl|сервер\w*|баз[аы] данных',
]
RULES = [re.compile(r'\b(?:' + p + r')\b', re.I) for p in PATTERNS]


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.active = False

    def handle_starttag(self, tag, attrs):
        if tag in ('title', 'h1', 'h2', 'p'):
            self.active = True
        if tag == 'meta':
            attrs = dict(attrs)
            if (attrs.get('name') or attrs.get('property')) in ('description','og:description','og:title'):
                self.parts.append(attrs.get('content') or '')

    def handle_endtag(self, tag):
        if tag in ('title','h1','h2','p'):
            self.active = False

    def handle_data(self, data):
        if self.active and data.strip():
            self.parts.append(data.strip())


def clean(text):
    text = re.sub(r'!\[[^\n]*?\]\([^\n]*?\)|https?://\S+|<[^>\n]+>|[\x00-\x1f#*_\[\]|`-]', ' ', text)
    return ' '.join(text.lower().split())


def evidence(doc):
    page = Page()
    page.feed(doc.get('html', ''))
    title = clean(doc['name'] + ' ' + ' '.join(doc.get('topics', [])))
    intro = clean(' '.join([doc.get('copy', ''), doc.get('description',''), *page.parts]))[:750]
    body = clean(' '.join(affirmative(doc['files'].get('README.md','')[:6000])))[:1200]
    if len(intro)<100:
        for file,parser in [('pyproject.toml',tomllib),('Cargo.toml',tomllib),('package.json',json)]:
            try:
                data=parser.loads(doc['files'][file])
                description=data.get('project',data.get('package',data)).get('description')
                if isinstance(description,str):
                    intro+=' '+clean(description)[:180]
            except (KeyError,TypeError,ValueError,AttributeError,RecursionError):
                pass
    if len(body)<200:
        for file,text in sorted(doc['files'].items()):
            if file.endswith(('/overview.md','/architecture.md','/README.md')):
                body+=' '+clean(text[:500])[:200]
                break
    return title, intro, body


def classify(fields, scores):
    title, intro, body = fields
    support = []
    for i, rule in enumerate(RULES):
        weight = sum(w * min(2, len(set(rule.findall(t)))) for t,w in zip(fields, (.24,.23,.09)))
        if i == 0 and re.search(r'\bagents?\b', title) and not rule.search(intro+' '+body):
            weight *= .4
        # Distinguish a game's subject (agents, physics) from its medium.
        if i in (1,3,4) and rule.search(title+' '+intro):
            weight += .28
        if i == 1 and re.search(r'\b(game|gaming|puzzle|platformer|horror|chess|battleship)\b',title+' '+intro):
            weight += .22
        if i == 3 and BOOK.search(intro[:150]):
            weight += 1.1
        if i == 0 and not rule.search(title+' '+intro) and set(rule.findall(body)) <= {'agent','agents'}:
            weight -= .15
        if i == 0 and re.search(r'\bmcp\b',title):
            weight += .35
        support.append(float(scores[i]) + weight)
    best, second = sorted(range(len(support)), key=support.__getitem__, reverse=True)[:2]
    # A name alone is weak evidence unless it contains an explicit domain term.
    if support[best] < .32 or (not RULES[best].search(' '.join(fields)) and
                               (len(intro+body) < 30 or support[best]-support[second] < .045)):
        return 7
    return best


def packages(files):
    result = {}
    for filename, ecosystem in [('pyproject.toml','pip'), ('package.json','npm'), ('Cargo.toml','cargo')]:
        if filename not in files:
            continue
        try:
            raw = files[filename]
            if ecosystem == 'npm':
                data = json.loads(raw)
                name = data.get('name')
                deps = set(data.get('dependencies',{})) | set(data.get('peerDependencies',{})) | set(data.get('optionalDependencies',{}))
            elif ecosystem == 'cargo':
                data = tomllib.loads(raw)
                name = data.get('package',{}).get('name')
                deps = {d.get('package', dep) if isinstance(d,dict) else dep
                        for dep,d in data.get('dependencies',{}).items()}
            else:
                data = tomllib.loads(raw)
                poetry = data.get('tool',{}).get('poetry',{})
                project = data.get('project',{})
                name = project.get('name') or poetry.get('name')
                deps = set(poetry.get('dependencies',{})) - {'python'}
                requirements = list(project.get('dependencies',[]))
                for extra in project.get('optional-dependencies',{}).values():
                    requirements.extend(extra)
                for dep in requirements:
                    match = re.match(r'[\w.-]+', dep.strip())
                    if match:
                        deps.add(match[0])
            def key(value):
                if not isinstance(value,str) or not re.fullmatch(r'[@\w./-]{1,80}',value):
                    return None
                return ecosystem + ':' + (re.sub(r'[_.-]+','-',value.lower()) if ecosystem == 'pip' else value)
            result[ecosystem] = (key(name),set(filter(None,map(key,deps))))
        except (AttributeError, ValueError, TypeError, RecursionError):
            continue  # Malformed or truncated optional manifest
    return result


def public_lines(text):
    # Preserve line numbers while excluding placeholders and example payloads.
    fence = ''
    for line in text.splitlines():
        stripped=line.lstrip()
        if stripped.startswith(('~~~',chr(96)*3)):
            if not fence or stripped.startswith(fence):
                fence='' if fence else stripped[:3]
            yield ''
        elif fence or re.search(r'(?:/runs/123456789\b|<[^>]*placeholder[^>]*>|^\s*(?:example|template|placeholder)\s*:)',line,re.I):
            yield ''
        else:
            yield line


def build(docs, similarity, curated=()):
    original=[evidence(d) for d in docs]
    fields = [[f[0], ' '.join(affirmative(f[1])),*f[2:]] for f in original]
    texts = [re.sub(r'\b(?:axiom|labs?|bmstu|github|badges?|license)\b', '', '. '.join(f)) for f in fields]
    matrix = similarity(texts + ANCHORS)
    topics = {}
    checks = []
    for i, doc in enumerate(docs):
        scores = list(matrix[i][len(docs):])
        # Curated projects also serve as labelled examples for new work.
        for j, exemplar in enumerate(docs):
            label = exemplar.get('label')
            if j != i and not exemplar.get("stub") and label is not None and label < 7 and matrix[i][j] >= .45:
                scores[label] = max(scores[label], float(matrix[i][j]) * .86)
        predicted = 7 if doc.get('stub') else infer(doc, original[i], scores, classify)
        topics[doc['id']] = doc.get('label', predicted)
        if 'label' in doc and not doc.get('stub'):
            checks.append((doc['label'],predicted))
    stubs = [d['id'] for d in docs if d.get('stub')]
    active = [d for d in docs if d['id'] not in stubs]
    fields = [f for d,f in zip(docs,fields) if d['id'] not in stubs]
    rows = [i for i,d in enumerate(docs) if d['id'] not in stubs]
    texts = [texts[i] for i in rows]
    docs = active
    manifests = [packages(d['files']) for d in docs]
    for d, manifest in zip(docs, manifests):
        if d.get('repo') == 'Absolentia/animadao-core':
            manifest.setdefault('pip', ('pip:anima-core',set()))  # PyO3 wheel in the Rust project
    names = Counter(name for m in manifests for name,_ in m.values() if name)
    deps = [set().union(*(values for _,values in m.values())) for m in manifests]
    freq = Counter(dep for items in deps for dep in items)
    concepts = {k:v for k,v in memberships(docs, fields, CONCEPTS).items() if len(v)>1}
    defined=set(concepts)
    discover_topics(concepts,docs)
    tagged=sorted(set(concepts)-defined)
    signals = {d['id']:{c for c,ids in concepts.items() if d['id'] in ids} for d in docs}
    readmes={d['id']:list(public_lines(d['files'].get('README.md','')))[:350] for d in docs}
    docs=[{**d,'files':{p:'\n'.join(affirmative('\n'.join(public_lines(s)))) if p.endswith('.md') else s
                       for p,s in d['files'].items()}} for d in docs]
    # Pre-filter candidate pairs before scanning individual reference lines.
    sources = [' '.join(t.lower() for f,t in d['files'].items()
                        if f.endswith(('.md','.yml','.yaml'))) for d in docs]
    imports = [import_index(d['files']) for d in docs]
    proofs, explicit, suggestions = [], [], []
    def evidence_for(src,dst):
        doc = docs[src]
        hit = reference(doc,docs[dst],manifests[dst],deps[src],names,sources[src])
        if hit:
            yield hit
        for package,_ in manifests[dst].values():
            if not package or names[package]!=1:
                continue
            key = package.replace('_','-') if package.startswith('cargo:') else package
            for file,line in imports[src].get(key,{}).items():
                yield [doc['id'],docs[dst]['id'],'imports',99,file,line]
        if docs[dst].get('repo'):
            pattern = r'https?://github.com/'+re.escape(docs[dst]['repo'])+r'(?=$|[/#?\s)>"\]])'
            for file,text in sorted(doc['files'].items()):
                if file=='README.md' or not file.endswith('.md'):
                    continue
                hit = re.search(pattern,text,re.I)
                if hit:
                    prefix=text[max(0,hit.start()-140):hit.start()]
                    kind='inspired' if re.search(r'inspired by\s+(?:the\s+)?\[?[^\n.!?]{0,80}$',prefix,re.I) else ('case' if '/case-studies/' in file else 'ref')
                    yield [doc['id'],docs[dst]['id'],kind,95,file,text.count('\n',0,hit.start())+1]

    for i, a in enumerate(docs):
        for j in range(i):
            b = docs[j]
            pair = frozenset((a['id'], b['id']))
            verified = sorted([*evidence_for(i,j),*evidence_for(j,i)],key=lambda e:-e[3])
            if verified:
                explicit.append(verified[0])
                proofs.extend(verified[1:])
                continue
            if pair in REVIEWED_OUT:
                continue
            score = float(matrix[rows[i]][rows[j]])
            shared = sorted((d for d in deps[i] & deps[j] if freq[d]<=5 and d not in COMMON),
                            key=lambda d:(freq[d],d))
            common = sorted(signals[a['id']] & signals[b['id']])
            if shared and (common or score >= .66):
                ecosystem, package = shared[0].split(':',1)
                file = MANIFEST[ecosystem]
                lines = [package_line(d['files'][file],ecosystem,package) for d in (a,b)]
                suggestions.append([a['id'],b['id'],'stack',round(70+score*20),package,file,*lines])
            else:
                same_topic = topics[a['id']] == topics[b['id']] != 7
                threshold = (.60 if same_topic else .64) if common else .73
                if (common or same_topic) and score >= threshold and all(
                        len(''.join(texts[k].split()))>=32 for k in (i,j)):
                    suggestions.append([a['id'],b['id'],'similar',round(score*100),*common[:1]])
    # References never compete with guesses for display slots.
    # Avoid inferring direct relationships from the boilerplate of an integration
    # or between two clients of the same tool. Their actual paths already exist.
    consumers = {}
    for a,b,kind,*_ in explicit:
        if kind in ('uses','imports','depends','optional','part'):
            consumers.setdefault(a,set()).add(b)
    integrations = {d['id'] for d in docs if d['id'] in consumers and
                    (d['id'].endswith(('-action','-leaderboard','-demo-agent')) or
                     any(filename in d['files'] for filename in ('action.yml','action.yaml')))}
    degree = Counter()
    selected = []
    for link in sorted(suggestions,key=lambda link:-link[3]):
        a,b = link[:2]
        if link[2]=='stack' and link[4]=='albumentationsx' and link[5]=='pyproject.toml':
            continue  # Already connected through the upstream library and the technology.
        if link[2]=='similar' and (integrations.intersection((a,b)) or
                                   consumers.get(a,set()) & consumers.get(b,set())):
            continue
        if max(degree[a],degree[b]) >= 3:
            continue
        degree.update([a,b])
        selected.append(link)
    systems = ecosystems(docs,fields,explicit+proofs)
    for d,m in zip(docs,manifests):
        if 'pip:albumentationsx' in m.get('pip',(None,set()))[1]:
            line = package_line(d['files']['pyproject.toml'],'pip','albumentationsx')
            if line:
                explicit.append([d['id'],'albumentations-team/AlbumentationsX','depends',100,'pyproject.toml',line])
        if d['id']=='ajpegli':
            readme = d['files'].get('README.md','')
            hit = re.search(r'Google jpegli',readme,re.I)
            if hit:
                explicit.append(['ajpegli','google/jpegli','uses',97,'README.md',readme.count('\n',0,hit.start())+1])
    if 'Albumentations' in systems and any(e[1]=='albumentations-team/AlbumentationsX' for e in explicit):
        systems['Albumentations'].insert(0,'albumentations-team/AlbumentationsX')
    witnesses=defaultdict(list)
    tech = technologies(docs, imports, manifests, package_line, packages, witnesses)
    # Keep enrichment out of the pair scorer: matching a runtime is not a relationship.
    for label, (ids,rule) in ENRICH.items():
        hits = memberships(docs,fields,{label:(ids,rule)}).get(label,[])
        members = list(dict.fromkeys(concepts.get(label,[])+hits))
        if len(members)>1:
            concepts[label]=members
    if 'Web applications' in concepts:
        concepts['Web applications']=[i for i in concepts['Web applications'] if i not in concepts.get('Browser games',[])]
        if len(concepts['Web applications'])<2:
            del concepts['Web applications']
    origins=discover(docs,fields,concepts,{**CONCEPTS,**ENRICH},tech,tagged,imports)
    aliases={}
    auto = phrases(docs,fields,concepts,similarity,aliases)
    for label,ids in auto.items():
        origins[label].update(dict.fromkeys(ids,'e'))
    detail=enrich(docs,concepts,origins,tech,witnesses,readmes)
    semantic_groups(docs,fields,[[matrix[i][j] for j in rows] for i in rows],concepts,systems,origins,auto,explicit+proofs)
    sections=hierarchy(concepts)
    detail['parents']=ontology(concepts,sections)
    for term,label in [('smtp client','SMTP delivery'),('tcp sockets','Socket programming'),
                       ('json schema','Schema contracts'),('telegram login','Telegram sign-in')]:
        if label in concepts:
            aliases.setdefault(term,label)
    detail['aliases']=aliases
    communities(docs,systems,concepts,explicit+proofs)
    infer_families(systems, concepts, explicit+proofs, docs)
    families(concepts, systems, explicit+selected)
    positions=layout(concepts,systems,explicit+selected)
    # A thematic collection with identical members is already navigable as a concept.
    # Store its name only, and restore the view from that concept in the client.
    collections=[name.removesuffix(' collection') for name,ids in systems.items()
                 if name.endswith(' collection') and set(ids)==set(concepts.get(name.removesuffix(' collection'),[]))]
    for name in collections:
        del systems[name+' collection']
    collections=[n for n in collections if n not in {'Service deployment','Web applications','Web APIs','Databases'}]
    # Prefer an established topic over a near-identical inferred subcollection.
    for name,ids in list(systems.items()):
        if not name.endswith(' collection'):
            continue
        subset=set(ids)
        parent=set(concepts.get(name.removesuffix(' collection'),[]))
        for label in collections:
            group=set(concepts[label])
            overlap=len(subset & group)
            if (subset<group or overlap/len(subset | group)>=.75 or
                    (overlap>=2 and subset<=parent and group<parent)):
                del systems[name]
                break
    import networkx as nx
    network=nx.Graph()
    valid={d['id'] for d in docs}
    for a,b,*_ in curated:
        if a in valid and b in valid:
            network.add_edge(a,b)
    for a,b,*_ in explicit+selected:
        network.add_edge(a,b)
    for label,ids in concepts.items():
        network.add_edges_from((('idea',label),i) for i in ids)
    cuts=sorted(v[1] for v in nx.articulation_points(network) if isinstance(v,tuple))
    revisions={d['id']:d['sha'] for d in docs if re.fullmatch('[0-9a-f]{40}',d.get('sha',''))}
    provenance=[''.join(origins[label].get(key,'a') for key in ids) for label,ids in concepts.items()]
    # A singleton suggestion would disappear without the curated members.
    supported=sum(len(row.replace('a','')) for row in provenance if len(row.replace('a',''))>=2)
    audit=[sum(a==b for a,b in checks),len(checks),supported,sum(map(len,provenance))]
    return {'topics':topics,'edges':explicit+selected,'proofs':proofs,'stubs':stubs,
            'tech':tech,'auto':auto,'collections':collections,'cuts':cuts,'revisions':revisions,'formats':formats(docs,[original[i] for i in rows],topics),
            'concepts':concepts,'systems':systems,'evidence':provenance,'audit':audit,
            'types':''.join(TYPES.get(name,'c') for name in concepts),'detail':detail,'sections':sections,'positions':positions}


# Block weak shortcuts and false positives, but allow future explicit evidence.
REVIEWED_OUT = {frozenset(pair.split()) for pair in (
    'animadao-core aif-core','axiom-edge AI-Talks','orbit parallel-worlds','yu parallel-worlds','yu geniza','blackhole orbit','blackhole kosarevsky.dev',
    'legato anima-dao','legato music-fest','agent-arch agent-reliability-benchmark',
    'axiom-prompt-lab agent-anvil','axiom-lct-fsp agents-forum', 'web-dev modelling_labs', 'axiom-prompt-lab AI-Talks',
    'axiom-prompt-lab axiom', 'axiom-prompt-lab axiom-edge', 'anima-dao animo',
    'agent-anvil-demo-agent agent-anvil-action', 'agent-anvil-leaderboard agent-anvil-action',
    'aximo-voice animo', 'animadao-core animadao-action','laconian agent-reliability-benchmark',
)}
COMMON = set(('npm:react npm:react-dom npm:lucide-react npm:vite npm:typescript npm:next '
              'pip:streamlit pip:ty pip:pytest-cov pip:openai pip:ruff pip:mypy pip:click pip:requests pip:httpx pip:numpy pip:pydantic pip:pytest pip:packaging '
              'cargo:serde cargo:serde_json cargo:tokio cargo:anyhow cargo:clap').split())
MANIFEST = {'pip':'pyproject.toml','npm':'package.json','cargo':'Cargo.toml'}


def package_line(text, ecosystem, name):
    word = re.escape(name) if ecosystem!='pip' else r'[-_.]+'.join(map(re.escape,name.split('-')))
    section = ''
    for number,line in enumerate(text.splitlines(),1):
        if ecosystem == 'npm':
            if re.search(r'"'+word+r'"\s*:',line):
                return number
            continue
        if line.startswith('['):
            section = line.strip()
        if ecosystem=='pip' and section=='[project]' and re.match(r'^\s*(?:description|name|keywords|readme)\s*=',line):
            continue
        if not line.lstrip().startswith('#') and re.search(r'(?<![\w.-])'+word+r'(?![\w.-])',line,re.I):
            return number
    return None


def reference(src, target, manifest, deps, names, source):
    def edge(kind, weight, file, regex):
        text = src['files'][file]
        hit = re.search(regex,text,re.I | re.M)
        if hit:
            return [src['id'],target['id'],kind,weight,file,text.count('\n',0,hit.start())+1]

    for package,_ in manifest.values():
        if package in deps and names[package]==1:
            ecosystem,name = package.split(':',1)
            file = MANIFEST[ecosystem]
            text = src['files'][file]
            line = package_line(text,ecosystem,name)
            if line:
                sections = [s.strip() for s in text.splitlines()[:line] if s.startswith('[')]
                optional = sections and sections[-1]=='[project.optional-dependencies]'
                return [src['id'],target['id'],'optional' if optional else 'depends',100,file,line]
    repo = target.get('repo')
    aliases = {'Absolentia/AnimaDao':'anima-dao', 'agent-axiom/aximo':'aximo'}
    if not any(x and x.lower() in source for x in (repo,target.get('host'),aliases.get(repo))):
        return
    refs = [re.escape(x) for x in ('github.com/'+repo if repo else None,target.get('host')) if x]
    if not refs:
        return
    url = r'https?://(?:'+'|'.join(refs)+r')(?=$|[/@#?\s)>"\]])'
    for file in sorted(src['files']):
        if repo and file.endswith(('.yml','.yaml')):
            action = r'uses:\s*[\x22\x27]?'+re.escape(repo)+r'(?:/[\w./-]+)?@'
            pattern = action+'|'+r'(?:default: git\+|uvx|--from|pip install|git clone).*'+url
            if repo=='Absolentia/AnimaDao':
                pattern += r'|(?:from_spec=|uvx|pip install|run:).*?\banima-dao\b'
            match = edge('uses',100 if file.startswith('action.') else 99,file,r'^(?!\s*#).*(?:'+pattern+')')
            if match:
                return match
    file = 'README.md'
    if file not in src['files']:
        return
    for phrase, kind in [(r'\b(?:documents the use of|documents the api of|reference manual for)\b','documents'),
                         (r'\b(?:uses the same method as|shares a method with)\b','method'),
                         (r'\b(?:verifies|tests compliance of|validates the implementation of)\b','verifies'),
                         (r'\b(?:experiments? with|experimental study of)\b','experiment'),
                         (r'\b(?:evaluates?|benchmarks?|measures the performance of)\b','evaluates'),
                         (r'\b(?:demonstrates?|working example of)\b','demonstrates'),
                         (r'\bcompetes? (?:against|with)\b','competes'),
                         (r'\bshares (?:a |the )?domain with\b','shares-domain'),
                         ('evolved from|grew out of|successor to','evolved'), ('extends|extension of','extends'),
                         ('documented in|documentation in','documented'), ('inspired by|вдохновлён','inspired'),('implements?','implements'),
                         (r'\bteaches\b|tutorial for','teaches'),(r'\bexplores\b|case study of','explores'),
                         ('part of','part'), (r'\buvx|install|dependency|dependencies|^run |using ','uses')]:
        match = edge(kind,97,file,r'(?:'+phrase+r').{0,170}'+url)
        if match:
            return match
    if repo=='agent-axiom/aximo' and src['id']=='aximo-voice':
        match = edge('uses',97,file,url+r'.*speech engine')
        if match:
            return match
    if repo=='agent-axiom/aximo':
        match = edge('complements',97,file,r'counterpart to .?aximo\b')
        if match:
            return match
    return edge('ref',96,file,url)


# Controlled vocabulary keeps labels succinct, avoids exposing raw source text.
# Reviewed examples supplement sparse, old repositories. New matches need no ID entry.
CONCEPTS = {
    'Language models': ('fortran axiom-edge AI-Talks agent-reliability-benchmark',r'language model|языков\w* модел'),
    'Agent design': ('agent-arch agent-patterns-site herdr search-arch axiom',r'agent (?:architecture|design|workflows)|архитектур\w* агент'),
    'Agent evaluation': ('agent-reliability-benchmark agent-anvil agent-anvil-action agent-anvil-demo-agent agent-anvil-leaderboard',r'agent eval|оценк\w* агент'),
    'Agent reliability': ('agent-anvil agent-reliability-benchmark agent-arch',r'agent reliability|надёжност\w* агент'),
    'Prompt engineering': ('laconian axiom-prompt-lab',r'prompt engineering|инжиниринг промптов'),
    'Local inference': ('axiom-edge animo aximo',r'local (?:inference|llms?|tts)|on device llm|локальн\w+ модел'),
    'Voice interfaces': ('animo aximo aximo-voice',r'speech to text|text to speech|voice synthesis|синтез реч'),
    'Image processing': ('albu-mcp albu-tta ajpegli opencv_labs',r'albumentationsx?|image augmentation|opencv|обработк\w+ изображен'),
    'Space & physics': ('blackhole orbit',r'solar system|black holes?|чёрн\w+ дыр|космолог'),
    'Cultural history': ('yu cha geniza parallel-worlds',r'civilizations|cultural history|манускрипт|цивилизац'),
    'Software testing': ('streamsplit shapewitness agent-anvil',r'property based testing|regression testing|тестировани\w* по\b'),
    'Dependency analysis': ('AnimaDao animadao-core animadao-action',r'dependency health|dependency analysis|анализ зависимост'),
    'Music': ('anima-dao legato',r'\b(?:music composition|songs|violin|музык\w*)\b'),
    'Agent games': ('agent-alibi agents-salvo',r'agent mode|human and ai player'),
    'Data pipelines': ('airflow-s dtc-de',r'data pipeline|data engineering|\betl\b'),
    'Browser games': ('a-move-ago agents-salvo agent-alibi zero-corpus alpha-surgeon auric astro-courier absolutkus td',r'browser game|браузерн\w+ игр'),
    'Puzzle & strategy': ('a-move-ago agents-salvo td',r'chess|puzzle game|tower defense'),
    'Narrative worlds': ('zero-corpus future agent-alibi',r'branching narrative|сюжетн\w+ хоррор'),
    'Arcade games': ('spherical-snake astro-courier auric absolutkus td',r'arcade game|platformer'),
    'Chinese culture': ('yu cha keys-214',r'kangxi|yunnan|китайск\w+ культур'),
    'Interactive visualization': ('blackhole orbit parallel-worlds kosarevsky.dev',r'interactive visualization|интерактивн\w+ визуализац'),
    'Computer vision': ('bmstu_BGQW zebrate opencv_labs albu-mcp albu-tta',r'computer vision|deepfake|cyclegan'),
    'Developer productivity': ('lifeboat ignoreimpact herdr axiom',r'developer productivity|coding workflow'),
    'Rust & Python': ('',r'pyo3|rust bindings for python'),
    'Data validation': ('aqualisys',r'data validation|data quality'),
    'Text processing': ('clipy algo',r'text processing|word count'),
    'Programming exercises': ('algo geekbrains jun hw_golang trix web-dev',r'programming exercises|домашние задания курса'),
    'Agent collaboration': ('agents-forum',r'multi agent collaboration|agent collaboration'),
    'Service deployment': ('airflow-s music-fest web-dev',r'deploy with docker compose'),
    'Network programming': ('networks smtp_client highload_server',r'network programming|сетев\w+ программирован'),
    'Data collection': ('parsers video_downloader',r'web scraping|web crawler'),
    'Data science': ('myODS dtc-de',r'data science|exploratory data analysis'),
    'Deep learning': ('bmstu_BGQW zebrate',r'deep learning|глубок\w+ обучен'),
    'Modelling': ('math_modelling modelling_labs',r'mathematical modelling|математическ\w* моделирован'),
}
ENRICH = {
    'Personal profiles': ('dKosarevsky npx_card kosarevsky.dev',r'personal portfolio|profile readme'),
    'Python learning': ('py-typing algo trix',r'python (?:typing|exercises|course)'),
    'Speech recognition': ('aximo aximo-voice',r'speech recognition|speech to text'),
    'Voice & sound': ('legato animo aximo',r'pitch detection|voice synthesis|speech recognition'),
    'Generative audio': ('anima-dao animo',r'text to speech|music generation'),
    'Schema inference': ('aif aif-core',r'schema inference|вывод схем'),
    'Image augmentation': ('',r'image augmentation|test time augmentation'),
    'Space & flight': ('orbit astro-courier',r'orbital mechanics|space simulation'),
    'Interactive storytelling': ('future parallel-worlds zero-corpus yu cha',r'interactive story|guided journeys'),
    'Multiplayer': ('agent-alibi agents-salvo',r'\bmultiplayer\b'),
    'Digital humanities': ('geniza parallel-worlds keys-214',r'manuscript fragments|digital humanities'),
    'Scientific storytelling': ('blackhole orbit yu',r'scientific storytelling'),
    'Interactive atlases': ('parallel-worlds orbit',r'interactive atlas'),
    'LLM evaluation': ('laconian axiom-prompt-lab agent-reliability-benchmark',r'llm (?:evaluation|benchmark)'),
    'Agent tools': ('albu-mcp agent-anvil',r'agent tools|tool using agents'),
    'Reproducible fixtures': ('shapewitness streamsplit',r'failure fixtures'),
    'Data engineering': ('dtc-de airflow-s aqualisys',r'data engineering'),
    'Image decoding': ('ajpegli',r'image decoding|jpeg decoder'),
    'Parser testing': ('streamsplit',r'parser testing'),
    'Spacetime geometry': ('blackhole',r'spacetime geometry|wormhole'),
}
SYSTEMS = {
    'Agent Architecture': ('agent-arch agent-patterns-site search-arch herdr',r'\bagent architecture book\b'),
    'Interactive Games': ('a-move-ago agent-alibi agents-salvo zero-corpus alpha-surgeon auric astro-courier absolutkus td spherical-snake',r'browser game|arcade game'),
    'AIF': ('aif aif-core',r'\binterface foundry\b'),
    'Agent Anvil': ('agent-anvil',r'\bagent anvil\b'),
    'AnimaDao': ('AnimaDao animadao-core animadao-action',r'\banimadao\b'),
    'Voice AI': CONCEPTS['Voice interfaces'],
    'Albumentations': ('albu-tta albu-mcp',r'\balbumentationsx\b'),
    'Interactive research': ('yu cha geniza parallel-worlds orbit blackhole',r'interactive (?:research|atlas)|интерактивн\w* исследован'),
    'BMSTU': ('iu7',r'\bbmstu\b|мгту им'),
}


def memberships(docs, fields, vocabulary):
    result = {}
    for label,(seeds,pattern) in vocabulary.items():
        ids = [d['id'] for d,f in zip(docs,fields)
               if d['id'] in seeds.split() or (d['id']!='kosarevsky.dev' and
                   re.search(pattern,' '.join(f[:2])+' '+f[2][:200]))]
        if ids:
            result[label] = ids
    return result


def discover_topics(concepts,docs):
    # Recurrent, specific GitHub labels can introduce new concepts. Skip generic
    # tags, duplicate member sets and labels already covered by an existing hub.
    labels = {}
    for doc in docs:
        for tag in set(doc.get('topics',[])):
            if re.fullmatch('[a-z]{3,}(-[a-z]{3,}){1,2}',tag) and len(tag)<=23:
                labels.setdefault(tag,[]).append(doc['id'])
    limit=len(concepts)+6
    for tag,ids in sorted(labels.items(),key=lambda item:(-len(item[1]),item[0])):
        if len(concepts)>=limit:
            break
        if len(ids)<2 or any(set(ids)<=set(group) for group in concepts.values()):
            continue
        concepts.setdefault(tag.replace('-',' ').capitalize(), ids)


def ecosystems(docs,fields,edges):
    groups = memberships(docs,fields,SYSTEMS)
    # Extend known families with directly evidenced integrations. Discover new families
    # around ungrouped tools that have two or more independent consumers.
    assigned = {id for ids in groups.values() for id in ids}
    for d in docs:
        root = d['id']
        neighbors = {a for a,b,kind,*_ in edges if b==root and kind in ('uses','imports','depends','optional','part','implements')}
        if root=='iu7':
            neighbors.update(b if a==root else a for a,b,*_ in edges if root in (a,b))
        if not neighbors:
            continue
        family = next((name for name,ids in groups.items() if root in ids),None)
        fresh = sorted(neighbors-assigned)
        if not family and len(fresh)>=2 and d['name'] not in groups:
            family = d['name']
            groups[family] = [root]
            assigned.add(root)
        if family:
            groups[family].extend(fresh)
            assigned.update(fresh)
    # Unassigned, densely linked projects can form new communities even if no
    # single component has two direct consumers. Never infer an edge from a cluster.
    import networkx as nx
    graph = nx.Graph()
    for a,b,kind,weight,*_ in edges:
        if a not in assigned and b not in assigned and kind not in ('similar','stack'):
            graph.add_edge(a,b,weight=weight)
    if graph.size():
        for members in nx.community.louvain_communities(graph, seed=42):
            sub = graph.subgraph(members)
            if len(members)<3 or nx.density(sub)<.6:
                continue
            center = min(members,key=lambda n:(-sub.degree(n),n))
            name = next(d['name'] for d in docs if d['id']==center)
            groups.setdefault(name+' network',sorted(members))
    return {label:ids for label,ids in groups.items() if len(ids)>1}
