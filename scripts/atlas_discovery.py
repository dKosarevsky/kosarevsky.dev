"""Bounded term discovery. All embeddings and source inspection stay on the runner."""
from collections import defaultdict, Counter
import json
import re
import networkx as nx
from atlas_semantics import affirmative
from atlas_signals import BOOK, GAME

TECH = {
    'pip:sqlite3':'SQLite', 'pip:pandas':'pandas', 'pip:streamlit':'Streamlit', 'pip:django':'Django', 'cargo:pyo3':'PyO3',
    'pip:onnxruntime':'ONNX Runtime', 'cargo:ort':'ONNX Runtime', 'npm:onnxruntime-web':'ONNX Runtime',
    'pip:fastapi':'FastAPI', 'pip:torch':'PyTorch', 'pip:polars':'Polars', 'pip:pydantic':'Pydantic',
    'npm:three':'Three.js', 'npm:react':'React', 'npm:next':'Next.js', 'pip:numpy':'NumPy',
    'pip:opencv-python':'OpenCV', 'pip:cv2':'OpenCV', 'pip:albumentationsx':'AlbumentationsX',
    'pip:scikit-learn':'scikit-learn', 'pip:sklearn':'scikit-learn', 'pip:pytest':'pytest',
    'pip:django-rest-framework':'Django REST Framework', 'pip:psycopg2':'PostgreSQL',
    'pip:psycopg2-binary':'PostgreSQL', 'pip:pymongo':'MongoDB', 'pip:sqlalchemy':'SQLAlchemy',
    'npm:vue':'Vue', 'npm:svelte':'Svelte', 'npm:vite':'Vite', 'npm:vitest':'Vitest',
    'npm:typescript':'TypeScript', 'npm:express':'Express', 'npm:playwright':'Playwright',
    'npm:@playwright/test':'Playwright','pip:mcp':'MCP', 'npm:@modelcontextprotocol/sdk':'MCP', 'pip:fastmcp':'MCP',
}
STRUCTURE = {'Dockerfile':'Docker', 'docker-compose.yml':'Docker Compose', 'compose.yaml':'Docker Compose',
             'compose.yml':'Docker Compose', 'Cargo.toml':'Rust', 'pyproject.toml':'Python',
             'tsconfig.json':'TypeScript', 'go.mod':'Go', 'manage.py':'Django'}
LANGUAGES = {'Dart','Python','Rust','Go','JavaScript','TypeScript','C++','Fortran','Java','C#','Kotlin','Swift'}
FILES = {'npm':'package.json','cargo':'Cargo.toml','pip':'pyproject.toml'}
# Only recognisable public terms can become labels. Suppress stock README phrases.
STOP = set(('the and this are for with from into that your using used can use our you how its '
            'project projects package install run build read only local code file files all via '
            'github githubusercontent docs without example examples default more see text open '
            'public readme status release workflow license version setup getting started quick start '
            'python javascript node npm rust main branch command source tool tools action actions '
            'first repository based line tests test app support agent-axiom axiom kosarevsky dkosarevsky').split())


