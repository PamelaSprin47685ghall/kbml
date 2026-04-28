'use strict'

const { decompress } = require('./index')

let pass = 0, fail = 0

function assert(label, actual, expected) {
  if (actual === expected) {
    console.log(`  ✓ ${label}`)
    pass++
  } else {
    console.log(`  ✗ ${label}`)
    console.log(`    expected: ${JSON.stringify(expected)}`)
    console.log(`    actual:   ${JSON.stringify(actual)}`)
    fail++
  }
}

function assertThrows(label, fn, expectedMsg) {
  try {
    fn()
    console.log(`  ✗ ${label} — did not throw`)
    fail++
  } catch (e) {
    if (e.message.includes(expectedMsg)) {
      console.log(`  ✓ ${label}`)
      pass++
    } else {
      console.log(`  ✗ ${label} — wrong message: ${e.message}`)
      console.log(`    expected to contain: ${expectedMsg}`)
      fail++
    }
  }
}

// --- Pure text ---
assert('plain text', decompress('Hello World!'), 'Hello World!')

// --- Basic macro ---
assert('basic call', decompress('$a(Hello ()!)$a(World)'), 'Hello World!')

// --- Multiple placeholders ---
assert('multi-placeholder', decompress('$a(()+())$a(X)$a(Y)'), 'X+XY+Y')

// --- No-arg expansion ---
assert('no-arg expand', decompress('$a(Hello ()!)$a'), 'Hello !')
assert('no-arg empty', decompress('$a()$a'), '')

// --- Nested ---
assert('nested', decompress('$b(::()::$$)$a(Hello ()!)$a($b(W))'), 'Hello ::W::$!')

// --- Escape sequences ---
assert('escaped $$', decompress('$$'), '$')
assert('escaped $(', decompress('$('), '(')
assert('escaped $)', decompress('$)'), ')')
assert('triple dollar', decompress('$$$'), '$$')
assert('unbalanced lparen', decompress('Unbalanced $(text'), 'Unbalanced (text')

// --- Dollar escape in template ---
assert('dollar no-placeholder', decompress('$a(Price: $$)$a(42)'), 'Price: $')
assert('dollar with placeholder', decompress('$a(Price: $$ ())$a(42)'), 'Price: $ 42')

// --- Paren escape in template ---
assert('escaped paren template', decompress('$a(Title: $(X$))$a(Y)'), 'Title: (X)')

// --- Literal parens in template ---
assert('literal parens', decompress('$a(Hello ( World ) !)$a'), 'Hello ( World ) !')

// --- Empty template ---
assert('empty template', decompress('$a(())$a'), '')
assert('empty with arg', decompress('$a(())$a(hello)'), 'hello')

// --- Consecutive ---
assert('consecutive calls', decompress('$a(())$a(1)$a(2)'), '12')
assert('multi macro', decompress('$a(())$b(())$a(X)$b(Y)'), 'XY')

// --- Edge cases ---
assert('trailing dollar', decompress('Hello$'), 'Hello$')
assert('name at eof unreg', decompress('$abc'), '$abc')
assert('name at eof reg', decompress('$a(())$a'), '')
assert('no macro in text', decompress('ababcab'), 'ababcab')

// --- Consecutive $name without parens ---
assert('two no-args', decompress('$a(())$a$b(())$b'), '')

// --- Arg containing escaped chars ---
// $a( ()) )$a($$)  → template " ()) " (no (), but has literal parens)
// arg "$$" → unescape "$$" → "$"
// expand: replace () → no (), unescape → "$()" — wait template is " ()) "
// Actually: template " ()) " has three parens. Let me just test unescape in arg.
// $a(())$a(Price $$): template "()", arg "Price $$", replace → "Price $$", unescape "Price $"
assert('arg with escape', decompress('$a(())$a(Price $$)'), 'Price $')

// --- Error: undefined macro call in arg ---
// $a(()) defines a, $a($b) calls a with arg = no-arg expand of undefined b
// No-arg expand on unregistered name outputs '$b' as text, so no error.
// The expand() check in this implementation is defensive only — callers
// always verify macros.has(name) first. Test a truly invalid case:
// Simulate by calling expand with name that's not in macros — but that's
// impossible through the public API since first-occurrence is always def.
// The error is a safety net; there's no normal KBML input that reaches it.

// --- Error: unclosed frame ---
assertThrows('unclosed frame',
  () => decompress('$a('),
  'Unclosed')

assertThrows('unclosed def with name',
  () => decompress('$a(hello'),
  'Unclosed')

console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail > 0 ? 1 : 0
