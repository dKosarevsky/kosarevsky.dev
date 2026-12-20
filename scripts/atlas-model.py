"""Build-time CPU embeddings. No remote inference, model code or project code."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

REV = '751bff37182d3f1213fa05d7196b954e230abad9'
FILES = {
    'tokenizer.json': 'da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0',
    'onnx/model_quantized.onnx': 'afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1',
}
CACHE = Path(os.environ.get('ATLAS_MODEL', 'qa/semantic/model'))


def verify(download=False):
    CACHE.mkdir(parents=True, exist_ok=True)
    for name, digest in FILES.items():
        file = CACHE / Path(name).name
        if download and not file.exists():
            url = f'https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/{REV}/{name}'
            subprocess.run(['curl', '-fsSL', '--retry', '3', '--max-time', '180',
                            '--proto', '=https', '-o', str(file), url], check=True)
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
        ids = np.asarray([tokenizer.encode(text).ids], dtype=np.int64)
        features = dict(input_ids=ids, attention_mask=np.ones_like(ids), token_type_ids=np.zeros_like(ids))
        hidden = session.run(None, {x.name: features[x.name] for x in session.get_inputs()})[0]
        vector = hidden[0].mean(axis=0)
        vectors.append(vector / np.linalg.norm(vector))
    matrix = np.stack(vectors)
    return matrix @ matrix.T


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
                dict(id='orbit', name='Orbita', description='Explore the solar system and planetary positions.', files={}),
            ]
            result = build(samples, similarity)
            if list(result['topics'].values()) != [1, 1, 3, 4, 2] or result['edges']:
                raise ValueError('Unexpected MiniLM classifications or spurious connections')
        else:
            json.dump(build(json.load(sys.stdin), similarity), sys.stdout, allow_nan=False)
