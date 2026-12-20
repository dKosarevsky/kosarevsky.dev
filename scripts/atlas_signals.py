"""Independent evidence for themes, classifier evaluation and constellation layout."""
from collections import defaultdict
import re
import networkx as nx


BOOK = re.compile(r"\b(?:book(?! (?:a |an |the |your |my |our |now|online|tickets?|rooms?|flights?|appointments?))|textbook|учебник|книга)\b")
GAME = re.compile(r"\b(?:(?:browser|arcade|playable|mobile|multiplayer|puzzle|video|online|heist|horror|chess|strategy) game|game (?:about|where|for))\b")


def infer(doc, fields, scores, classify):
    """Prefer an explicit medium or task over incidental mentions in a README."""
    title, intro, body = fields
    main = title+' '+intro[:260]
    text = main+' '+body[:300]
    if re.search(r'\b(personal portfolio|personal projects and games|profile readme)\b',main):
        return 7
    if doc.get('repo') and len(set(doc['repo'].lower().split('/')))==1:
        return 7
    if GAME.search(main) and not re.search(r'\b(?:book|tutorial|course) (?:about|on|for)\b',main):
        return 1
    if BOOK.search(main) or re.search(r"\b(flashcards|spaced repetition|graduate qualification work|учебный проект)\b",main):
        return 3
    if re.search(r'\bbook (?:a|an|the|your|my|our) \w+',main):
        return 5
    if re.search(r'\b(airflow|smtp|network programming|data engineering|компьютерные сети)\b',text):
        return 6
    if re.search(r'\b(modelling labs|mathematical modelling|opencv labs|interactive story|civilizations)\b',text):
        return 2
    if re.search(r'\b(heist game|tower defense|arcade game|battleship|horror game|playable game|retro chess|jump dash|dodge hazards|catch the toys)\b',main):
        return 1
    if re.search(r'\b(course project|bachelor\w* graduate|домашние задания|семестр|engineering fundamentals lab|education|first steps|учебный курс|infosec labs)\b',text):
        return 3
    if re.search(r'\b(speech recognition|speech to text|text to speech|voice interface|voice synthesis)\b',main):
        return 4
    if re.search(r'\b(mcp|ai agents?|personal assistant|coding agents?|learned tta|agent evals?|agent anvil)\b',main):
        return 0
    if re.search(r'\b(cli|toolkit|library|transforming app|dependency health|schema inference|file converter|image loading|hiring|build context|issue exports|data quality|test fixtures|stream parser|django|downloader|parsers|npx card|web dev|bindings|python package|offline app)\b',text):
        return 5
    group = classify(fields,scores)
    if group==7 and any(p in doc['files'] for p in ('pyproject.toml','Cargo.toml','package.json')) and len(intro+body)>40:
        return 5
    return group


