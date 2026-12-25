// Оборачивает русские строки интерфейса в tx(): 'Текст' → tx('Текст'), `${a} текст` → tx('{0} текст', a),
// JSX-текст → {tx('…')}. Повторный запуск безопасен: уже обёрнутое не трогает. Пропускает /* i18n:skip-start */…/* i18n:skip-end */.
const ts = require(process.env.TS_PATH || 'typescript'), fs = require('fs'), path = require('path')
const CY = /[А-Яа-яЁё]/
const files = process.argv.slice(2)
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8')
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const skips = []; const re = /\/\* i18n:skip-start[\s\S]*?\/\* i18n:skip-end \*\//g; let m
  while ((m = re.exec(src))) skips.push([m.index, m.index + m[0].length])
  const skipped = (n) => skips.some(([a, b]) => n.pos >= a && n.end <= b)
  const start = (n) => (ts.isJsxText(n) ? n.pos : n.getStart(sf))
  const isTxCall = (n) => n && ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'tx'
  function isTarget(n) {
    if (skipped(n)) return false
    const p = n.parent
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      if (!CY.test(n.text)) return false
      if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isExternalModuleReference(p)) return false
      if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isMethodDeclaration(p)) && p.name === n) return false
      if (isTxCall(p)) return false
      if (ts.isElementAccessExpression(p) && p.argumentExpression === n) return false
      return true
    }
    if (ts.isTemplateExpression(n)) { if (isTxCall(p)) return false; return CY.test(n.head.text + n.templateSpans.map((s) => s.literal.text).join('')) }
    if (ts.isJsxText(n)) return CY.test(n.text)
    return false
  }
  let count = 0
  function rewrite(node, from, to) {
    const targets = []
    const walk = (n) => { if (n !== node && isTarget(n)) { targets.push(n); return } ts.forEachChild(n, walk) }
    if (node.kind === ts.SyntaxKind.SourceFile) ts.forEachChild(node, walk); else ts.forEachChild(node, walk)
    let out = '', pos = from
    for (const t of targets.sort((a, b) => start(a) - start(b))) { out += src.slice(pos, start(t)) + render(t); pos = t.end }
    return out + src.slice(pos, to)
  }
  const exprText = (e) => rewriteNode(e)
  function rewriteNode(n) { if (isTarget(n)) return render(n); return rewrite(n, start(n), n.end) }
  function render(n) {
    count++
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      const call = `tx(${JSON.stringify(n.text)})`
      return ts.isJsxAttribute(n.parent) ? `{${call}}` : call
    }
    if (ts.isTemplateExpression(n)) {
      let key = n.head.text; const args = []
      n.templateSpans.forEach((s, i) => { key += `{${i}}` + s.literal.text; args.push(exprText(s.expression)) })
      return `tx(${JSON.stringify(key)}, ${args.join(', ')})`
    }
    if (ts.isJsxText(n)) {
      const mm = n.text.match(/^(\s*)([\s\S]*?)(\s*)$/)
      return `${mm[1]}{tx(${JSON.stringify(mm[2].replace(/\s+/g, ' '))})}${mm[3]}`
    }
  }
  let out = rewrite(sf, 0, src.length)
  if (count) {
    if (!/import \{ tx \} from/.test(out)) {
      const rel = path.relative(path.dirname(file), path.join(__dirname, '../src/renderer/i18n')).replace(/\\/g, '/')
      const imp = `import { tx } from '${rel.startsWith('.') ? rel : './' + rel}'\n`
      const firstImport = out.search(/^import /m)
      out = firstImport >= 0 ? out.slice(0, firstImport) + imp + out.slice(firstImport) : imp + out
    }
    fs.writeFileSync(file, out)
  }
  console.log(count, file)
}
