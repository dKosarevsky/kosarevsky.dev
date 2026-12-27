from atlas_imports import imports
import json
import unittest
from atlas_knowledge import build, classify, evidence, packages


def doc(name, **values):
    return dict(id=name, name=name, files={}, **values)


def matrix(texts):
    return [[0.0]*len(texts) for _ in texts]


class KnowledgeTest(unittest.TestCase):
    def test_medium_and_title_over_ambiguous_terms(self):
        for d, group in [
            (doc('agent-chess', topics=['game']), 1),
            (doc('dusk', topics=['horror']), 1),
            (doc('lights',html='<title>Игра в шахматы</title>'),1),
            (doc('field',html='<meta property="og:description" content="Physics research">'),2),
            (doc('agent-arch',description='A practical book about AI agents.'),3),
            (doc('unnamed'),7),
        ]:
            with self.subTest(name=d['name']):
                self.assertEqual(classify(evidence(d),[0.0]*7),group)

    def test_nearest_label_and_ambiguous_title(self):
        docs=[doc('first',label=4),doc('second',description='Find a tune and listen to uninterrupted songs.')]
        def near(texts):
            scores=matrix(texts)
            scores[1][0]=.8
            return scores
        self.assertEqual(build(docs,near)['topics']['second'],4)

    def test_manifest_links_and_no_raw_content(self):
        a,b=doc('a'),doc('b')
        a['files']['pyproject.toml']='[project]\nname="fast_loader"'
        b['files']['pyproject.toml']='[project]\ndependencies=["fast-loader>=2"]'
        b['files']['README.md']='Some raw text'
        result=build([a,b],matrix)
        self.assertEqual(result['edges'],[['b','a','depends',100,'pyproject.toml',2]])
        self.assertNotIn('raw text',json.dumps(result))
        self.assertEqual(packages({'package.json':'{'}),{})
        self.assertEqual(packages({'Cargo.toml':'[dependencies]\nx={package="fast"}'})['cargo'][1],{'cargo:fast'})

    def test_reference_direction_and_exact_match(self):
        a,b,c=doc('a'),doc('b',repo='x/project'),doc('c',repo='x/project-v2')
        a['files']['README.md']='[v2](https://github.com/x/project-v2/)'
        self.assertEqual(build([a,b,c],matrix)['edges'],[['a','c','ref',96,'README.md',1]])

    def test_weak_evidence_does_not_form_edges(self):
        docs=[doc('a'),doc('b')]
        self.assertFalse(build(docs,matrix)['edges'])
        self.assertFalse(build(docs,lambda t:[[.98]*len(t)]*len(t))['edges'])

    def test_semantic_neighbors_are_bounded(self):
        docs=[doc(str(i),label=4,description='Instruments and classical compositions for an orchestra.') for i in range(9)]
        result=build(docs,lambda t:[[.75]*len(t)]*len(t))
        self.assertTrue(result['edges'])
        for d in docs:
            self.assertLessEqual(sum(d['id'] in edge[:2] for edge in result['edges']),3)

    def test_review_and_common_stack_do_not_override_direct_evidence(self):
        docs = [doc(name,label=0,description='A long description about voice synthesis and software.')
                for name in ('anima-dao','animo')]
        docs[1]['repo']='a/voice'
        for d in docs:
            d['files']['package.json']='{"dependencies":{"react":"1","lucide-react":"2","react-dom":"3"}}'
        full=lambda t:[[.97]*len(t)]*len(t)
        self.assertEqual(build(docs,full)['edges'],[])
        docs[0]['files']['README.md']='https://github.com/a/voice'
        self.assertEqual(build(docs,full)['edges'][0][2],'ref')
        docs[0]['files'].clear()
        docs[0]['files']['package.json']=docs[1]['files']['package.json']
        docs[0]['id']='other'
        self.assertEqual(build(docs,matrix)['edges'],[])

    def test_workflows_optional_deps_and_unlimited_references(self):
        root=doc('library',repo='a/lib')
        root['files']['pyproject.toml']='[project]\nname="lib_name"'
        consumers=[doc(str(i)) for i in range(10)]
        for d in consumers:
            d['files']['.github/workflows/test.yml']='# uses: a/lib@old\n- uses: a/lib@v1'
        consumers[0]['files']['pyproject.toml']='[project.optional-dependencies]\nextra=["lib-name>=1"]'
        result=build([root,*consumers],matrix)
        self.assertEqual(len(result['edges']),10)
        self.assertEqual(result['edges'][0][2:],['optional',100,'pyproject.toml',2])
        self.assertEqual(result['edges'][1][2:],['uses',99,'.github/workflows/test.yml',2])
        self.assertEqual(len(result['systems']['library']),11)

    def test_multilingual_concepts_and_no_false_reference(self):
        docs=[doc('first',description='Оценка агентов'),doc('second',description='Agent evaluation')]
        docs[1]['repo']='a/lib'
        docs[0]['files']['action.yml']='uses: a/lib-extra@main'
        result=build(docs,matrix)
        self.assertEqual(result['concepts']['Agent evaluation'],['first','second'])
        self.assertFalse(result['edges'])

    def test_repeated_specific_github_topic_adds_a_concept(self):
        docs=[doc(name,topics=['python','space-flight','x','space-flight']) for name in ('a','b')]
        self.assertEqual(build(docs,matrix)['concepts'],{'Space flight':['a','b']})

    def test_named_relations_require_explicit_text_and_target(self):
        for term,expected in [('inspired by','inspired'),('implements','implements'),('part of','part')]:
            a,b=doc('a'),doc('b',repo='owner/target')
            a['files']['README.md']=term+' [tool](https://github.com/owner/target)'
            self.assertEqual(build([a,b],matrix)['edges'][0][2],expected)

    def test_two_consumers_do_not_get_a_similarity_shortcut(self):
        root=doc('runner',repo='a/runner')
        clients=[doc(name,label=0,description='A project for agent evaluation and benchmarking.')
                 for name in ('first','second')]
        for client in clients:
            client['files']['.github/workflows/ci.yml']='- uses: a/runner@main'
        links=build([root,*clients],lambda t:[[.91]*len(t)]*len(t))['edges']
        self.assertEqual([link[2] for link in links],['uses','uses'])

    def test_static_imports_skip_local_modules_comments_and_expressions(self):
        for path, text, expected in [
            ('a.py', '# import foo\nfrom .bar import x\nfrom core_sdk.util import a', [('pip:core-sdk',3)]),
            ('b.rs', 'use crate::x;\nuse foo_core::Bar;', [('cargo:foo-core',2)]),
            ('c.js', """import x from '@org/tool/sub';
require("lib"); require(variable); import('./local.js');
// require('ignored')
const ignored = "import foo from 'bar'";""", [('npm:@org/tool',1),('npm:lib',2)]),
        ]:
            with self.subTest(path=path):
                self.assertEqual(list(imports(path,text)), expected)

    def test_multiple_sources_and_reciprocal_links(self):
        a,b=doc('a',repo='org/a'),doc('b',repo='org/b')
        a['files']={'pyproject.toml':'[project]\ndescription="sdk"\ndependencies=["sdk"]',
                    'main.py':'import sdk'}
        b['files']={'pyproject.toml':'[project]\nname="sdk"', 'README.md':'https://github.com/org/a'}
        graph=build([a,b],matrix)
        self.assertEqual(graph['edges'],[['a','b','depends',100,'pyproject.toml',3]])
        self.assertEqual({(p[0],p[1],p[2]) for p in graph['proofs']},{('a','b','imports'),('b','a','ref')})
        b['stub']=True
        graph=build([a,b],matrix)
        self.assertEqual(graph['edges'],[])
        self.assertEqual(graph['topics']['b'],7)

    def test_dense_explicit_references_form_a_family(self):
        docs=[doc(n,repo='org/'+n) for n in 'abc']
        for d,other in zip(docs,'bca'):
            d['files']['README.md']='https://github.com/org/'+other
        self.assertIn(['a','b','c'],build(docs,matrix)['systems'].values())

    def test_tech_sources_prioritize_import_and_ignore_stub(self):
        one,two=doc('one',language='Python',paths=['Dockerfile']),doc('two',stub=True)
        one['files']['app.py']='# import torch\nimport streamlit as st'
        two['files']['cli.py']='import streamlit'
        tech=build([one,two],matrix)['tech']
        self.assertEqual(tech['Streamlit'],[['one','import','app.py',2]])
        self.assertEqual(tech['Docker'],[['one','tree','Dockerfile']])
        self.assertEqual(tech['Python'],[['one','language']])
        self.assertNotIn('PyTorch',tech)

    def test_discover_and_merge_phrases(self):
        from atlas_discovery import phrases
        examples=[doc(x,description='Coral mapping') for x in 'ab']
        fields=[evidence(d) for d in examples]
        high=lambda texts:[[.90]*len(texts) for t in texts]
        concepts={}
        self.assertEqual(phrases(examples,fields,concepts,high),{'Coral mapping':['a','b']})
        concepts={'Reef mapping':['a','c']}
        self.assertEqual(phrases(examples,fields,concepts,high),{'Reef mapping':['b']})
        self.assertEqual(phrases(examples,fields,{},matrix),{})

    def test_new_family_requires_two_independent_signals(self):
        from atlas_discovery import families
        concepts={'Reef mapping':['a','b','c']}
        systems={}
        families(concepts,systems,[])
        self.assertFalse(systems)
        concepts['Diving']=['a','b','c','d']
        families(concepts,systems,[])
        self.assertEqual(systems,{'Reef mapping collection':['a','b','c']})

    def test_lineage_needs_a_named_target(self):
        for term,expected in [('evolved from','evolved'),('extends','extends'),('documented in','documented')]:
            a,b=doc('a'),doc('b',repo='user/map')
            a['files']['README.md']=term+' [map](https://github.com/user/map)'
            self.assertEqual(build([a,b],matrix)['edges'][0][2],expected)

    def test_book_and_music_formats_extend_to_new_entries(self):
        docs=[doc('x',label=3,description='A book on computing'),doc('y',label=4,description='Original music')]
        self.assertEqual(build(docs,matrix)['formats'],{'x':'Book','y':'Creative work'})

    def test_requirements_are_data_only(self):
        d=doc('new')
        d['files']['requirements.txt']='# torch\nonnxruntime==1.2\n-r extra.txt'
        self.assertEqual(build([d],matrix)['tech'],{'ONNX Runtime':[['new','manifest','requirements.txt',2]]})

    def test_nested_manifests_tsx_and_exact_package_name(self):
        d=doc('new')
        d['files']={
            'native/Cargo.toml':'[package]\nname="native"',
            'ui/package.json':'{\n "dependencies":{\n "@lib/react":"1",\n "react":"19"\n}\n}',
            'ui/main.tsx':'import {Canvas} from "three"; const element=<span/>',
            'ui/lib.ts':'import type { Thing } from "next";'
        }
        tools=build([d],matrix)['tech']
        self.assertEqual(tools['React'],[['new','manifest','ui/package.json',4]])
        self.assertEqual(tools['Rust'],[['new','tree','native/Cargo.toml']])
        self.assertEqual(tools['Three.js'][0][1:3],['import','ui/main.tsx'])
        self.assertEqual(tools['Next.js'][0][1:3],['import','ui/lib.ts'])

    def test_independent_concepts_and_no_project_name_shortcut(self):
        docs=[doc('a',description='A web application with PostgreSQL.'),
              doc('b',description='A task management web application.'),
              doc('c',description='Personal assistant for a travelling team.')]
        k=build(docs,matrix)
        self.assertEqual(k['concepts']['Personal productivity'],['b','c'])
        self.assertEqual(k['concepts']['Web applications'],['a','b'])
        self.assertEqual(k['audit'],[0,0,4,4])
        self.assertEqual(k['evidence'],['tt','tt'])
        self.assertEqual(set(k['positions']),{'a','b','c'})
        self.assertEqual(k['edges'],[])

    def test_medium_and_status_are_separate(self):
        a=doc('manual',description='A book about audio agents',label=0)
        b=doc('encoder',description='A planned speech recognition API.')
        c=doc('converter',description='File converter for music.')
        c['files']['README.md']='[Book](https://example.com)'
        k=build([a,b,c],matrix)
        self.assertEqual(k['formats'],{'manual':'Book','encoder':'Design'})
        self.assertEqual(k['topics'],{'manual':0,'encoder':4,'converter':5})
        self.assertEqual(k['audit'][:2],[0,1])

    def test_new_verbs_need_a_target(self):
        for verb in ('explores','teaches'):
            a,b=doc('x'),doc('y',repo='org/new')
            a['files']['README.md']=verb+' https://github.com/org/new'
            self.assertEqual(build([a,b],matrix)['edges'][0][2],verb)

    def test_medium_regressions(self):
        examples = [doc('court', description='Book a court and pay for a tennis lesson online.'),
                    doc('author', description='An arcade game about writing a book.'),
                    doc('world', description='A browser game about training AI agents to build bridges.')]
        k=build(examples,matrix)
        self.assertEqual(k['topics'],{'court':5,'author':1,'world':1})
        self.assertNotIn('Book',k['formats'].values())

    def test_template_filter_and_precise_relations(self):
        a,b=doc('demo',sha='1'*40),doc('engine',repo='org/engine')
        url='https://github.com/org/engine'
        a['files']['README.md']='~~~json\n{"url":"'+url+'/actions/runs/123456789"}\n~~~\n'
        self.assertFalse(build([a,b],matrix)['edges'])
        for verb,kind in [('evaluates','evaluates'),('demonstrates','demonstrates'),
                          ('competes with','competes'),('shares a domain with','shares-domain')]:
            a['files']['README.md']='~~~\n'+url+'\n~~~\n'+verb+' '+url
            k=build([a,b],matrix)
            self.assertEqual(k['edges'][0][2:], [kind,97,'README.md',4])
            self.assertEqual(k['revisions'],{'demo':'1'*40})
        a['files']={'docs/case/README.md':'Inspired by the\n[original]('+url+')'}
        self.assertEqual(build([a,b],matrix)['edges'][0][2],'inspired')

    def test_document_and_module_discovery(self):
        from atlas_discovery import phrases
        docs=[doc('one'),doc('two')]
        docs[0]['files']['docs/overview.md']='## Coral mapping'
        docs[1]['files']['src/coral_mapping.py']=''
        self.assertEqual(phrases(docs,[evidence(d) for d in docs],{},lambda t:[[.9]*len(t)]*len(t)),
                         {'Coral mapping':['one','two']})

    def test_agent_participation_and_graph_cuts(self):
        k=build([doc('alpha',description='Play in agent mode.'),
                 doc('beta',description='An agents forum with collaborative projects.')],matrix)
        self.assertIn('Agent environments',k['cuts'])
        self.assertNotIn('Agent collaboration',k['concepts'])