def technologies(docs, imports, manifests, package_line, read_packages, witnesses=None):
    result = defaultdict(list)
    for d, modules, packages in zip(docs, imports, manifests):
        hits = {}
        language = d.get('language')
        if language in LANGUAGES:
            hits[language] = ['language']
        workflows=sorted(path for path in d['files'] if path.startswith('.github/workflows/'))
        if workflows:
            hits['GitHub Actions']=['tree',workflows[0]]
        for path in sorted(d.get('paths',[])):
            if path in STRUCTURE:
                hits[STRUCTURE[path]]=['tree',path]
        if not d.get('repo') and re.search(r'\bfortran\b',d.get('copy',''),re.I):
            hits['Fortran']=['description']
        for file,text in sorted(d['files'].items()):
            base=file.split('/')[-1]
            if file.startswith(('docs/','prototypes/')) or base not in FILES.values():
                continue
            if base=='Cargo.toml':
                hits.setdefault('Rust',['tree',file])
            if base=='pyproject.toml':
                hits.setdefault('Python',['tree',file])
            if base=='package.json':
                try:
                    dev=json.loads(text).get('devDependencies',{})
                    if isinstance(dev,dict):
                        for name in sorted(dev):
                            tool=TECH.get('npm:'+name)
                            line=package_line(text,'npm',name) if tool else None
                            if line:
                                hits.setdefault(tool,['manifest',file,line])
                except (ValueError,AttributeError,RecursionError):
                    pass
            if '/' in file:
                for eco,(_,keys) in read_packages({base:text}).items():
                    for key in sorted(keys & TECH.keys()):
                        line=package_line(text,eco,key.split(':',1)[1])
                        if line:
                            hits.setdefault(TECH[key],['manifest',file,line])
        for file in sorted(d['files']):
            if file.startswith('docs/') or not (file.endswith('/requirements.txt') or file in ('requirements.txt','scripts/atlas-requirements.txt')):
                continue
            for line,text in enumerate(d['files'].get(file,'').splitlines(),1):
                match=re.match(r'^\s*([a-zA-Z0-9._-]+)(?=[\[<>=~!;\s]|$)',text)
                if match and (name:=TECH.get('pip:'+match[1].lower())):
                    hits[name]=['manifest',file,line]
        for eco,(_,keys) in sorted(packages.items()):
            for key in sorted(keys & TECH.keys()):
                file = FILES[eco]
                line = package_line(d['files'][file],eco,key.split(':',1)[1])
                if line:
                    hits[TECH[key]]=['manifest',file,line]
        # Explicit imports supersede manifest matches.
        for key in sorted(modules.keys() & TECH.keys()):
            file,line=next(iter(modules[key].items()))
            declared=hits.get(TECH[key])
            if witnesses is not None and declared and declared[0]=='manifest':
                witnesses[d['id'],TECH[key]].append(declared)
            hits[TECH[key]]=['import',file,line]
        for name,value in sorted(hits.items()):
            result[name].append([d['id'],*value])
    return dict(sorted(result.items()))


