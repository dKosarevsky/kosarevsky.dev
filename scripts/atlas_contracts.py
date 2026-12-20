"""Compare public implementation samples. Never infer a live integration from a match."""
import ast
from collections import defaultdict
import re
from urllib.parse import urlsplit

IO = re.compile(r'(read|scan|load|write|to|sink)_(parquet|csv|jsonl|ndjson|json|ipc|feather)$')
VERBS = {'get','post','put','patch','delete'}
SAMPLE = re.compile(r'(^|/)(tests?|scripts|examples?|docs|templates?|fixtures|patterns|vendor)/|(^|/)test_')


def operations(files):
    """Keep route literals local. Only normalized method and format names leave the builder."""
    for file,source in sorted(files.items()):
        if not file.endswith('.py') or SAMPLE.search(file):
            continue
        try:
            tree=ast.parse(source)
        except (SyntaxError, ValueError, RecursionError):
            continue
        for call in ast.walk(tree):
            if not isinstance(call,ast.Call) or call.lineno>650:
                continue
            name=getattr(call.func,'attr',getattr(call.func,'id',''))
            if match:=IO.fullmatch(name):
                action,fmt=match.groups()
                fmt='JSONL' if fmt=='ndjson' else fmt.upper()
                if fmt=='JSON' and any(k.arg=='lines' and getattr(k.value,'value',None) is True for k in call.keywords):
                    fmt='JSONL'
                yield ('Read' if action in ('read','scan','load') else 'Write'),fmt,'',file,call.lineno
            if name not in VERBS or not call.args or not isinstance(call.func,ast.Attribute):
                continue
            route=getattr(call.args[0],'value',None)
            owner=getattr(call.func.value,'id','')
            if not isinstance(route,str) or len(route)>256:
                continue
            if owner in ('app','router','api','blueprint') and route.startswith('/'):
                action='Serve'
            elif owner in ('requests','httpx','client','session') and route.startswith(('/','https://','http://')):
                action='Call'
            else:
                continue
            try:
                path=urlsplit(route).path.rstrip('/')
            except ValueError:
                continue
            if re.fullmatch(r'/[\w.-]+(?:/[\w.-]+)+',path):
                yield action,name.upper(),path,file,call.lineno


def matches(docs,features):
    groups=defaultdict(dict)
    for doc in docs:
        key=doc['id']
        for op,name,path,file,line in operations(doc['files']):
            groups[op,name,path].setdefault(key,(file,line))
            label=op+' '+name
            found=features.setdefault(key,{})
            if len(found)<10:
                found.setdefault(label,[file,line,'Implementation'])
    rows=[]
    for (op,name,path),first in sorted(groups.items()):
        if op not in ('Write','Call'):
            continue
        second=groups.get(('Read' if op=='Write' else 'Serve',name,path),{})
        if len(first)*len(second)>48:
            continue
        for a in sorted(first):
            for b in sorted(second):
                if a!=b:
                    rows.append([a,b,op+' '+name,*first[a],*second[b]])
    return rows[:24]
