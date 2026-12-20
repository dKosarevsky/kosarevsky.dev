"""Infer topics and explainable, bounded links from public project evidence."""
from collections import Counter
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
    body = clean(doc['files'].get('README.md','')[:6000])[:1200]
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
        if i == 3 and re.search(r'\b(book|textbook|книга|учебник)\b',intro[:150]):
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


def build(docs, similarity):
    fields = [evidence(d) for d in docs]
    texts = [re.sub(r'\b(?:axiom|labs?|bmstu|github|badges?|license)\b', '', '. '.join(f)) for f in fields]
    matrix = similarity(texts + ANCHORS)
    topics = {}
    for i, doc in enumerate(docs):
        scores = list(matrix[i][len(docs):])
        # Curated projects also serve as labelled examples for new work.
        for j, exemplar in enumerate(docs):
            label = exemplar.get('label')
            if j != i and label is not None and label < 7 and matrix[i][j] >= .45:
                scores[label] = max(scores[label], float(matrix[i][j]) * .86)
        topics[doc['id']] = doc['label'] if 'label' in doc else classify(fields[i], scores)
    manifests = [packages(d['files']) for d in docs]
    for d, manifest in zip(docs, manifests):
        if d.get('repo') == 'Absolentia/animadao-core':
            manifest.setdefault('pip', ('pip:anima-core',set()))  # PyO3 wheel in the Rust project
    names = Counter(name for m in manifests for name,_ in m.values() if name)
    deps = [set().union(*(values for _,values in m.values())) for m in manifests]
    freq = Counter(dep for items in deps for dep in items)
    concepts = {k:v for k,v in memberships(docs, fields, CONCEPTS).items() if len(v)>1}
    discover_topics(concepts,docs)
    signals = {d['id']:{c for c,ids in concepts.items() if d['id'] in ids} for d in docs}
    # Pre-filter candidate pairs before scanning individual reference lines.
    sources = [' '.join(t.lower() for f,t in d['files'].items()
                        if f=='README.md' or f.endswith(('.yml','.yaml'))) for d in docs]
    explicit, suggestions = [], []
    for i, a in enumerate(docs):
        for j in range(i):
            b = docs[j]
            pair = frozenset((a['id'], b['id']))
            verified = [e for src,dst in [(i,j),(j,i)]
                        if (e := reference(docs[src],docs[dst],manifests[dst],deps[src],names,sources[src]))]
            if verified:
                explicit.append(max(verified,key=lambda e:e[3]))
                continue
            if pair in REVIEWED_OUT:
                continue
            score = float(matrix[i][j])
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
        if kind in ('uses','depends','optional','part'):
            consumers.setdefault(a,set()).add(b)
    integrations = {d['id'] for d in docs if d['id'] in consumers and
                    (d['id'].endswith(('-action','-leaderboard','-demo-agent')) or
                     any(filename in d['files'] for filename in ('action.yml','action.yaml')))}
    degree = Counter()
    selected = []
    for link in sorted(suggestions,key=lambda link:-link[3]):
        a,b = link[:2]
        if link[2]=='similar' and (integrations.intersection((a,b)) or
                                   consumers.get(a,set()) & consumers.get(b,set())):
            continue
        if max(degree[a],degree[b]) >= 3:
            continue
        degree.update([a,b])
        selected.append(link)
    return {'topics':topics,'edges':explicit+selected,'concepts':concepts,
            'systems':ecosystems(docs,fields,explicit)}


# Block weak shortcuts and false positives, but allow future explicit evidence.
REVIEWED_OUT = {frozenset(pair.split()) for pair in (
    'axiom-lct-fsp agents-forum', 'web-dev modelling_labs', 'axiom-prompt-lab AI-Talks',
    'axiom-prompt-lab axiom', 'axiom-prompt-lab axiom-edge', 'anima-dao animo',
    'agent-anvil-demo-agent agent-anvil-action', 'agent-anvil-leaderboard agent-anvil-action',
    'aximo-voice animo', 'animadao-core animadao-action','laconian agent-reliability-benchmark',
)}
COMMON = set(('npm:react npm:react-dom npm:lucide-react npm:vite npm:typescript npm:next '
              'pip:ty pip:pytest-cov pip:openai pip:ruff pip:mypy pip:click pip:requests pip:httpx pip:numpy pip:pydantic pip:pytest pip:packaging '
              'cargo:serde cargo:serde_json cargo:tokio cargo:anyhow cargo:clap').split())
MANIFEST = {'pip':'pyproject.toml','npm':'package.json','cargo':'Cargo.toml'}


def package_line(text, ecosystem, name):
    word = re.escape(name) if ecosystem!='pip' else r'[-_.]+'.join(map(re.escape,name.split('-')))
    for number,line in enumerate(text.splitlines(),1):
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
    for phrase, kind in [('inspired by|вдохновлён','inspired'),('implements?','implements'),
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
    'Language models': ('fortran axiom-edge AI-Talks',r'language model|языков\w* модел'),
    'Agent design': ('agent-arch agent-patterns-site herdr search-arch axiom',r'agent (?:architecture|design|workflows)|архитектур\w* агент'),
    'Agent evaluation': ('agent-reliability-benchmark agent-anvil laconian axiom-prompt-lab',r'agent anvil|agent eval|оценк\w* агент'),
    'Local inference': ('axiom-edge animo aximo',r'local (?:inference|llms?|tts)|on device llm|локальн\w+ модел'),
    'Voice interfaces': ('animo aximo aximo-voice',r'speech to text|text to speech|voice synthesis|синтез реч'),
    'Image processing': ('albu-mcp albu-tta ajpegli opencv_labs',r'albumentationsx?|image augmentation|opencv|обработк\w+ изображен'),
    'Space & time': ('blackhole orbit',r'solar system|black holes?|чёрн\w+ дыр|космолог'),
    'Cultural history': ('yu cha geniza parallel-worlds keys-214',r'civilizations|cultural history|манускрипт|цивилизац'),
    'Software testing': ('streamsplit shapewitness agent-anvil',r'property based testing|regression testing|тестировани\w* по\b'),
    'Dependency analysis': ('AnimaDao animadao-core animadao-action',r'dependency health|dependency analysis|анализ зависимост'),
    'Music': ('anima-dao music-fest legato',r'\b(?:music composition|songs|violin|музык\w*)\b'),
    'Agent games': ('agent-alibi agents-salvo',r'agent mode|human and ai player'),
    'Data pipelines': ('dbt_duckdb airflow-s dtc-de',r'data pipeline|data engineering|\betl\b'),
    'Modelling': ('math_modelling modelling_labs',r'mathematical modelling|математическ\w* моделирован'),
}
SYSTEMS = {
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
    for tag,ids in sorted(labels.items(),key=lambda item:(-len(item[1]),item[0])):
        if len(concepts)>=18:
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
        neighbors = {a for a,b,kind,*_ in edges if b==root and kind in ('uses','depends','optional','part','implements')}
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
    return {label:ids for label,ids in groups.items() if len(ids)>1}
