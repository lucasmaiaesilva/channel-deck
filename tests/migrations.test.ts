import { readdir, readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'

function skipBlockComment(sql: string, start: number) {
  const delimiters = /\/\*|\*\//g
  delimiters.lastIndex = start
  let depth = 1
  for (let match = delimiters.exec(sql); match; match = delimiters.exec(sql)) {
    depth += match[0] === '/*' ? 1 : -1
    if (depth === 0) return delimiters.lastIndex
  }
  throw new Error('Unterminated SQL block comment')
}

function transactionStatements(sql: string) {
  // Each quoted body and literal is a single token, even if it contains semicolons.
  const tokens = /--[^\r\n]*|\/\*|(\$(?:[\p{L}_][\p{L}\p{N}_]*)?\$)[\s\S]*?\1|[eE]'(?:\\[\s\S]|''|[^'\\])*'|'(?:''|[^'])*'|"(?:""|[^"])*"|[\p{L}_][\p{L}\p{N}_$]*|[^\s]/gu
  const statements: string[] = []
  let atStatementStart = true
  for (let match = tokens.exec(sql); match; match = tokens.exec(sql)) {
    const token = match[0]
    if (token === '/*') {
      tokens.lastIndex = skipBlockComment(sql, tokens.lastIndex)
      continue
    }
    if (token.startsWith('--')) continue
    if (atStatementStart && /^(BEGIN|COMMIT)$/i.test(token)) statements.push(token.toUpperCase())
    atStatementStart = token === ';'
  }
  return statements
}

const directory = new URL('../db/migrations/', import.meta.url)
const files = (await readdir(directory)).filter((file) => file.endsWith('.sql')).sort()

it.each(files)('%s leaves transaction control to the migration caller', async (file) => {
  const sql = await readFile(new URL(file, directory), 'utf8')
  expect(transactionStatements(sql)).toEqual([])
})

it('detects transaction statements outside comments, literals and PL/pgSQL blocks', () => {
  const sql = [
    '-- BEGIN;',
    '/* outer /* inner */ COMMIT; */ begin work;',
    "SELECT 'text; COMMIT;';",
    'DO $roles$ BEGIN NULL; END; $roles$; commit;',
  ].join('\n')
  expect(transactionStatements(sql)).toEqual(['BEGIN', 'COMMIT'])
})
