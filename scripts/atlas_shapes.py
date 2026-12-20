"""Static, file-local contract hints. No imports or execution of repository code."""
import ast
import json
import re

TYPES = {'str':'string','utf8':'string','string':'string','int':'integer','integer':'integer',
         'float':'number','double':'number','number':'number','bool':'boolean','boolean':'boolean'}


def primitive(value):
    if isinstance(value, ast.Constant):
        value = value.value
    if isinstance(value, (ast.Name,ast.Attribute)):
        value = getattr(value,'id',None) or value.attr
    if not isinstance(value,str):
        return None
    return TYPES.get(re.sub(r'\d+$','',value.lower()))


def obj(value):
    if isinstance(value,ast.Dict):
        return {k.value:v for k,v in zip(value.keys,value.values)
                if isinstance(k,ast.Constant) and isinstance(k.value,str)}
    if isinstance(value,dict):
        return value
    return {}


def contract(schema):
    fields={}
    for key,spec in obj(obj(schema).get('properties')).items():
        fields[key]=primitive(obj(spec).get('type'))
    return fields


def columns(value,types=False):
    if isinstance(value,(ast.List,ast.Tuple)):
        return {k.value:None for k in value.elts if isinstance(k,ast.Constant) and isinstance(k.value,str)}
    result={}
    for key,v in obj(value).items():
        if isinstance(v,(ast.List,ast.Tuple)):
            v=v.elts[0] if v.elts else None
        result[key]=primitive(v) if types else (
            primitive(type(v.value).__name__) if isinstance(v,ast.Constant) else None)
    return result


def name(x):
    return getattr(x,'id',getattr(x,'attr',''))


def schemas(files):
    out={}
    for path,text in sorted(files.items()):
        if not path.endswith('.schema.json') or len(text)>65536:
            continue
        try:
            out[path]=contract(json.loads(text))
        except (ValueError,RecursionError):
            pass
    return out


def samples(tree, external):
    """Infer the immediate receiver or explicit annotated binding within one scope."""
    models={}
    for cls in tree.body:
        if isinstance(cls,ast.ClassDef) and any(name(b)=='BaseModel' for b in cls.bases):
            models[cls.name]={s.target.id:primitive(s.annotation) for s in cls.body
                              if isinstance(s,ast.AnnAssign) and isinstance(s.target,ast.Name)}
    for scope in ast.walk(tree):
        if not isinstance(scope,(ast.Module,ast.FunctionDef,ast.AsyncFunctionDef)):
            continue
        bindings={}
        if not isinstance(scope,ast.Module):
            for arg in scope.args.args:
                if name(arg.annotation) in models:
                    bindings[arg.arg]=models[name(arg.annotation)]
        def shape(x):
            if isinstance(x,ast.Name):
                return bindings.get(x.id,{})
            if isinstance(x,ast.Call):
                fn=name(x.func)
                if fn in models:
                    return models[fn]
                if fn in ('model_dump','dict') and isinstance(x.func,ast.Attribute):
                    return shape(x.func.value)
                if fn in ('DataFrame','from_dict') and x.args:
                    return columns(x.args[0])
            return contract(x) or columns(x)
        def calls(node):
            if isinstance(node,(ast.FunctionDef,ast.AsyncFunctionDef,ast.ClassDef,ast.Lambda)):
                return
            if isinstance(node,ast.Call):
                yield node
            for child in ast.iter_child_nodes(node):
                yield from calls(child)
        for deco in getattr(scope,'decorator_list',[]):
            if isinstance(deco,ast.Call):
                yield deco,{},None
        for stmt in scope.body:
            for call in calls(stmt):
                fn=name(call.func)
                params={k.arg:k.value for k in call.keywords}
                receiver=getattr(call.func,'value',None)
                value=call.args[0] if call.args else None
                destination=next((params[k] for k in ('path','path_or_buf','file','path_or_buf_or_handle','file_name','file_path','path_or_buffer','fp') if k in params),value)
                fields={}
                if fn=='dump' and name(receiver)=='json':
                    destination=call.args[1] if len(call.args)>1 else params.get('fp')
                    fields=shape(value)
                elif fn.startswith(('write_', 'to_', 'sink_')):
                    fields=shape(receiver)
                else:
                    for k in ('columns','usecols','schema','dtype','dtypes','schema_overrides'):
                        v=params.get(k)
                        fields.update(contract(v) or columns(v,True) or shape(v))
                        if name(v) in models:
                            fields.update(models[name(v)])
                        literal=getattr(v,'value',None)
                        if isinstance(literal,str):
                            fields.update(external.get(literal,{}))
                yield call,fields,destination
            if isinstance(stmt,ast.Assign) and len(stmt.targets)==1 and isinstance(stmt.targets[0],ast.Name):
                bindings[stmt.targets[0].id]=shape(stmt.value)
            if isinstance(stmt,ast.AnnAssign) and isinstance(stmt.target,ast.Name):
                bindings[stmt.target.id]=models.get(name(stmt.annotation),shape(stmt.value))


def compare(writer,reader):
    """Names and literals never enter the published evidence."""
    if not writer or not reader:
        return 'Format only'
    if reader.keys()-writer.keys():
        return None
    typed=0
    for field,v in reader.items():
        u=writer[field]
        if v and u:
            if u!=v and (u,v)!=('integer','number'):
                return None
            typed+=1
    return 'Fields and types' if typed==len(reader) else 'Field names'
