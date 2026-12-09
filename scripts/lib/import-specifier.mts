import ts from 'typescript'

function specifier(node: ts.Node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier
  if (ts.isExternalModuleReference(node)) return node.expression
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return node.argument.literal
  if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      ts.isIdentifier(node.expression) && node.expression.text === 'require')) return node.arguments[0]
}

export function importSpecifier(node: ts.Node) {
  const spec = specifier(node)
  return spec && ts.isStringLiteralLike(spec) ? spec : undefined
}

export function forbiddenServerEdge(from: string | undefined, to: string | undefined) {
  return from === 'persistence' && to === 'runtime' ||
    (from === 'runtime' || from === 'transport') && to === 'persistence' ||
    from === 'providers' && to === 'runtime'
}
