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

export { ts }
const parsed = new Map<string, ts.SourceFile>()
export function sourceFile(path:string, text:string) {
  const existing = parsed.get(path)
  if (existing?.text === text) return existing
  const tree = ts.createSourceFile(path,text,ts.ScriptTarget.Latest,true)
  parsed.set(path,tree)
  return tree
}
const checkers = new WeakMap<ts.SourceFile,ts.TypeChecker>()
export function checkerFor(tree: ts.SourceFile) {
  let checker = checkers.get(tree)
  if (!checker) {
    const options = {noLib:true, noResolve:true, types:[], allowJs:true, jsx:ts.JsxEmit.Preserve}
    checker = ts.createProgram([tree.fileName],options,{
      ...ts.createCompilerHost(options), getSourceFile: path => path === tree.fileName ? tree : undefined,
    }).getTypeChecker()
    checkers.set(tree,checker)
  }
  return checker
}

export function desktopChecker(files:string[], read:(path:string)=>string) {
  let program: ts.Program | undefined
  return () => {
    const options = {noLib:true, noResolve:true, types:[], jsx:ts.JsxEmit.Preserve}
    program ??= ts.createProgram(files,options,{ ...ts.createCompilerHost(options),
      getSourceFile: path => files.includes(path) ? sourceFile(path, read(path)) : undefined })
    return program.getTypeChecker()
  }
}

type SyntaxIndex = {nodes:ts.Node[]; references:{node:ts.Node; spec:ts.StringLiteralLike}[]}
const indexed = new WeakMap<ts.SourceFile,SyntaxIndex>()
export function syntax(tree:ts.SourceFile) {
  let result = indexed.get(tree)
  if (!result) {
    result = {nodes:[],references:[]}
    function visit(node:ts.Node) {
      result!.nodes.push(node)
      ts.forEachChild(node,visit)
      const spec = importSpecifier(node)
      if (spec) result!.references.push({node,spec})
    }
    visit(tree)
    indexed.set(tree,result)
  }
  return result
}