# Extra synonyms only affect concept membership. No project identifiers or labels
# are passed to the text matcher or used as training targets for these rules.
TERMS = {
    'Language models':r'llms?|gpt(?! \d)|chatgpt',
    'Agent design':r'designing (?:ai )?agents|architecture of a search agent|workflow layer for coding agents',
    'Agent reliability':r'retries.{0,50}recovery|workflow failures|failure clusters',
    'Agent evaluation':r'agent anvil|eval harness|agent benchmarks?',
    'Prompt engineering':r'compact (?:chatgpt )?prompts|concise.{1,25}answers',
    'Local inference':r'local speech|local tts|offline first speech|on device llm',
    'Voice interfaces':r'speech recognition|voice interface|speech synthesizer',
    'Image processing':r'image processing|image loading|learned tta',
    'Computer vision':r'image augmentation|learned tta|opencv|deepfake|zebra horse',
    'Space & physics':r'black hole|orbital mechanics|spacetime',
    'Cultural history':r'manuscript fragments|jade|pu.er tea|civilizations|цивилизаций',
    'Software testing':r'test fixtures|failing split|eval harness|regression suite',
    'Dependency analysis':r'dependencies checking|dependency scanner|import scanning',
    'Music':r'music i compose|pitch and rhythm',
    'Agent games':r'human and ai player|human or ai|agent mode',
    'Data pipelines':r'airflow|data engineering',
    'Puzzle & strategy':r'battleship|chess|tower defense',
    'Narrative worlds':r'heist game|interactive fiction|сюжетный|narrative horror',
    'Arcade games':r'arcade|snake on the surface|dodge hazards|jump dash|catch the toys',
    'Chinese culture':r'jade|pu.er tea|китайск\w+|ключей канси',
    'Interactive visualization':r'interactive (?:solar system |historical )?atlas|interactive multiverse|interactive mathematical|интерактивная сравнительная',
    'Developer productivity':r'issue exports|dockerignore|coding agents|git worktrees',
    'Data validation':r'data quality|schema validation|validate json',
    'Text processing':r'countwords|countlines|лишних пробелов|remove extra spaces',
    'University courses':r'семестр|engineering fundamentals lab|infosec labs|course project|bmstu',
    'Programming exercises':r'first steps(?! in data)|learn more|web labs|лишних пробелов|домашние задания',
    'Agent collaboration':r'collaborative projects|collaborative agents|agent teams',
    'Agent environments':r'agents forum|agent mode|human or ai|human and ai player|synthetic agent anvil scenarios|scenarios for agents|agent environments?',
    'Model benchmarking':r'benchmarks and evals|llm benchmark|benchmark still in development|benchmark first lab|benchmarks for compact',
    'Code review':r'independent reviews|code review|review agents?',
    'Network programming':r'компьютерные сети|smtp client|highload server',
    'Data collection':r'crawler|video downloader|web scraper',
    'Modelling':r'modelling labs|math modelling',
    'Personal profiles':r'npx card|personal projects and games|personal portfolio',
    'Speech recognition':r'voice input|dictation|speech engine',
    'Voice & sound':r'speech synthesizer|pitch and rhythm|speech to text',
    'Generative audio':r'speech synthesizer|music i compose with ai',
    'Space & flight':r'planetary positions|space routes',
    'Interactive storytelling':r'illustrated interactive|сюжетный|guided journeys|pu.er tea|interactive (?:story|timeline)',
    'Multiplayer':r'human and ai player|human or ai|online or in agent mode',
    'Digital humanities':r'kangxi|шкала цивилизаций|manuscript fragments',
    'Scientific storytelling':r'mineralogy|interactive mathematical|planetary positions',
    'Interactive atlases':r'solar system atlas|шкала цивилизаций|interactive atlas',
    'LLM evaluation':r'llm benchmark|benchmarks? for compact|benchmark first lab',
    'Agent tools':r'agent tools|tool using agents|mcp server',
    'Reproducible fixtures':r'test fixtures|reduced fail\w*|fixture you can replay',
    'Data engineering':r'data quality|airflow|data engineering',
    'Web APIs':r'http api|http or websocket|rest api|restful api',
    'Databases':r'postgresql|database course|mongodb|sql queries',
    'Personal productivity':r'personal assistant|issue exports|task management',
    'Web applications':r'web app(?:lication)?|django|reverse hiring|web development',
    'Data ingestion':r'web scraping|crawler|data engineering|data ingestion',
}
TOOLS = {'PyO3':'Rust & Python','AlbumentationsX':'Image augmentation','OpenCV':'Image processing',
         'FastAPI':'Web APIs','PyTorch':'Deep learning','Django':'Web applications','SQLAlchemy':'Databases'}
SECTIONS = {
    'Agent systems':'Agent design|Agent evaluation|Agent reliability|Agent collaboration|Agent environments|Model benchmarking|Code review|Agent tools|Agent skills|LLM evaluation|Prompt engineering|Language models|Local inference',
    'Sound & music':'Voice interfaces|Voice & sound|Music|Speech recognition|Generative audio',
    'Games':'Agent games|Browser games|Puzzle & strategy|Multiplayer|Arcade games|Narrative worlds',
    'Research & culture':'Space & physics|Scientific storytelling|Space & flight|Interactive atlases|Cultural history|Chinese culture|Digital humanities|Interactive storytelling|Interactive visualization|Modelling',
    'Data & vision':'Data collection|Data ingestion|Data engineering|Data pipelines|Data science|Data validation|Image augmentation|Image processing|Computer vision|Deep learning|Databases|Schema inference',
}


