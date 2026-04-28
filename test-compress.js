'use strict'

const { compress } = require('./compress')
const { decompress } = require('./decompress')

function test(label, fn) {
  try {
    fn()
    console.log(`  ✓ ${label}`)
  } catch (e) {
    console.log(`  ✗ ${label}: ${e.message}`)
    process.exitCode = 1
  }
}

function roundtrip(input) {
  const c = compress(input)
  const d = decompress(c)
  if (d !== input) {
    throw new Error(
      `Roundtrip fail\n  input:    ${JSON.stringify(input)}\n  encoded:  ${JSON.stringify(c)}\n  decoded:  ${JSON.stringify(d)}`
    )
  }
  // 压缩率检查
  const pct = c.length > 0 ? ((1 - c.length / input.length) * 100).toFixed(1) : 'N/A'
  if (c.length < input.length) {
    console.log(`         compressed: ${input.length}→${c.length} (${pct}%)`)
  } else if (c.length > input.length) {
    console.log(`         expanded: ${input.length}→${c.length} (no savings)`)
  }
}

console.log('=== Roundtrip ===')

// Short strings — no compression expected
roundtrip('a')
roundtrip('ab')
roundtrip('abc')

// Simple repeated pattern
test('basic', () => roundtrip('abcabcabc'))

test('repeated single', () => roundtrip('aaaaaa'))

test('repeated pairs', () => roundtrip('abababab'))

test('longer repeat', () => roundtrip('hellohellohello'))

test('with spaces', () => roundtrip('foo foo foo foo'))

test('dollar', () => roundtrip('$$$'))

test('parens in source', () => roundtrip('(a)(a)(a)'))

test('mixed', () => roundtrip('abacabacabac'))

test('overlap pattern', () => roundtrip('aaaa'))

test('two repeats', () => roundtrip('abcabcxyzxyz'))

test('no pattern', () => roundtrip('Hello World!'))

test('real text', () => roundtrip('The quick brown fox jumps over the lazy dog'))

test('repeating suffix', () => roundtrip('appleapplebananaappleapple'))

test('longer string', () => roundtrip(
  'aaabbbcccaaabbbcccaaabbbccc'
))

test('emoji', () => roundtrip('🌊🌊🌊🌊🌊'))

test('mixed ascii', () => roundtrip(
  'ab cd ab cd ab cd'
))

test('html-like', () => roundtrip(
  '<div><div><div></div></div></div>'
))

test('url-like', () => roundtrip(
  '/api/user/123/api/user/123/api/user/123'
))

console.log('\nDone.')
