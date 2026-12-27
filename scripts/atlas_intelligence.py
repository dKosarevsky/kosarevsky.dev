"""Bounded structural evidence. Never publish arbitrary identifiers or test text."""
from atlas_semantics import affirmative, extra_sources, module_edges, NEGATIVE
from atlas_contracts import operations, matches
import ast
from collections import defaultdict
import re
from atlas_imports import parser, imports
from atlas_discovery import TECH

# Canonical name, section, synonyms (also used for query expansion).
VOCAB = {
    'Schema contracts': (4, r'runtime schemas are packaged|trace schema|json schemas? for|schema export|export schema|to json schema|generate pydantic models|schema contracts?'),
    'Administration panels': (5, r'admin dashboards?|админки для всех моделей'),
    'Telegram sign-in': (5, r'telegram (?:login|authentication)|вход через telegram'),
    'Consent checks': (5, r'consent checks?|действующем согласии|согласие отозвано'),
    'SMTP delivery': (5, r'smtp delivery'),
    'Socket programming': (5, r'socket programming'),
    'WebSocket streaming': (5, r'websockets?|web socket'),
    'JSON Lines': (5, r'jsonl|ndjson|json lines'),
    'Parquet': (4, r'parquet'),
    'State machines': (5, r'finite state machine|state machine|statechart'),
    'Event sourcing': (5, r'event sourcing|event sourced'),
    'Monte Carlo': (3, r'monte carlo|mcts'),
    'Graph search': (5, r'dijkstra|breadth first search|a star search'),
    'Numerical integration': (3, r'numerical integration|trapezoidal rule|simpson rule'),
    'Image augmentation': (4, r'image augmentation|test time augmentation'),
    'Speech recognition': (1, r'speech to text|speech recognition'),
    'Prompt engineering': (0, r'prompt engineering|prompt tuning'),
    'Human–agent play': (2, r'humans? (?:and|vs|or) (?:ai )?agents?|agents? and humans?'),
}
RULES = {label: re.compile(r'\b(?:'+pattern+r')\b',re.I) for label,(_,pattern) in VOCAB.items()}
CODE = ('.py','.rs','.js','.mjs','.ts','.tsx','.jsx')


def symbols(file, text):
    if file.endswith('.py'):
        try:
            tree = ast.parse(text)
        except (SyntaxError, ValueError, RecursionError):
            return
        for node in ast.walk(tree):
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                yield node.name, node.lineno
                for dec in node.decorator_list:
                    if isinstance(dec, ast.Call) and isinstance(dec.func, ast.Attribute):
                        if dec.func.attr in ('get','post','put','patch','delete') and dec.args and isinstance(dec.args[0],ast.Constant):
                            yield 'API route',dec.lineno
                        if dec.func.attr == 'command':
                            yield 'CLI command',dec.lineno
        return
    ts = next((s for s in ('.ts','.tsx') if file.endswith(s)), '')
    stack = [parser(file.endswith('.rs'),ts).parse(text.encode()).root_node]
    while stack:
        node = stack.pop()
        stack.extend(reversed(node.named_children))
        if node.type in ('function_item','function_declaration','class_declaration','struct_item','method_definition'):
            name = node.child_by_field_name('name')
            if name and not name.has_error:
                yield name.text.decode(), name.start_point.row+1


def role(name, row, doc):
    origin, *rest = row
    file = rest[0] if rest else ''
    if origin=='test' or re.search(r'(^|/)(tests?|__tests__)/|(^|/)test_|[._](test|spec)\.',file):
        return 'Test'
    if name in ('Docker','Docker Compose','GitHub Actions'):
        return 'Infrastructure'
    if re.search(r'(^|/)(examples?|patterns|fixtures|templates?|tutorials?|docs)/|_templates?\.',file):
        return 'Example'
    if name=='Vite' or re.search(r'(^|/)(scripts|tool|tools|build)/|(^|/)(build|generate|verify)([_.-]|$)',file):
        return 'Build'
    if name in ('pytest','Playwright','Vitest'):
        return 'Test'
    if name=='SQLite' and re.search(r'spool|cache|tempfile',doc['files'].get(file,''),re.I):
        return 'Storage'
    if re.search(r'(^|/)(?:experiments?|benchmarks?|labs?)(?:[_/.-]|$)',file) or (
            not file and re.search(r'\bexperiments?\b',doc.get('copy') or '',re.I)):
        return 'Experiment'
    if origin=='import':
        return 'Runtime'
    return 'Declared' if origin=='manifest' else 'Project'