def discover(docs, fields, concepts, vocabulary, tech, initial, imports):
    origins=defaultdict(dict)
    for doc,parts,modules in zip(docs,fields,imports):
        key=doc['id']
        # Limit the impact of boilerplate and site-wide navigation.
        text=' '.join(parts[:2])+' '+parts[2][:280]
        if 'personal projects and games' in text:
            text=parts[1][:120]
        for label,pattern in TERMS.items():
            if re.search(r'\b(?:'+pattern+r')\b',text):
                origins[label][key]='t'
        for label,(_,pattern) in vocabulary.items():
            if re.search(pattern,text):
                origins[label][key]='t'
        # These are independently observable traits, never inferred from an ID list.
        paths=set(doc.get('paths',[]))|set(doc['files'])
        if 'Dockerfile' in paths and any(re.fullmatch(r'(docker-)?compose\.ya?ml',p) for p in paths):
            origins['Service deployment'][key]='f'
        if any(p.endswith('/api.py') for p in paths) and any(p.endswith('/serializers.py') for p in paths):
            origins['Web APIs'][key]='f'
        names=' '.join(p.lower() for p in paths if p.endswith('.py'))
        if doc.get('repo') and len(set(doc['repo'].casefold().split('/')))==1 and 'README.md' in paths:
            origins['Personal profiles'][key]='f'
        if re.search(r'\b(?:mlcourse\.ai|data engineering zoomcamp)\b',text):
            origins['Data science'][key]='t'
        if {'python','education'}<=set(doc.get('topics',[])):
            origins['Python learning'][key]='g'
        if (re.search(r'(?:speed_test|execution_time|remove_espaces|remove_extra_spaces)',names) and 'experiment' in text) or (
                re.search('iterator.generator',names) and 'speed_test' in names):
            origins['Programming exercises'][key]='f'
            origins['Python learning'][key]='f'
        html=doc.get('html','').lower()
        if html and (re.search(r'\baction[- ]platforming\b',html) or
                '<canvas' in html and re.search(r'\b(arcade game|поймай игрушки|catch the toys)\b',html)):
            origins['Browser games'][key]='t'
            if re.search(r'action[- ]platforming|catch the toys|поймай игрушки',html):
                origins['Arcade games'][key]='t'
        if modules.keys() & {'pip:sqlalchemy','pip:pymongo','pip:psycopg2'}:
            origins['Databases'][key]='f'
        elif 'pip:sqlite3' in modules:
            # Storage in an example or local cache remains an engineering
            # signal. A database course can still explicitly claim this topic.
            origins['Databases'].setdefault(key,'u')
        if any(re.match(r'count(?:chars|words|lines)\.py',p,re.I) for p in doc.get('paths',[])):
            origins['Text processing'][key]='f'
        if any(p.endswith('crawler.py') for p in doc['files']):
            for label in ('Data collection','Data ingestion'):
                origins[label][key]='f'
        if 'package.json' in doc['files'] and re.search(r'\b(game|chess|battleship|arcade|horror|playable)\b',parts[0]+' '+parts[1][:220]):
            origins['Browser games'][key]='f'
    for label in initial:
        for key in concepts[label]:
            origins[label][key]='g'
    for tool,label in TOOLS.items():
        for key,*_ in tech.get(tool,[]):
            origins[label].setdefault(key,'s')
    # Prefer the more specific medium for games already known to run in a browser.
    for id in concepts.get('Browser games',[]):
        origins['Web applications'].pop(id,None)
    for label,found in origins.items():
        ids=list(dict.fromkeys(concepts.get(label,[])+list(found)))
        if len(ids)>1:
            concepts[label]=ids
    return origins


def layout(concepts, systems, edges):
    """Group overlapping work without creating project-to-project edges."""
    from itertools import combinations
    graph=nx.Graph()
    for members in sorted({tuple(sorted(ids)) for ids in concepts.values() if 2<=len(ids)<=12}):
        for a,b in combinations(members,2):
            graph.add_edge(a,b,weight=graph.get_edge_data(a,b,{}).get('weight',0)+1)
    for a,b,kind,*_ in edges:
        if kind not in ('stack','similar'):
            graph.add_edge(a,b,weight=graph.get_edge_data(a,b,{}).get('weight',0)+3)
    if not graph.size():
        return {}
    communities=nx.community.louvain_communities(graph,seed=42)
    # Promote only groups whose shared subject has independent support.
    for community in communities:
        if len(community)<3:
            continue
        for name,ids in concepts.items():
            common=sorted(community.intersection(ids))
            if len(common)<3 or len(common)<len(community)*.6:
                continue
            if any(set(common)<=set(v) for v in systems.values()):
                continue
            if sum(w['weight'] for a,b,w in graph.subgraph(common).edges(data=True))<=len(common)*(len(common)-1)//2:
                continue
            systems.setdefault(name+' collection',common)
            break
    # A topic that spans communities can still be a collection if every
    # participant has a second signal to another member. Keep product families intact.
    for name,ids in concepts.items():
        members=set(ids)
        if not 3<=len(ids)<=8 or any(members<=set(group) for group in systems.values()):
            continue
        sub=graph.subgraph(members)
        if all(any(w['weight']>1 for w in sub[node].values()) for node in members):
            systems.setdefault(name+' collection',sorted(ids))
    # Weighted attraction layout, quantized for transfer. Overlap is handled in the renderer.
    coords=nx.spring_layout(graph,weight='weight',seed=42,iterations=55,method='force')
    return {node:[round(100*x),round(100*y)] for node,(x,y) in coords.items()}


def hierarchy(concepts):
    mapping={name:root for root,items in SECTIONS.items() for name in items.split('|')}
    return [list(SECTIONS).index(mapping[name]) if name in mapping else len(SECTIONS) for name in concepts]