def phrases(docs, fields, concepts, similarity, aliases=None):
    """Rank repeated title/intro/README phrases by their E5 proximity to the documents.
    Merge high-confidence synonyms only with lexical or membership support.
    """
    # TextRank over a bounded co-occurrence graph. E5 confirms a phrase
    # independently in two documents before a new label can be published.
    fragments=defaultdict(list)
    candidates = defaultdict(dict)
    graph = nx.Graph()
    for i,(doc,parts) in enumerate(zip(docs,fields)):
        if doc['id']=='kosarevsky.dev':
            continue  # A portfolio mentions all titles in its navigation.
        # Score module paths and documentation headings separately. Never join
        # words across filenames or publish raw lines or arbitrary identifiers.
        extras=[]
        for path,body in sorted(doc['files'].items()):
            if path.endswith('.md'):
                extras.extend(re.findall(r'^#{1,3} ([a-zA-Z -]{7,64})$',body[:6000],re.M)[:5])
            elif re.search(r'\.(py|ts|js|rs|tsx|mjs)$',path):
                extras.append(path.rsplit('/',1)[-1].split('.')[0])
        # A repeated, meaningful named task can originate in a function or
        # class. Keep only ordinary phrases also present in the public prose.
        prose='\n'.join(affirmative(doc['files'].get('README.md','')[:5000])).lower()
        for path,body in sorted(doc['files'].items()):
            if not path.endswith(('.py','.ts','.js','.rs','.tsx','.mjs')) or re.search(r'(^|/)(scripts|tests?|fixtures|vendor|examples?)/',path):
                continue
            for symbol in re.findall(r'^\s*(?:export |pub |async )*(?:class|def|function|fn)\s+([A-Za-z_]{6,54})',body[:12000],re.M)[:24]:
                task=re.sub(r'(?<=[a-z])(?=[A-Z])',' ',symbol).replace('_',' ').strip().lower()
                if 2<=len(task.split())<=3 and task in prose and not task.startswith(('get ','set ','test ','create ','load ','read ','write ')):
                    extras.insert(0,task)
                    fragments[i].append(task)
        # A README may document a CLI task in a feature list far below
        # the introduction. Accept a public phrase only if the same operation
        # appears in a command example. E5 and cross-project checks still apply.
        for command in re.findall(r'(?m)^[ \t]*\$[ \t]+[a-z][\w.-]+ ([a-z]{3,14}-[a-z]{4,16})(?=\s|$)',prose)[:12]:
            task=command.replace('-', ' ')
            if re.search(r'\b'+task+r'\b',prose) and not set(task.split()) & STOP:
                extras.insert(0,task)
                fragments[i].append(task)
        # Pair CLI verbs with public descriptions. Match both argparse
        # subcommands and decorators, with no unverified identifiers published.
        for body in doc['files'].values():
            for action in re.findall(r'''\.(?:command|add_parser)\(\s*["']([a-z]+[-_][a-z]+)["']''',body[:16000])[:12]:
                phrase=re.sub('[-_]',' ',action)
                if phrase in prose and len(phrase)<=40:
                    extras.insert(0,phrase)
                    fragments[i].append(phrase)
        literal='\n'.join([doc['name'],doc.get('description') or '',doc.get('copy') or '',doc['files'].get('README.md','')[:5000],*extras]).lower()
        for rank,part in enumerate([*parts,*[re.sub('[-_]',' ',s.lower()) for s in extras[:16]]]):
            words=part[:500].split()
            # Long phrases need literal support in separate projects. Suppress
            # boilerplate and preserve the complete phrase ahead of its pieces.
            for triple in zip(words,words[1:],words[2:]):
                if len(set(triple))==3 and all(w not in STOP and re.fullmatch('[a-z]{3,16}',w) for w in triple):
                    term=' '.join(triple)
                    if term in literal and not term.endswith(' deps'):
                        candidates[term][i]=max(candidates[term].get(i,0),3 if rank<3 else 2)
            pairs=Counter(' '.join((a,b)) for a,b in zip(words,words[1:])
                          if a not in STOP and b not in STOP and a!=b and
                          re.fullmatch('[a-z]{3,16}',a) and re.fullmatch('[a-z]{3,16}',b))
            for term,n in pairs.items():
                a,b=term.split()
                graph.add_edge(a,b,weight=graph.get_edge_data(a,b,{}).get('weight',0)+n)
                candidates[term][i]=max(candidates[term].get(i,0),min(2,n)+(2-rank if rank<3 else 1))
    # Pool sparse terms only across documents, with both a shared lexical
    # anchor and two independent embedding checks. Keep all witnesses.
    sparse=[t for t,idx in candidates.items() if len(idx)==1 and max(idx.values())>=3
            and len(t.split())==2 and not any(w.rstrip('s') in other or len(w)>8 and w[-8:]==other.rstrip('xs')[-8:] for w,other in [t.split(),t.split()[::-1]])
            and not set(t.split()) & {'agent','agents','anvil','data','model','based','game','uses','used','from'}]
    sparse=sorted(sparse,key=lambda t:(-sum(candidates[t].values()),t))[:120]
    owners=[next(iter(candidates[t])) for t in sparse]
    neighbors=nx.Graph()
    if len(set(owners))>=2:
        near=similarity(sparse)
        for i,t in enumerate(sparse):
            for j,s in enumerate(sparse[:i]):
                if (owners[i]!=owners[j] and near[i][j]>=.83 and
                        set(t.split()) & set(s.split())):
                    neighbors.add_edge(i,j,weight=float(near[i][j]))
        for group in sorted(nx.connected_components(neighbors),key=min):
            if len(group)>6:
                continue
            center=min(group,key=lambda i:(-neighbors.degree(i,weight='weight'),sparse[i]))
            name=sparse[center]
            for j in sorted(group):
                if j!=center and near[center][j]>=.83:
                    candidates[name][owners[j]]=3
    terms=[t for t,idx in candidates.items() if 2<=len(idx)<=10 and sum(idx.values())>=4]
    if not terms:
        return {}
    ranks={node:1.0 for node in graph}
    strength=dict(graph.degree(weight='weight'))
    for _ in range(12):
        ranks={a:.15+.85*sum(ranks[b]*w['weight']/strength[b] for b,w in graph[a].items()) for a in graph}
    terms=sorted(terms,key=lambda t:(-sum(candidates[t].values())*sum(ranks.get(w,0) for w in t.split()),t))[:48]
    anchors=list(concepts)
    selected=sorted({i for t in terms for i in candidates[t]})
    # Cluster the public task fragments with their local documentation.
    texts=terms+anchors+[' '.join([*fragments[i][:6],*fields[i]])[:720] for i in selected]
    matrix=similarity(texts)
    offsets={i:j+len(terms)+len(anchors) for j,i in enumerate(selected)}
    additions={}
    # Cluster nearby phrases before publishing. Membership overlap alone cannot
    # merge two names, and every surviving label needs two project witnesses.
    clusters=[]
    for i,term in enumerate(terms):
        members={docs[x]['id'] for x in candidates[term] if matrix[i][offsets[x]]>=.42}
        if term.endswith(' leaderboard'):
            members={docs[x]['id'] for x in candidates[term] if docs[x]['id'] in members and
                     (term in fields[x][0] or re.search(r'\b'+term+r'\b',docs[x]['files'].get('README.md','').lower()))}
        if len(members)<2 or term in ('anima dao','web interface','built around'):
            continue
        if re.search(r'\b(?:how|very|still|built|their|usage|running|next|link|live|only|builds|useful|about|here|current|these|other|same|has|have|will|both|new|should|does|also|then|not|any|before|after|now|when|such|cli dependencies|agent anvil|agent architecture)\b',term):
            continue
        # Action synonyms need the same object and overlapping witnesses.
        action,_,obj=term.partition(' ')
        action={'verify':'validate','check':'validate','emit':'export','produce':'generate'}.get(action,action)
        for label in anchors:
            verb,_,noun=label.lower().partition(' ')
            if obj and noun==obj and verb==action and len(members.intersection(concepts[label]))>=2:
                if aliases is not None and term!=label.lower():
                    aliases[term]=label
                break
        else:
            verb=None
        if verb:continue
        alias={'dependencies checking':'Dependency analysis','eval harness':'Agent evaluation'}.get(term)
        stem=lambda s:tuple(w.removesuffix('s') for w in s.lower().split())
        variants=[name for name in anchors if stem(name)==stem(term)]
        # Drop a shared project name when a shorter phrase has the same witnesses.
        prefix,_,tail=term.partition(' ')
        if (len(tail.split())==2 and candidates.get(tail,{}).keys()==candidates[term].keys()
                and all(prefix in docs[x]['name'].lower().split() for x in candidates[term])):
            alias=tail.capitalize()
        target=alias or (variants[0] if variants else term.capitalize())
        for j,label in enumerate([] if alias or variants else anchors):
            words=set(term.split()) & set(label.lower().split())
            if label.lower()==term or (matrix[i][len(terms)+j]>=.83 and (words or members.intersection(concepts[label]))):
                target=label
                break
        if target not in concepts:
            for j,other,ids in clusters:
                if matrix[i][j]>=.86 and len(ids & members)>=2 and set(other.lower().split()) & set(term.split()):
                    target=other
                    break
        if target not in concepts:
            if len(additions)>=8 or any(members==set(ids) for ids in concepts.values()):
                continue
            concepts[target]=[]
            clusters.append((i,target,members))
        if aliases is not None and target.lower()!=term and len(aliases)<24:
            aliases[term]=target
        extra=sorted(members-set(concepts[target]))
        if extra:
            concepts[target].extend(extra)
            additions.setdefault(target,[]).extend(extra)
    if aliases is not None:
        for i,term in enumerate(sparse):
            if i not in neighbors or len(aliases)>=24:
                continue
            for j in sorted(neighbors[i]):
                label=aliases.get(sparse[j],sparse[j].capitalize())
                if label in additions and docs[owners[i]]['id'] in concepts[label] and label.lower()!=term:
                    aliases.setdefault(term,label)
    return additions


