'use strict'

// KBML LR(1) One-pass Decompressor
//
// Scans input left-to-right with 1-char lookahead, using a state stack
// to manage nested macro expansion. Every macro is expanded the moment
// its argument bracket pair closes — no backtracking, no multi-pass.

const TEXT = 0
const DOLLAR = 1
const NAME = 2

const RE_NAME = /[a-zA-Z0-9]/

function isNameChar(c) { return RE_NAME.test(c) }

function unescape(str) {
  let out = ''
  for (let i = 0; i < str.length; i++) {
    if (str[i] === '$' && i + 1 < str.length) {
      if (str[i + 1] === '$') { out += '$'; i++ }
      else if (str[i + 1] === '(') { out += '('; i++ }
      else if (str[i + 1] === ')') { out += ')'; i++ }
      else out += '$'
    } else {
      out += str[i]
    }
  }
  return out
}

function decompress(input) {
  const macros = new Map()
  const root = { type: 'root', buf: [] }
  const stack = [root]

  let state = TEXT
  let nameBuf = []
  let i = 0

  function cur() { return stack[stack.length - 1] }
  function emit(c) { cur().buf.push(c) }

  // Emit a raw char pair ($$, $(, $)) in def frames
  // Emit a single unescaped char in root/arg frames
  function emitEscape(secondChar) {
    if (cur().type === 'def') {
      emit('$')
      emit(secondChar)
    } else {
      emit(secondChar)
    }
  }

  function expand(name, argText) {
    const tmpl = macros.get(name)
    if (tmpl === undefined) throw new Error(`Undefined macro: $${name}`)
    return unescape(tmpl.replace(/\(\)/g, argText))
  }

  function emitResult(str) {
    const buf = cur().buf
    for (let j = 0; j < str.length; j++) buf.push(str[j])
  }

  while (i < input.length) {
    const ch = input[i]

    if (state === TEXT) {
      if (ch === '$') {
        state = DOLLAR
        i++
      } else if (ch === '(') {
        const frame = cur()
        if (frame.type === 'arg' || frame.type === 'def') {
          frame.depth++
          emit(ch)
        } else {
          emit(ch)
        }
        i++
      } else if (ch === ')') {
        const frame = cur()
        if (frame.type === 'arg') {
          if (frame.depth === 1) {
            stack.pop()
            emitResult(expand(frame.name, frame.buf.join('')))
          } else {
            frame.depth--
            emit(ch)
          }
        } else if (frame.type === 'def') {
          if (frame.depth === 1) {
            stack.pop()
            macros.set(frame.name, frame.buf.join(''))
          } else {
            frame.depth--
            emit(ch)
          }
        } else {
          emit(ch)
        }
        i++
      } else {
        emit(ch)
        i++
      }

    } else if (state === DOLLAR) {
      if (ch === '$') {
        emitEscape('$')
        state = TEXT
        i++
      } else if (ch === '(') {
        emitEscape('(')
        state = TEXT
        i++
      } else if (ch === ')') {
        emitEscape(')')
        state = TEXT
        i++
      } else if (isNameChar(ch)) {
        nameBuf = [ch]
        state = NAME
        i++
      } else {
        emit('$')
        emit(ch)
        state = TEXT
        i++
      }

    } else if (state === NAME) {
      if (isNameChar(ch)) {
        nameBuf.push(ch)
        i++
      } else {
        const fullName = nameBuf.join('')
        state = TEXT

        // Try longest registered prefix for the name (handles cases like
        // $aabc where 'a' is registered and 'abc' is literal text)
        let matched = false
        for (let len = nameBuf.length; len >= 1; len--) {
          const prefix = nameBuf.slice(0, len).join('')
          if (macros.has(prefix)) {
            if (ch === '(' && len === nameBuf.length) {
              // '(' right after the macro name → call
              stack.push({ type: 'arg', name: prefix, depth: 1, buf: [] })
              i++
            } else {
              emitResult(expand(prefix, ''))
              if (len < nameBuf.length) {
                // Put back remaining name chars for raw processing
                i -= (nameBuf.length - len)
              }
            }
            matched = true
            break
          }
        }

        if (!matched) {
          if (ch === '(') {
            // First occurrence → definition
            stack.push({ type: 'def', name: fullName, depth: 1, buf: [] })
            i++
          } else {
            // Not a macro → literal $ + name
            emit('$')
            for (const c of nameBuf) emit(c)
          }
        }
      }
    }
  }

  // Flush trailing states
  if (state === DOLLAR) emit('$')
  if (state === NAME) {
    const fullName = nameBuf.join('')
    // Try longest registered prefix (same logic as NAME state)
    let matched = false
    for (let len = nameBuf.length; len >= 1; len--) {
      const prefix = nameBuf.slice(0, len).join('')
      if (macros.has(prefix)) {
        emitResult(expand(prefix, ''))
        if (len < nameBuf.length) {
          // Emit remaining chars as raw
          for (let j = len; j < nameBuf.length; j++) emit(nameBuf[j])
        }
        matched = true
        break
      }
    }
    if (!matched) {
      emit('$')
      for (const c of nameBuf) emit(c)
    }
  }

  if (stack.length > 1) {
    const f = stack[stack.length - 1]
    throw new Error(`Unclosed ${f.type} frame${f.name ? ' $' + f.name : ''}`)
  }

  return root.buf.join('')
}

module.exports = { decompress }
