"""Build-time CPU embeddings. No remote inference, model code or project code."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

REV = '761b726dd34fb83930e26aab4e9ac3899aa1fa78'
FILES = {
    'tokenizer.json': '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39',
    'onnx/model_quantized.onnx': 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193',
}
CACHE = Path(os.environ.get('ATLAS_MODEL', 'qa/semantic/e5'))


def verify(download=False):
    CACHE.mkdir(parents=True, exist_ok=True)
    for name, digest in FILES.items():
        file = CACHE / Path(name).name
        if download and not file.exists():
            url = f'https://huggingface.co/Xenova/multilingual-e5-small/resolve/{REV}/{name}'
            partial = file.with_suffix('.part')
            subprocess.run(['curl', '-fsSL', '--retry', '3', '--max-time', '300' if os.environ.get('CI') else '1200',
                            '--proto', '=https', '-o', str(partial), url], check=True)
            if hashlib.sha256(partial.read_bytes()).hexdigest() != digest:
                raise ValueError(f'Invalid download for {name}')
            partial.replace(file)
        if hashlib.sha256(file.read_bytes()).hexdigest() != digest:
            raise ValueError(f'Invalid checksum for {name}')


def similarity(texts):
    import numpy as np
    import onnxruntime as ort
    from tokenizers import Tokenizer
    verify()
    tokenizer = Tokenizer.from_file(str(CACHE / 'tokenizer.json'))
    tokenizer.no_padding()
    tokenizer.enable_truncation(max_length=220)
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    session = ort.InferenceSession(str(CACHE / 'model_quantized.onnx'), opts,
                                   providers=['CPUExecutionProvider'])
    vectors = []
    # Independent encodings keep quantization and scores stable as projects are added.
    for text in texts:
        ids = np.asarray([tokenizer.encode("query: " + text).ids], dtype=np.int64)
        features = dict(input_ids=ids, attention_mask=np.ones_like(ids), token_type_ids=np.zeros_like(ids))
        hidden = session.run(None, {x.name: features[x.name] for x in session.get_inputs()})[0]
        vector = hidden[0].mean(axis=0)
        vectors.append(vector / np.linalg.norm(vector))
    matrix = np.stack(vectors)
    # E5 cosine scores cluster at the high end. Rescale for ranking, never as probabilities.
    return np.clip((matrix @ matrix.T - .70) / .30, 0, 1)


if __name__ == '__main__':
    if '--prepare' in sys.argv:
        verify(download=True)
    else:
        from atlas_knowledge import build
        if '--check' in sys.argv:
            samples = [
                dict(id='game', name='agent-chess', topics=['game'], files={}),
                dict(id='horror', name='Dusk', topics=['horror'], files={}),
                dict(id='book', name='Agent Architecture', description='A book about AI agents.', files={}),
                dict(id='music', name='Pulse', html='<title>Music for coding</title>', files={}),
                dict(id='ru', name='Пульс', description='Музыка для работы и отдыха.', files={}),
                dict(id='orbit', name='Orbita', description='Explore the solar system and planetary positions.', files={}),
            ]
            pairs = similarity(['Игра в шахматы', 'A game of chess', 'A music studio', '国际象棋游戏'])
            if any(pairs[i,1] <= pairs[i,2] for i in (0,3)):
                raise ValueError('Multilingual similarity check failed')
            result = build(samples, similarity)
            if list(result['topics'].values()) != [1, 1, 3, 4, 4, 2] or result['edges']:
                raise ValueError('Unexpected E5 classifications or spurious connections')
        else:
            docs=json.load(sys.stdin)
            # Hold out the public repository's editorial description, site and name.
            # Report predictions now, before a future edit can influence the baseline.
            raw=[{**d,'copy':'','html':'','name':d['repo'].split('/')[-1]} if d.get('repo') else d for d in docs]
            from atlas_knowledge import evidence, ANCHORS, infer, classify
            inputs=[d for d in raw if d.get('repo') and not d.get('stub')]
            guesses={}
            if inputs:
                fields=[evidence(d) for d in inputs]
                mat=similarity(['. '.join(f) for f in fields]+ANCHORS)
                checks=[]
                for i,d in enumerate(inputs):
                    guess=infer(d,fields[i],mat[i][len(inputs):],classify)
                    if 'label' in d:
                        checks.append(guess==d['label'])
                    else:
                        guesses[d['repo']]=guess
                        print('Unreviewed repository',d['id'],'raw prediction',guess,file=sys.stderr)
                print(f'Repository-only agreement {sum(checks)}/{len(checks)}',file=sys.stderr)
            result=build(docs, similarity, json.loads(sys.argv[1]) if len(sys.argv)>1 else [])
            result['raw']=guesses
            correct,total,supported,count=result['audit']
            print(f'Leave-one-out agreement {correct}/{total}, independent concept support {supported}/{count}',file=sys.stderr)
            if total>=50 and (correct<total*.75 or supported<count*.65):
                print('::warning::Review atlas classification quality',file=sys.stderr)
            json.dump(result, sys.stdout, allow_nan=False)