def semantic_groups(docs,fields,matrix,concepts,systems,origins,auto,links=()):
    """Mutual nearest neighbours in document space. Require repeated, literal
    label evidence and a second, independent signal for a product family."""
    stop=STOP|set('agent agents application tool tools model project system first step steps method built using free based users data make software simple python javascript'.split())
    texts=[' '.join(f)[:720] for f in fields]
    # A coherent namespace with code dependencies may span several package
    # prefixes. File format matches alone cannot create a product family.
    integrations=nx.Graph()
    for a,b,kind,*_ in links:
        if kind in ('depends','imports','optional','uses','implements'):
            integrations.add_edge(a,b)
    if len(docs)<3:
        return
    neighbors={}
    for i,row in enumerate(matrix):
        neighbors[i]=set(sorted((j for j,v in enumerate(row) if j!=i and v>=.68),
                                key=lambda j:(-row[j],docs[j]['id']))[:4])
    graph=nx.Graph()
    for i,near in neighbors.items():
        for j in sorted(near):
            if i<j and i in neighbors[j]:
                graph.add_edge(i,j,weight=float(matrix[i][j]))
    if not graph.size():
        return
    for component in nx.community.louvain_communities(graph,seed=42):
        if not 3<=len(component)<=8 or nx.density(graph.subgraph(component))<.6:
            continue
        ids=sorted(docs[i]['id'] for i in component)
        phrases=Counter()
        for i in sorted(component):
            seen=set()
            headers=re.findall(r'^#{1,3} ([a-zA-Z -]{7,64})$',docs[i].get('files',{}).get('README.md','')[:4800],re.M)
            for part in [*fields[i][:2],*headers[:4]]:
                words=part[:280].lower().split()
                seen.update(' '.join((a,b)) for a,b in zip(words,words[1:])
                            if a!=b and all(w not in stop and re.fullmatch('[a-z]{4,16}',w) for w in (a,b)))
            phrases.update(sorted(seen))
        names=sorted((t for t,n in phrases.items() if n==len(ids)
                      and not any(t in s for j,s in enumerate(texts) if j not in component)),key=lambda s:(-len(s),s))
        if not names:
            continue
        label=names[0].capitalize()
        if (label not in concepts and len(auto)<8 and
            not any(set(ids)==set(members) for members in concepts.values())):
            concepts[label]=auto[label]=ids
            origins.setdefault(label,{}).update(dict.fromkeys(ids,'e'))
        # A cluster alone never asserts a dependency. Require one shared
        # maintainer, two subject signals and a common package namespace.
        repos=[docs[i].get('repo','').lower().split('/') for i in sorted(component)]
        if (not all(len(r)==2 for r in repos) or
            any(set(ids)&set(x) for x in systems.values())):
            continue
        namespaces={(owner,re.split('[-_]',slug)[0]) for owner,slug in repos}
        connected=integrations.subgraph(ids)
        if (len({r[0] for r in repos})==1 and set(connected)==set(ids) and
                nx.is_connected(connected) and label in concepts and set(concepts[label])==set(ids)):
            systems.setdefault(label+' network',ids)
        elif len(namespaces)==1 and len(next(iter(namespaces))[1])>=4 and sum(
                set(ids)<=set(x) and len(x)<=8 for x in concepts.values())>=2:
            systems.setdefault(label+' network',ids)


