"""Small, auditable vocabularies and source-level evidence. Build time only."""
from collections import defaultdict
import ast
import re
import networkx as nx

# One byte per concept. Technologies and artefacts already have dedicated nodes.
KINDS = {
    'd': 'Computer vision|Data science|Data engineering|Music|Space & physics|Cultural history|Chinese culture|Digital humanities|Network programming|Deep learning|Space & flight|Voice & sound',
    'a': 'Monte Carlo|Graph search|Numerical integration|Image augmentation|Schema inference',
    'r': 'State machines|Event sourcing|Agent design|Agent environments|Data pipelines|Rust & Python|Voice interfaces|Web APIs',
    'p': 'WebSocket streaming|Model Context Protocol|HTTP streaming',
    'f': 'Parquet|JSON Lines',
    'v': 'Consent checks|Administration panels|Socket programming|SMTP delivery|Schema contracts|Telegram sign-in|Software testing|Programming exercises|Python learning|University courses|Model benchmarking|LLM evaluation|Agent evaluation|Data ingestion|Data collection|Service deployment|Dependency analysis|Modelling|Image processing|Prompt engineering|Leaderboard submissions|Speech recognition',
    'b': 'Interactive atlases|Anvil leaderboard|Personal profiles|Browser games|Web applications|Reproducible fixtures|Agent tools|Agent skills',
    'm': 'Agent games|Human–agent play|Arcade games|Puzzle & strategy|Multiplayer',
    't': 'Databases|Language models',
}
TYPES={n:k for k,names in KINDS.items() for n in names.split('|')}
NEGATIVE=re.compile(r"\b(?:not (?:yet )?(?:using|supported|implemented|available|required)|does not|without|no support|unsupported|planned|out of scope|future work|roadmap|todo|coming soon|will (?:add|implement|support)|no longer|obsolete|removed support|deprecated|legacy only|retired|formerly|won.t use)\b|не поддержива|в планах",re.I)


def affirmative(text):
    """Preserve line numbers for citations. Suppress roadmap sections until the next peer heading."""
    skip=0
    for s in text.splitlines():
        heading=re.match(r'^(#{1,6})\s',s)
        negative=NEGATIVE.search(s[:1000])
        if heading:
            level=len(heading[1])
            if level<=skip:
                skip=0
            if not skip and (negative or re.match(r'^#+\s+(archive|legacy|changelog|migration history)\b',s,re.I)):
                skip=level
        yield '' if skip or negative else s


def extra_sources(doc):
    """Literal toolchain evidence. No package installation or dynamic module loading."""
    for file,text in sorted(doc['files'].items()):
        base=file.rsplit('/',1)[-1]
        if base=='README.md' and doc.get('language')=='Dart':
            for num,s in enumerate(affirmative(text),1):
                if re.search(r'\bFlutter\s+[*]*\d',s,re.I):
                    yield 'Flutter','description',file,num
                    break
        if re.search(r'(^|/)(?:vendor|examples?|tests?|templates?|fixtures?)/|_templates?\.',file):
            continue
        if base=='pubspec.yaml':
            yield 'Dart','tree',file,1
        if file.endswith(('.dart','.sql','.glsl','.vert','.frag','.go','.java','.kt','.swift','.cpp','.cs')):
            lang={'dart':'Dart','sql':'SQL','go':'Go','java':'Java','kt':'Kotlin','swift':'Swift','cpp':'C++','cs':'C#'}.get(file.rsplit('.',1)[-1],'GLSL')
            yield lang,'tree',file,1
        for num,s in enumerate(text.splitlines(),1):
            if re.match(r'^\s*(?:#|//|\*|--)',s):
                continue
            if file.endswith('.py') and re.match(r'^\s*(?:from [\w.]+ import |import \w|def \w+\(|if __name__)',s):
                yield 'Python','tree',file,num
                break
            if (base=='pubspec.yaml' and re.match(r'^\s*sdk:\s*flutter\s*$',s)) or (file.endswith('.dart') and re.match(r"""^\s*import ['"]package:flutter/""",s)):
                yield 'Flutter','tree',file,num
            if file.endswith(('.js','.ts','.tsx','.mjs','.jsx','.html')) and re.search(r"""\.getContext\(\s*['"](?:experimental-)?webgl2?['"]""",s):
                yield 'WebGL','tree',file,num
            if file.endswith(('.js','.ts','.html','.mjs')) and re.search(r'\bgl_(?:FragColor|Position)\s*=',s):
                yield 'GLSL','tree',file,num
            if base=='Cargo.toml' and re.search(r'features\s*=\s*\[[^\]]*"onnx"',s):
                yield 'ONNX','manifest',file,num


