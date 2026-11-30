import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const SRC = path.resolve(__dirname, '../../../src')

export interface Violation {
  file: string
  detail: string
}

const isSourceFile = (rel: string): boolean =>
  /\.(ts|tsx)$/.test(rel) &&
  !rel.endsWith('.d.ts') &&
  !/\.test\.(ts|tsx)$/.test(rel) &&
  !rel.startsWith('test/') &&
  !rel.startsWith('enforcement/')

const walk = (dir: string, prefix = ''): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    return entry.isDirectory() ? walk(path.join(dir, entry.name), rel) : [rel]
  })

/** Production source files, relative to src/ with forward slashes (tests, src/test and src/enforcement excluded). */
export const listSourceFiles = (): string[] => walk(SRC).filter(isSourceFile).sort()

export const readSource = (rel: string): ts.SourceFile =>
  ts.createSourceFile(
    rel,
    fs.readFileSync(path.join(SRC, rel), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    rel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )

/** Every module specifier a file imports, re-exports from, or loads with import(). */
export const importSpecifiers = (source: ts.SourceFile): string[] => {
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      if (ts.isStringLiteral(node.moduleSpecifier)) found.push(node.moduleSpecifier.text)
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [arg] = node.arguments
      if (arg && ts.isStringLiteral(arg)) found.push(arg.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

/** The src-relative path an import points at (extension-less), or null for packages and non-source assets. */
export const resolveRelative = (fromRel: string, specifier: string): string | null => {
  if (!specifier.startsWith('.')) return null
  return path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), specifier))
}

/** String and template literals that are not import/export specifiers. */
export const stringLiterals = (source: ts.SourceFile): string[] => {
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    const isSpecifier =
      ts.isStringLiteral(node) &&
      (ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent) || ts.isImportTypeNode(node.parent))
    if (ts.isNoSubstitutionTemplateLiteral(node) || (ts.isStringLiteral(node) && !isSpecifier)) found.push(node.text)
    else if (ts.isTemplateExpression(node)) found.push(node.head.text)
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

const LISTENER_CALLS = new Set(['addEventListener', 'removeEventListener'])
const EVENT_CONSTRUCTORS = new Set(['Event', 'CustomEvent'])

/**
 * Event names given as a string literal to `addEventListener`, `removeEventListener`, `new Event(...)` or
 * `new CustomEvent(...)`. A dispatch is found through the constructor, so every name is reported once per call site.
 */
export const eventNames = (source: ts.SourceFile): string[] => {
  const found: string[] = []
  const literalOf = (node: ts.Expression | undefined): string | null =>
    node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) ? node.text : null
  const calleeName = (expr: ts.Expression): string | null =>
    ts.isPropertyAccessExpression(expr) ? expr.name.text : ts.isIdentifier(expr) ? expr.text : null
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const name = calleeName(node.expression)
      const literal = name && LISTENER_CALLS.has(name) ? literalOf(node.arguments[0]) : null
      if (literal) found.push(literal)
    } else if (ts.isNewExpression(node)) {
      const name = calleeName(node.expression)
      const literal = name && EVENT_CONSTRUCTORS.has(name) ? literalOf(node.arguments?.[0]) : null
      if (literal) found.push(literal)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}