def architecture(files):
    """Prefer contiguous import chains. Label operations, never infer a
    runtime call or cross-repository transfer from an import alone."""
    edges=list(module_edges(files))
    chains=[]
    def visit(current,visited,path):
        chains.append(path)
        if len(path)==4:
            return
        for row in edges:
            if row[0]==current and row[2] not in visited:
                visit(row[2],visited|{row[2]},path+[row])
    for edge in edges:
        visit(edge[2],set(edge[::2]),[edge])
    selected=max(chains,key=len,default=[])[:]
    for row in edges:
        if row not in selected and len(selected)<4:
            selected.append(row)
    signals={}
    for action,name,_,file,line in operations(files):
        signals.setdefault(action+' '+name,[file,line,'Implementation'])
    for file,text in sorted(files.items()):
        if file.endswith('.py'):
            continue
        if not file.endswith(CODE) or re.search(r'(^|/)(scripts|tests|examples|docs|templates|fixtures)/',file):
            continue
        for i,line in enumerate(text.splitlines()[:650],1):
            if line.lstrip().startswith(('#','//','*')):
                continue
            for action,pattern in [('Read',r'\b(?:read_|scan_|load_)(parquet|csv|jsonl)\s*\('),
                                   ('Write',r'\b(?:write_|to_|sink_)(parquet|csv|jsonl)\s*\(')]:
                match=re.search(pattern,line)
                if match:
                    signals.setdefault(action+' '+match[1].upper(),[file,i,'Implementation'])
        if len(signals)>=3:
            break
    return selected,dict(list(signals.items())[:3])


