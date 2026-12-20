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
        self.assertEqual(result['edges'],[['b','a','uses',100]])
        self.assertNotIn('raw text',json.dumps(result))
        self.assertEqual(packages({'package.json':'{'}),{})
        self.assertEqual(packages({'Cargo.toml':'[dependencies]\nx={package="fast"}'})['cargo'][1],{'cargo:fast'})

    def test_reference_direction_and_exact_match(self):
        a,b,c=doc('a'),doc('b',repo='x/project'),doc('c',repo='x/project-v2')
        a['files']['README.md']='[v2](https://github.com/x/project-v2/)'
        self.assertEqual(build([a,b,c],matrix)['edges'],[['a','c','ref',96]])

    def test_weak_evidence_does_not_form_edges(self):
        docs=[doc('a'),doc('b')]
        self.assertFalse(build(docs,matrix)['edges'])
        self.assertFalse(build(docs,lambda t:[[.98]*len(t)]*len(t))['edges'])

    def test_semantic_neighbors_are_bounded(self):
        docs=[doc(str(i),description='Instruments and classical compositions for an orchestra.') for i in range(9)]
        result=build(docs,lambda t:[[.75]*len(t)]*len(t))
        self.assertTrue(result['edges'])
        for d in docs:
            self.assertLessEqual(sum(d['id'] in edge[:2] for edge in result['edges']),3)
