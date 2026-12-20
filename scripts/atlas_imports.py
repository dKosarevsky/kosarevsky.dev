"""Read static, literal package imports. Never execute a repository or resolve its modules."""
import ast
from functools import lru_cache
import re


@lru_cache(maxsize=4)
def parser(rust, ts=''):
    import tree_sitter
    if ts:
        import tree_sitter_typescript as grammar
        lang = grammar.language_tsx if ts == '.tsx' else grammar.language_typescript
        return tree_sitter.Parser(tree_sitter.Language(lang()))
    if rust:
        import tree_sitter_rust as grammar
    else:
        import tree_sitter_javascript as grammar
    return tree_sitter.Parser(tree_sitter.Language(grammar.language()))


def imports(file, text):
    if file.endswith('.py'):
        try:
            tree = ast.parse(text)
        except (SyntaxError, ValueError, RecursionError):
            return
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    yield 'pip:'+alias.name.split('.')[0].replace('_','-').lower(), alias.lineno
            elif isinstance(node, ast.ImportFrom) and not node.level and node.module:
                yield 'pip:'+node.module.split('.')[0].replace('_','-').lower(), node.lineno
        return
    rust = file.endswith('.rs')
    if not rust and not file.endswith(('.js','.mjs','.ts','.tsx','.jsx')):
        return
    ts = next((suffix for suffix in ('.ts','.tsx') if file.endswith(suffix)), '')
    queue = [parser(rust,ts).parse(text.encode()).root_node]
    while queue:
        node = queue.pop()
        queue.extend(reversed(node.named_children))
        if node.has_error:
            continue
        if rust:
            if node.type not in ('use_declaration','extern_crate_declaration'):
                continue
            item = node.child_by_field_name('argument' if node.type=='use_declaration' else 'name')
            if item:
                name = re.match(rb'(?:::)?(\w+)',item.text)
                if name and name[1] not in (b'self',b'super',b'crate',b'std'):
                    yield 'cargo:'+name[1].decode().replace('_','-'), node.start_point.row+1
        else:
            item = node.child_by_field_name('source') if node.type in ('import_statement','export_statement') else None
            if node.type=='call_expression':
                fn = node.child_by_field_name('function')
                args = node.child_by_field_name('arguments')
                if fn and fn.text in (b'import',b'require') and args and args.named_child_count==1:
                    item = args.named_child(0)
            if item and item.type=='string':
                package = re.fullmatch(rb'((?:@[\w.-]+/)?[\w-][\w.-]*)(?:/.*)?',item.text[1:-1])
                if package:
                    yield 'npm:'+package[1].decode(), item.start_point.row+1


def import_index(files):
    result = {}
    for file,text in sorted(files.items()):
        for package,line in imports(file,text):
            result.setdefault(package,{}).setdefault(file,line)
    return result
