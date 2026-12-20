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
                deps = set(data.get('dependencies',{})) | set(data.get('peerDependencies',{}))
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
                for dep in project.get('dependencies',[]):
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
    # MiniLM reads English. Keep multilingual words for the domain rules.
    texts = [re.sub(r'[^a-z0-9 .]+', ' ', '. '.join(f)) for f in fields]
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
    names = Counter(name for m in manifests for name,_ in m.values() if name)
    deps = [set().union(*(values for _,values in m.values())) for m in manifests]
    freq = Counter(dep for items in deps for dep in items)
    links = []
    for i, a in enumerate(docs):
        for j in range(i):
            b = docs[j]
            direct = None
            for src,dst in [(i,j),(j,i)]:
                target = docs[dst]
                declared = {n for n,_ in manifests[dst].values() if n and names[n]==1}
                if declared & deps[src]:
                    direct = (src,dst,'uses',100)
                    break
                refs = [re.escape(x) for x in (('github.com/'+target['repo']) if target.get('repo') else None,
                                               target.get('host')) if x]
                if refs and re.search(r'https?://(?:'+'|'.join(refs)+r')(?=$|[/#?\s)"\]])',
                                      docs[src]['files'].get('README.md',''),re.I):
                    direct = (src,dst,'ref',96)
            if direct:
                links.append(direct)
                continue
            score = float(matrix[i][j])
            shared = sorted((d for d in deps[i] & deps[j] if freq[d]<=5), key=lambda d:(freq[d],d))
            if shared and (score >= .42 or len(shared) >= 3):
                links.append((i,j,'stack',int(72+score*18),shared[0].split(':')[1]))
            elif score >= (.42 if topics[a['id']] == topics[b['id']] != 7 else .54) and all(
                    len(''.join(texts[k].split()))>=32 for k in (i,j)):
                links.append((i,j,'similar',round(score*100)))
    # Require room at both ends. Stable tie breaks make repeated builds deterministic.
    degree = Counter()
    selected = []
    for i,j,kind,score,*detail in sorted(links,key=lambda link:-link[3]):
        limit = 6 if kind in ('uses','ref') else 3
        if max(degree[i],degree[j]) >= limit:
            continue
        degree[i] += 1
        degree[j] += 1
        selected.append([docs[i]['id'],docs[j]['id'],kind,score,*detail])
    return {'topics':topics,'edges':selected}