def enrich(docs, concepts, origins, tech, witnesses=None, readmes=None):
    signals = defaultdict(dict)
    features = {}
    modules={}
    more={}
    conflicts={}
    if witnesses is None:
        witnesses=defaultdict(list)
    for doc in docs:
        key = doc['id']
        found = {}
        links,ops=architecture(doc['files'])
        found.update(ops)
        if links:
            modules[key]=links
        for name,origin,path,line in extra_sources(doc):
            witnesses[key,name].append((origin,path,line))
            if not any(r[0]==key for r in tech.get(name,[])):
                tech.setdefault(name,[]).append([key,origin,path,line])
        priority=['Storage','Mention','Verification','Example','Implementation']
        def record(name, file, line, mode):
            if re.search(r'template|fixture|^examples?/|^docs/|^scripts/check_',file) and mode=='Implementation':
                mode='Example'
            if name in found and found[name][0]!=file:
                candidate=[file,line,mode] if priority.index(mode)<=priority.index(found[name][2]) else found[name]
                more.setdefault(key,{}).setdefault(name,candidate)
            if name not in found or priority.index(mode)>priority.index(found[name][2]):
                found[name]=[file,line,mode]
        def scan(text, file, line, mode):
            text = re.sub(r'(?<=[a-z])(?=[A-Z])',' ',text)
            text = re.sub('[-_]+',' ',text)
            if NEGATIVE.search(text):
                return
            for name,rx in RULES.items():
                if name=='Human–agent play' and not re.search(r'\b(play|match|turn|game|players?|moves?)\b',text,re.I):
                    continue
                if rx.search(text):
                    record(name,file,line,mode)
        for file,text in sorted(doc['files'].items()):
            if not file.endswith(CODE):
                continue
            for module,num in imports(file,text):
                if module in TECH:
                    witnesses[key,TECH[module]].append(('import',file,num))
                if module=='pip:sqlite3':
                    record('Databases',file,num,'Example' if file.startswith(('patterns/','examples/')) else 'Storage')
            for symbol,line in symbols(file,text):
                if symbol in ('API route','CLI command'):
                    record(symbol,file,line,'Implementation')
                else:
                    scan(symbol,file,line,'Implementation')
            for line,s in enumerate(text.splitlines(),1):
                if re.match(r'^\s*(#|//|\*)',s):
                    continue
                if file.endswith('.py') and not re.search(r'(^|/)(?:scripts|fixtures|tests?|templates?|docs)/',file):
                    for name,pattern in [('Schema contracts',r"@schema_app\.command\(['\"](?:export|validate)['\"]\)"),
                        ('SMTP delivery',r'\bsmtplib\.SMTP(?:_SSL)?\s*\('),
                        ('Socket programming',r'\bsocket\.socket\(\s*socket\.AF_'),
                        ('Administration panels',r'\badmin\.site\.(?:urls|register\()')]:
                        if re.search(pattern,s):
                            record(name,file,line,'Implementation')
                    if re.search(r'согласие отозвано|consent_revoked',s,re.I):
                        record('Consent checks',file,line,'Example')
                if re.search(r'\b(?:WebSocketPair|WebSocketUpgrade|new WebSocket)\b|[Uu]pgrade.{0,30}websocket',s,re.I):
                    record('WebSocket streaming',file,line,'Implementation')
                if re.search(r'\.(?:jsonl|ndjson)\b',s,re.I):
                    record('JSON Lines',file,line,'Implementation' if re.search(r'\b(open|read|write|load|dump|parse)\w*\(',s) else 'Mention')
                if re.search(r'(?:\.parquet\b|read_parquet|to_parquet)',s):
                    record('Parquet',file,line,'Implementation' if re.search(r'(read|write|to)_parquet\(',s) else 'Mention')
                if re.search(r'\b(?:argparse\.ArgumentParser|typer\.Typer|clap::Parser)\b',s):
                    record('CLI command',file,line,'Implementation')
                if re.search(r'\b(?:app|router)\.(?:get|put|post|patch|delete)\([\x27"]/|\.route\([\x27"]/',s):
                    record('API route',file,line,'Implementation')
        for file,text in sorted(doc.get('samples',{}).items()):
            for module,line in imports(file,text):
                name = TECH.get(module)
                if name:
                    witnesses[key,name].append(('test',file,line))
                if name and not any(r[0]==key for r in tech.get(name,[])):
                    tech.setdefault(name,[]).append([key,'test',file,line])
            for symbol,line in symbols(file,text):
                if symbol.startswith('test'):
                    record('Test scenario',file,line,'Verification')
                    scan(symbol,file,line,'Verification')
            for line,s in enumerate(text.splitlines(),1):
                match = re.search(r'\b(?:test|it)\(\s*["\x27`](.{1,140}?)["\x27`]',s)
                if match:
                    record('Test scenario',file,line,'Verification')
                    scan(match[1],file,line,'Verification')
        if not re.search(r'\bplanned\b',doc.get('description','') or '',re.I):
            for line,s in enumerate(list(affirmative(doc['files'].get('README.md','')))[:250],1):
                if not re.search(r'\b(?:planned|roadmap|todo|not yet|unsupported)\b',s,re.I):
                    scan(s[:500],'README.md',line,'Mention')
        # Keep the action attached to its own witness, including documentation.
        label='Schema contracts'
        if label in found:
            file,num,mode=found[label]
            context=' '.join(doc['files'][file].splitlines()[num-1:num+1]).lower()
            for pattern,verb in [('export','Export'),('generate|to_json_schema','Generate'),('packaged','Package'),('trace schema','Describe'),('validat','Validate')]:
                if re.search(pattern,context):
                    found[label]=[file,num,mode+' · '+verb]
                    break
        if found:
            features[key]=found
        for name,(_,_,mode) in found.items():
            mode=mode.split(' · ')[0]
            if name in RULES and (mode in ('Implementation','Mention') or name=='Consent checks' and mode=='Example'):
                signals[name][key]='t' if mode=='Mention' else 'f'
    for name,rows in signals.items():
        if len(rows)<2:
            continue
        ids=concepts.setdefault(name,[])
        ids.extend(i for i in rows if i not in ids)
        origins.setdefault(name,{}).update(rows)
    by_id={d['id']:d for d in docs}
    roles={name:[role(name,row[1:],by_id[row[0]]) for row in rows]
           for name,rows in tech.items()}
    # Keep the best independent locations, bounded per assignment. The
    # secondary evidence ships only in the compressed citations sidecar.
    for name,rows in tech.items():
        for i,(key,origin,*rest) in enumerate(rows):
            primary=rest[0] if rest else ''
            seen={primary}
            others=[]
            # Prefer new roles to more examples of the same use.
            def priority_of(row):
                tag=role(name,row,by_id[key])
                return (tag==roles[name][i],row[0]!='test',row[0]=='manifest')
            for source,path,line in sorted(witnesses[key,name],key=priority_of):
                if path in seen:
                    continue
                seen.add(path)
                tag=role(name,[source,path,line],by_id[key])
                if tag not in roles[name][i].split(' + '):
                    roles[name][i]+=' + '+tag
                others.append([path,line,tag])
                if len(others)>=2:
                    break
            # A negative statement alongside implementation evidence needs
            # review, not automatic removal. Only store the location.
            if origin in ('import','manifest','test') and len(name)>2:
                for line_num,text in enumerate((readmes or {}).get(key,[]),1):
                    if re.search(r'\b(?:no longer uses?|does not (?:use|require)|removed support for|without|deprecated|dropped)\s+(?:the\s+)?'+re.escape(name)+r'(?!\w)',text,re.I):
                        conflicts.setdefault(key,{})[name]=line_num
                        break
            if others:
                more.setdefault(key,{})['Technology:'+name]=others
    flows=matches(docs,features)
    return dict(features=features,roles=roles,modules=modules,more=more,conflicts=conflicts,flows=flows)


