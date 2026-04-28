# KBML — Knowledge-Based Macro Language

A lossless text compressor that uses **SAM (Suffix Automaton)** to find repeated patterns and replaces them with short macro references.

## How it works

1. **SAM construction** — builds a suffix automaton over the input text
2. **Candidate mining** — extracts all substrings with net compression gain
3. **Greedy selection** — picks the best non-overlapping macro set
4. **Iterative pruning** — re-evaluates gains and drops unprofitable macros

## Usage

```js
const { compress, decompress } = require('kbml')

const original = 'hellohellohello'
const compressed = compress(original)
const restored = decompress(compressed)

console.log(compressed.length < original.length ? '✓ compressed' : 'no savings')
```

## API

- `compress(text)` — returns KBML-encoded string
- `decompress(kbml)` — returns original string

## License

MIT