def module_edges(files):
    """Only dependencies between two sampled files, never unresolved package guesses."""
    paths={path.rsplit('.',1)[0]:path for path in files if path.endswith(('.py','.js','.ts','.tsx','.mjs','.rs','.dart'))}
    for current,file in sorted(paths.items()):
        prefix=current.rpartition('/')[0]
        targets=[]
        if file.endswith('.py'):
            try:
                tree=ast.parse(files[file])
            except (SyntaxError, ValueError, RecursionError):
                continue
            for n in ast.walk(tree):
                if isinstance(n,ast.ImportFrom):
                    root=prefix.split('/')[:len(prefix.split('/'))+1-n.level] if n.level and prefix else []
                    base=root+(n.module.split('.') if n.module else [])
                    if n.module:
                        targets.append(('/'.join(base),n.lineno))
                    targets.extend(('/'.join(base+[v.name]),n.lineno) for v in n.names)
                if isinstance(n,ast.Import):
                    targets.extend((v.name.replace('.','/'),n.lineno) for v in n.names)
        else:
            import posixpath
            for line,s in enumerate(files[file].splitlines(),1):
                m=re.match(r"""\s*(?:import|export)\s+(?:[^;]*?from\s*)?['"](\.{1,2}/[\w./-]+)['"]""",s)
                if m:
                    targets.append((posixpath.normpath(posixpath.join(prefix,re.sub(r'\.(js|ts|tsx|mjs|dart)$','',m[1]))),line))
                if file.endswith('.rs') and (m:=re.match(r'\s*(?:pub )?mod (\w+);',s)):
                    targets.append((posixpath.join(prefix,m[1]),line))
                if file.endswith('.rs') and (m:=re.match(r'^\s*use (crate|self)::(\w+)',s)):
                    targets.append((posixpath.join('src' if m[1]=='crate' else prefix,m[2]),line))
                if file.endswith(('.ts','.js','.mjs','.tsx')) and not s.lstrip().startswith(('//','*','/*')):
                    for path in re.findall(r'''(?:import|require)\(\s*['"](\.{1,2}/[\w./-]+)['"]\s*\)''',s):
                        targets.append((posixpath.normpath(posixpath.join(prefix,re.sub(r'\.(?:js|ts|mjs|tsx)$','',path))),line))
        for target,line in dict.fromkeys(targets):
            if target not in paths and target+'/index' in paths:
                target+='/index'
            if target in paths and target!=current:
                yield [file,line,paths[target]]


def communities(docs,systems,concepts,edges):
    """Discover cohesive families among unassigned projects, requiring concrete integration."""
    taken={n for members in systems.values() for n in members}
    free={d['id']:d for d in docs if d['id'] not in taken}
    net=nx.Graph()
    integrations={'uses','imports','depends','implements','optional','part','extends'}
    pairs=defaultdict(set)
    for a,b,kind,*_ in edges:
        if a in free and b in free and kind not in ('similar','stack'):
            pairs[tuple(sorted((a,b)))].add(kind)
    for (a,b),kinds in sorted(pairs.items()):
        shared=sum(1 for ids in concepts.values() if len(ids)<=8 and a in ids and b in ids)
        da,db=free[a].get('created',''),free[b].get('created','')
        near=bool(da and db and da[:4]==db[:4])
        integrated=bool(integrations & kinds)
        if integrated or shared:
            net.add_edge(a,b,weight=1+3*integrated+min(2,shared)+.25*near,concrete=integrated)
    if not net.size():
        return
    for members in nx.community.louvain_communities(net,weight='weight',seed=42):
        group=net.subgraph(members)
        if len(members)<3 or nx.density(group)<.55 or not any(e['concrete'] for *_,e in group.edges(data=True)):
            continue
        center=min(members,key=lambda n:(-group.degree(n,weight='weight'),n))
        themes=[name for name,ids in concepts.items() if members<=set(ids) and len(ids)<=len(members)+2]
        tokens=[re.findall('[a-z]{4,20}',free[m]['name'].lower()) for m in sorted(members)]
        shared=set.intersection(*map(set,tokens))-{'agent','demo','test','tools','core','data','project'}
        fallback=min(shared,key=lambda w:(-len(w),w)).capitalize() if shared else free[center]['name']
        label=min(themes,key=lambda s:(len(concepts[s]),s)) if themes else fallback
        if label+' network' in systems:
            label=free[center]['name']
        systems.setdefault(label+' network',sorted(members))