def ontology(concepts, sections):
    # A strict superset within a field, with lexical evidence or an explicit broader term.
    broader = {'LLM evaluation':'Model benchmarking','Image augmentation':'Computer vision','Image processing':'Computer vision',
               'Speech recognition':'Voice interfaces','Leaderboard submissions':'Anvil leaderboard',
               'Agent reliability':'Agent evaluation','Agent games':'Agent environments',
               'Socket programming':'Network programming','SMTP delivery':'Network programming',
               'Data pipelines':'Data engineering','Interactive atlases':'Interactive visualization'}
    parents={}
    for i,name in enumerate(concepts):
        if name in VOCAB:
            sections[i]=VOCAB[name][0]
    for i,(name,members) in enumerate(concepts.items()):
        candidates=[]
        for j,(other,ids) in enumerate(concepts.items()):
            if not set(members)<set(ids):
                continue
            if broader.get(name)==other or (sections[i]==sections[j] and other.lower() in name.lower()):
                candidates.append((len(ids),other))
        if candidates:
            parents[name]=min(candidates)[1]
    return parents


def infer_families(systems, concepts, edges, docs):
    """Only promote shared namespaces with both integration and subject evidence."""
    assigned={i for group in systems.values() for i in group}
    groups=defaultdict(set)
    for d in docs:
        if d['id'] in assigned or not d.get('repo'):
            continue
        owner,_,name=d['repo'].partition('/')
        prefix=re.split('[-_]',name.lower())[0]
        if len(prefix)>=4 and prefix not in ('agent','test','demo','labs','data'):
            groups[owner,prefix].add(d['id'])
    for (_,prefix),members in groups.items():
        if len(members)<2 or not any(members<=set(ids) for ids in concepts.values()):
            continue
        linked=set()
        for a,b,kind,*_ in edges:
            if a in members and b in members and kind in ('imports','depends','uses','implements','optional','part'):
                linked.update((a,b))
        if linked==members:
            systems.setdefault(prefix.capitalize(),sorted(members))
