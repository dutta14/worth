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

const BASELINE = path.resolve(SRC, 'enforcement/baseline.json')

export interface Baseline {
  dependencyViolations: number
  pathLiterals: number
}

export const readBaseline = (): Baseline => JSON.parse(fs.readFileSync(BASELINE, 'utf8')) as Baseline

export const writeBaselineKey = (key: keyof Baseline, count: number): void => {
  const current = fs.existsSync(BASELINE) ? readBaseline() : { dependencyViolations: 0, pathLiterals: 0 }
  fs.writeFileSync(BASELINE, `${JSON.stringify({ ...current, [key]: count }, null, 2)}\n`)
}

/** Prints the current violations (report mode) and fails only when there are more than the checked-in baseline. */
export const reportAgainstBaseline = (
  title: string,
  key: keyof Baseline,
  violations: Violation[],
): { count: number; baseline: number; shouldUpdate: boolean } => {
  const shouldUpdate = process.env.UPDATE_ENFORCEMENT_BASELINE === '1'
  if (shouldUpdate) writeBaselineKey(key, violations.length)
  const baseline = shouldUpdate ? violations.length : readBaseline()[key]
  const lines = violations.map(v => `  ${v.file}: ${v.detail}`)
  console.warn(
    `[enforcement] ${title}: ${violations.length} (baseline ${baseline})${lines.length ? `\n${lines.join('\n')}` : ''}`,
  )
  return { count: violations.length, baseline, shouldUpdate }
}
