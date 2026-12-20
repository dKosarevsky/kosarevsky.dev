"""Compare public implementation samples. Never infer a live integration from a match."""
import ast
from collections import defaultdict
import re
from urllib.parse import urlsplit
from atlas_shapes import samples, schemas, compare

IO = re.compile(r'(read|scan|load|write|to|sink)_(parquet|csv|jsonl|ndjson|json|ipc|feather)$')
VERBS = {'get','post','put','patch','delete'}
SAMPLE = re.compile(r'(^|/)(tests?|scripts|examples?|docs|templates?|fixtures|patterns|vendor)/|(^|/)test_')


def _contracts(files):
    """Keep route literals local. Only normalized method and format names leave the builder."""
    external=schemas(files)
    for file,source in sorted(files.items()):
        if not file.endswith('.py') or SAMPLE.search(file):
            continue
        try:
            tree=ast.parse(source)
        except (SyntaxError, ValueError, RecursionError):
            continue
        for call,fields,dest in samples(tree,external):
            if not isinstance(call,ast.Call) or call.lineno>650:
                continue
            name=getattr(call.func,'attr',getattr(call.func,'id',''))
            if name=='dump' and getattr(getattr(call.func,'value',None),'id','')=='json':
                if dest:
                    yield 'Write','JSON','',file,call.lineno,fields
            if match:=IO.fullmatch(name):
                action,fmt=match.groups()
                # Returning text, validating it or making a download URL isn't a file write.
                if dest is None or isinstance(dest,ast.Constant) and dest.value is None:
                    continue
                if action=='write' and isinstance(call.func,ast.Name) and len(call.args)<2:
                    continue
                fmt='JSONL' if fmt=='ndjson' else fmt.upper()
                if fmt=='JSON' and any(k.arg=='lines' and getattr(k.value,'value',None) is True for k in call.keywords):
                    fmt='JSONL'
                yield ('Read' if action in ('read','scan','load') else 'Write'),fmt,'',file,call.lineno,fields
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
                yield action,name.upper(),path,file,call.lineno,{}


def operations(files):
    for item in _contracts(files):
        yield item[:5]


def matches(docs,features):
    groups=defaultdict(lambda:defaultdict(list))
    for doc in docs:
        key=doc['id']
        for op,name,path,file,line,fields in _contracts(doc['files']):
            bucket=groups[op,name,path][key]
            if len(bucket)<10:
                bucket.append((file,line,fields))
            found=features.setdefault(key,{})
            if len(found)<10:
                found.setdefault(op+' '+name,[file,line,'Implementation'])
    rows=[]
    for (op,name,path),first in sorted(groups.items()):
        if op not in ('Write','Call'):
            continue
        second=groups.get(('Read' if op=='Write' else 'Serve',name,path),{})
        if len(first)*len(second)>48:
            continue
        for a in sorted(first):
            for b in sorted(second):
                if a==b:
                    continue
                options=[]
                for f,i,w in first[a]:
                    for g,j,r in second[b]:
                        level='Method and path' if op=='Call' else compare(w,r)
                        if level and not (level=='Format only' and name in ('CSV','JSON')):
                            options.append([level,f,i,g,j])
                if options:
                    level,f,i,g,j=min(options,key=lambda x:['Fields and types','Field names','Method and path','Format only'].index(x[0]))
                    rows.append([a,b,op+' '+name,f,i,g,j,level])
    return rows[:24]