class IntelligenceTest(unittest.TestCase):
    def test_structural_matches_and_test_isolation(self):
        from atlas_intelligence import enrich
        a=doc('a')
        a['files']={'main.py':'class MonteCarlo:\n    pass\n@app.post("/x")\ndef run(): pass'}
        a['samples']={'tests/test_voice.py':'import pytest\ndef test_speech_to_text(): pass'}
        b=doc('b')
        b['files']={'main.ts':'function monteCarlo() {}'}
        concepts,tech={},{}
        detail=enrich([a,b],concepts,{},tech)
        self.assertEqual(concepts,{'Monte Carlo':['a','b']})
        self.assertEqual(detail['roles']['pytest'],['Test'])
        self.assertEqual(detail['features']['a']['API route'][1],3)
        self.assertEqual(detail['features']['a']['Speech recognition'][2],'Verification')
        self.assertNotIn('speech_to_text',json.dumps(detail))

    def test_multiple_signals_for_new_ecosystems(self):
        from atlas_intelligence import infer_families
        docs=[doc('a',repo='o/river'),doc('b',repo='o/river-cli')]
        systems={}
        infer_families(systems,{'Water':['a','b']},[['a','b','similar']],docs)
        self.assertFalse(systems)
        infer_families(systems,{'Water':['a','b']},[['b','a','imports']],docs)
        self.assertEqual(systems,{'River':['a','b']})

    def test_real_crossing_and_editorial_bypass(self):
        docs=[doc('a'),doc('b')]
        docs[0]['files']={'main.js':'const x = new WebSocket(url);'}
        docs[1]['files']={'README.md':'Streams audio over WebSocket.'}
        self.assertIn('WebSocket streaming',build(docs,matrix)['cuts'])
        self.assertNotIn('WebSocket streaming',build(docs,matrix,[['a','b','Curated']])['cuts'])

    def test_relation_verbs_use_directional_evidence(self):
        for verb,kind in [('verifies','verifies'),('experiments with','experiment')]:
            a=doc('a')
            a['files']={'README.md':verb+' https://github.com/org/b'}
            self.assertEqual(build([a,doc('b',repo='org/b')],matrix)['edges'][0][:3],['a','b',kind])

    def test_distinguish_evidence_and_ignore_unsupported_claims(self):
        from atlas_intelligence import enrich
        from atlas_semantics import affirmative
        text='Does not support Flink\n## Roadmap\nWebGL\n### Details\nRust\n## Usage\nCLI'
        self.assertEqual(list(affirmative(text)),['','','','','','## Usage','CLI'])
        a=doc('a',samples={'tests/ui.ts':"test('human and agent documentation links resolve locally', check)"})
        a['files']={'adapter_templates.py':'def monte_carlo(): pass',
                    'ui.ts':'const example = "https://example.org/demo.jsonl";'}
        found=enrich([a],{},{},{})['features']['a']
        self.assertNotIn('Human–agent play',found)
        self.assertEqual(found['Monte Carlo'][2],'Example')
        self.assertEqual(found['JSON Lines'][2],'Mention')

    def test_toolchains_and_local_module_evidence(self):
        from atlas_semantics import extra_sources, module_edges, TYPES
        a=doc('a')
        a['files']={'pubspec.yaml':'dependencies:\n  flutter:\n    sdk: flutter',
                    'main.dart':"import 'package:flutter/widgets.dart';",
                    'scene.js':"canvas.getContext('webgl2')",'fx.frag':'void main(){}',
                    'data.sql':'SELECT 1','tests/example.java':'example'}
        self.assertEqual({r[0] for r in extra_sources(a)}, {'Flutter','Dart','WebGL','GLSL','SQL'})
        files={'lib/a.py':'from .b import x\nimport external','lib/b.py':'x=1',
               'app.ts':"import {x} from './lib/x.js'",'lib/x.ts':'export const x=1;'}
        self.assertEqual(list(module_edges(files)),[['app.ts',1,'lib/x.ts'],['lib/a.py',1,'lib/b.py']])
        self.assertEqual([TYPES[s] for s in ('Monte Carlo','Parquet','Human–agent play')],['a','f','m'])

    def test_discover_only_integrated_families(self):
        from atlas_semantics import communities
        docs=[doc(name,created='2026-01') for name in 'abc']
        links=[['a','b','ref'],['a','c','ref'],['b','c','ref']]
        groups={}
        communities(docs,groups,{'Topic':'abc'},links)
        self.assertFalse(groups)
        links[0][-1]='uses'
        communities(docs,groups,{'Topic':'abc'},links)
        self.assertEqual(groups,{'Topic network':['a','b','c']})

    def test_auxiliary_storage_is_not_a_primary_subject(self):
        a,b=doc('exercise'),doc('cache')
        a['files']={'patterns/confirm/demo.py':'import sqlite3'}
        b['files']={'src/core.py':'import sqlite3\n# temporary spool'}
        data=build([a,b],matrix)
        pos=list(data['concepts']).index('Databases')
        self.assertEqual(data['evidence'][pos],'uu')
        self.assertEqual(data['detail']['roles']['SQLite'],['Example','Storage'])
        self.assertEqual(data['detail']['features']['exercise']['Databases'][1],1)

    def test_build_and_test_roles_keep_both_citations(self):
        a=doc('one')
        a['files']={'scripts/build.py':'import numpy'}
        a['samples']={'tests/test_run.py':'import numpy'}
        data=build([a],matrix)
        self.assertEqual(data['detail']['roles']['NumPy'],['Build + Test'])
        self.assertEqual(data['detail']['more']['one']['Technology:NumPy'],[['tests/test_run.py',1,'Test']])

    def test_build_import_preserves_dev_manifest(self):
        a=doc('one')
        a['files']={'scripts/generate.mjs':"import { chromium } from 'playwright';",
                    'package.json':'{"devDependencies":{"playwright":"*"}}'}
        data=build([a],matrix)
        self.assertEqual(data['detail']['more']['one']['Technology:Playwright'],[['package.json',1,'Test']])

    def test_legacy_sections_and_future_tense(self):
        from atlas_semantics import affirmative
        text='We will support MCTS.\n# Legacy\nWebGL\n# Active\nData analysis\nRemoved support for older SQL.'
        self.assertEqual(list(affirmative(text)),['','','','# Active','Data analysis',''])

    def test_long_phrases_and_automatic_aliases(self):
        from atlas_discovery import phrases
        high=lambda t:[[.93]*len(t) for _ in t]
        docs=[doc(id,description='Coastal reef mapping') for id in 'ab']
        result=phrases(docs,[evidence(d) for d in docs],{},high)
        self.assertIn('Coastal reef mapping',result)
        docs=[doc(id,description='Reef surveys') for id in 'ab']
        aliases={}
        phrases(docs,[evidence(d) for d in docs],{'Reef survey':['a','c']},high,aliases)
        self.assertEqual(aliases['reef surveys'],'Reef survey')

    def test_documented_tasks_beyond_intro_need_two_witnesses(self):
        from atlas_discovery import phrases
        high=lambda t:[[.93]*len(t) for _ in t]
        docs=[doc(id) for id in 'ab']
        for d in docs:
            d['files']={'README.md':'x '*600+'\nMap terrain with survey tools.\n$ geo map-terrain'}
        def extract():
            return phrases(docs,[[''] for _ in docs],{},high)
        self.assertEqual(extract(),{'Map terrain':['a','b']})
        docs[1]['files']['README.md']='## Roadmap\nMap terrain\n$ geo map-terrain'
        self.assertFalse(extract())

    def test_roles_follow_paths_before_project_description(self):
        from atlas_intelligence import role
        def scope(file):
            return role('Python',['import',file,1],dict(copy='Run experiments',files={}))
        self.assertEqual(scope('src/service.py'),'Runtime')
        self.assertEqual(scope('pkg/experiments/main.py'),'Experiment')
        self.assertEqual(scope('pkg/tests/main.py'),'Test')
        self.assertEqual(scope('scripts/build.py'),'Build')

    def test_new_phrases_need_a_shared_anchor_and_high_similarity(self):
        from atlas_discovery import phrases
        high=lambda t:[[.93]*len(t) for _ in t]
        docs=[doc(id) for id in 'ab']
        def find(a,b,score=high):
            return phrases(docs,[[a],[b]],{},score)
        self.assertEqual(list(find('coastal mapping','coastal surveys').values()),[['a','b']])
        self.assertFalse(find('coastal mapping','reef surveys'))
        self.assertFalse(find('coastal mapping','coastal surveys',matrix))
        self.assertFalse(find('albumentations augmentation','albumentationsx augmentation'))

    def test_negative_readme_keeps_code_and_marks_line(self):
        a=doc('one')
        a['files']={'main.py':'import numpy','README.md':'Tools\nNo longer uses NumPy.'}
        data=build([a],matrix)
        self.assertEqual(data['detail']['conflicts'],{'one':{'NumPy':2}})
        self.assertEqual(data['tech']['NumPy'][0][2],'main.py')

    def test_local_module_paths_and_lazy_imports(self):
        from atlas_semantics import module_edges
        files={'pkg/run.py':'from . import other','pkg/other.py':'',
               'src/app.ts':"const view = import('./view')",'src/view/index.ts':'',
               'src/main.rs':'use crate::store::open;', 'src/store.rs':''}
        self.assertEqual(list(module_edges(files)),[
            ['pkg/run.py',1,'pkg/other.py'],['src/app.ts',1,'src/view/index.ts'],
            ['src/main.rs',1,'src/store.rs']])

    def test_embedding_community_requires_text_and_namespace(self):
        from atlas_discovery import semantic_groups
        docs=[doc(i,repo='group/coast-'+i) for i in 'abcd']
        fields=[['coastal erosion',i] for i in 'abc']+[['ocean waves','d']]
        similarities=[[.9 if i<3 and j<3 else .1 for j in range(4)] for i in range(4)]
        concepts={'Geography':list('abcd')}
        groups,origins,auto={},{},{}
        semantic_groups(docs,fields,similarities,concepts,groups,origins,auto)
        self.assertEqual(auto,{'Coastal erosion':list('abc')})
        self.assertEqual(groups,{'Coastal erosion network':list('abc')})
        docs[0]['repo']='someone/other'
        groups.clear()
        semantic_groups(docs,fields,similarities,concepts,groups,origins,auto)
        self.assertFalse(groups)
        fields[0][0]='other'
        auto.clear()
        semantic_groups(docs,fields,similarities,{},groups,origins,auto)
        self.assertFalse(auto)

    def test_architecture_chain_and_explicit_format_operations(self):
        from atlas_intelligence import architecture
        links,ops=architecture({'main.py':'import parser','parser.py':'import store',
            'store.py':'# load_jsonl()\ntable = pd.read_parquet(path)\ntable.to_csv(dest)'})
        self.assertEqual(links,[['main.py',1,'parser.py'],['parser.py',1,'store.py']])
        self.assertEqual(ops,{'Read PARQUET':['store.py',2,'Implementation'],
                              'Write CSV':['store.py',3,'Implementation']})

    def test_io_checks_python_calls_and_method_plus_path_only(self):
        from atlas_contracts import matches
        docs=[
            dict(id='a',files={'app.py':"client.get('https://example.org/v1/books?limit=3')\ntable.to_json('items',lines=True)\n# to_csv()"}),
            dict(id='b',files={'api.py':"@router.get('/v1/books')\ndef books():\n    return pl.read_ndjson(path)"}),
            dict(id='c',files={'api.py':"@app.post('/v1/books')\ndef add(): pass\ntext='read_csv()'"}),
            dict(id='d',files={'examples/app.py':'read_jsonl(path)'})]
        pairs=matches(docs,{})
        self.assertEqual([row[:3] for row in pairs],[['a','b','Call GET'],['a','b','Write JSONL']])
        self.assertNotIn('example.org',str(pairs))
        self.assertNotIn('/v1/books',str(pairs))

    def test_family_by_headings_and_connected_imports(self):
        from atlas_discovery import semantic_groups
        docs=[dict(id=i,repo='studio/'+i,files={'README.md':'## Tide prediction'}) for i in 'abc']
        groups,concepts={},{}
        semantic_groups(docs,[['source']]*3,[[.9]*3]*3,concepts,groups,{},{},
                        [('a','b','uses'),('b','c','imports')])
        self.assertEqual(groups,{'Tide prediction network':list('abc')})
        other={}
        semantic_groups(docs,[['source']]*3,[[.9]*3]*3,{},other,{},{},[('a','b','ref'),('b','c','imports')])
        self.assertFalse(other)
