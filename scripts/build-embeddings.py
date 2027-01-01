"""Rebuild Loot's bundled Latin-script Model2Vec subset (Python 3 + NumPy)."""
from pathlib import Path
import hashlib
import json
import re
import struct
import sys

import numpy as np

# Source: https://huggingface.co/minishlab/potion-multilingual-128M/tree/73908c3438cf03b6a01bcb9611d62b23d0726f08
folder = Path(sys.argv[1])
source = folder / 'model.safetensors'
tokenizer = folder / 'tokenizer.json'
for file, expected in [
    (source, '14b5eb39cb4ce5666da8ad1f3dc6be4346e9b2d601c073302fa0a31bf7943397'),
    (tokenizer, '19f1909063da3cfe3bd83a782381f040dccea475f4816de11116444a73e1b6a1'),
]:
    with file.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != expected:
            raise ValueError(f'Unexpected model file: {file}')

with source.open('rb') as f:
    header_len = int.from_bytes(f.read(8), 'little')
    info = json.loads(f.read(header_len))['embeddings']
vocab = json.loads(tokenizer.read_bytes())['model']['vocab']
assert info['dtype'] == 'F32' and info['shape'] == [len(vocab), 256]
weights = np.memmap(source, '<f4', 'r', offset=8+header_len, shape=tuple(info['shape']))
# Use _ for SentencePiece's leading space. Loot lowercases and folds accents.
rows = [(i, w.replace('\u2581', '_'), score) for i, (w, score) in enumerate(vocab)
        if w == '\u2581' or re.fullmatch(r'\u2581?[a-z]+', w)]
ids, tokens, scores = zip(*rows)
target = Path(__file__).resolve().parents[1] / 'assets/potion.bin'
with target.open('wb') as out:
    out.write(struct.pack('<8sII', b'LOOTVEC1', len(rows), 256))
    out.write(np.asarray(scores, '<f4').tobytes())
    scales = np.max(np.abs(weights[list(ids)]), axis=1) / 7
    scales[scales == 0] = 1
    out.write(scales.astype('<f4').tobytes())
    # Two signed 4-bit values per byte, stored with a bias of 8.
    for start in range(0, len(rows), 4096):
        block = slice(start, start+4096)
        q = (np.rint(weights[list(ids[block])] / scales[block, None]) + 8).astype('u1')
        out.write((q[:, ::2] | (q[:, 1::2] << 4)).tobytes())
    out.write('\n'.join(tokens).encode('ascii'))
print(f'{len(rows)} tokens, {target.stat().st_size} bytes')