def families(concepts, systems, edges):
    """A new thematic cluster needs a shared name and an independent second signal."""
    assigned={n for group in systems.values() for n in group}
    shared=Counter()
    for label,members in concepts.items():
        ids=sorted(set(members)-assigned)
        if 2<=len(ids)<=12:
            for i,a in enumerate(ids):
                for b in ids[:i]:
                    shared[a,b]+=1
    graph=nx.Graph()
    for (a,b),n in shared.items():
        if n>=2:
            graph.add_edge(a,b,weight=n)
    for a,b,kind,*_ in edges:
        if a not in assigned and b not in assigned and kind!='stack' and shared[tuple(sorted((a,b),reverse=True))]:
            graph.add_edge(a,b,weight=2)
    if not graph.size():
        return
    for members in nx.community.louvain_communities(graph,seed=42):
        if len(members)<3 or nx.density(graph.subgraph(members))<.6:
            continue
        labels=[label for label,ids in concepts.items() if members<=set(ids)]
        # Generic delivery mechanisms should not become new homes.
        labels=[s for s in labels if s not in {'Web applications','Databases','Web APIs','Service deployment'}]
        if labels:
            label=min(labels,key=lambda s:(len(concepts[s]),s))
            systems.setdefault(label+' collection',sorted(members))


def formats(docs, fields, groups):
    result = {}
    for doc,parts in zip(docs,fields):
        id=doc['id']
        text=' '.join(parts[:2])+' '+parts[2][:200]
        if GAME.search(text) and groups[id]==1:
            result[id]='Game'
        elif (BOOK.search(' '.join(parts[:2])) and groups[id]!=1) or (
                groups[id]==3 and re.search(r'\b(book|textbook|книга|учебник)\b',parts[2][:150])):
            result[id]='Book'
        elif re.search(r'\b(music i compose|original music|music album|artist discography)\b',text):
            result[id]='Creative work'
        elif re.search(r'\b(planned|planning stage|design proposal)\b',text):
            result[id]='Design'
        elif re.search(r'\b(reference agent|demo project|sample app|example implementation)\b',text):
            result[id]='Example'
        elif groups[id]==3 and re.search(r'\b(semester|семестр|coursework|course project|exercises|graduate qualification)\b',text):
            result[id]='Coursework'
        elif re.search(r'\b(prototype|proof of concept|experimental implementation)\b',text):
            result[id]='Prototype'
    return result
