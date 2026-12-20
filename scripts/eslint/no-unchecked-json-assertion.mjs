const maxNodes = 64
const globalObjects = new Set(["global", "globalThis", "self", "window"])
const bodyTypes = new Set(["Request", "Response", "NextRequest", "NextResponse"])
const directWrites = new Set(["VariableDeclarator", "AssignmentExpression", "AssignmentPattern"])
const wrappers = new Set(["ChainExpression", "TSNonNullExpression", "TSSatisfiesExpression"])

function returnValue(fn) {
  if (!fn?.body || fn.generator) return
  if (fn.expression) return fn.body
  const last = fn.body.body?.at(-1)
  if (last?.type === "ReturnStatement") return last.argument
}

const noUncheckedJsonAssertion = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      unchecked:
        "Receive JSON as unknown. Validate it with a feature schema or runtime guard and handle invalid data. Do not cast it or suppress this rule.",
    },
  },
  create(context) {
    function binding(node) {
      for (let scope = context.sourceCode.getScope(node); scope; scope = scope.upper) {
        const variable = scope.set.get(node.name)
        if (variable) return variable
      }
    }

    function memberName(node) {
      if (node.type !== "MemberExpression") return
      let { property } = node
      if (!node.computed) return property.name
      if (property.type === "Identifier") {
        const def = binding(property)?.defs[0]
        if (def?.parent?.kind !== "const" || def.node.id.type !== "Identifier") return
        property = def.node.init
      }
      if (property?.type === "Literal") return property.value
      if (property?.type === "TemplateLiteral" && !property.expressions.length)
        return property.quasis[0].value.cooked
    }

    function webName(node) {
      if (node.type === "MemberExpression") {
        const { object } = node
        if (globalObjects.has(object.name) && !binding(object)?.defs.length) return memberName(node)
        return
      }
      if (node.type !== "Identifier") return
      const def = binding(node)?.defs[0]
      if (!def) return node.name
      if (def.type === "ImportBinding" && def.parent?.source?.value === "next/server") {
        return def.node.imported?.name
      }
    }

    function isBodyType(type, seen) {
      if (!type || seen.has(type) || seen.size >= maxNodes) return false
      seen.add(type)
      if (type.type === "TSUnionType" || type.type === "TSIntersectionType") {
        return type.types.some((member) => isBodyType(member, seen))
      }
      if (type.type !== "TSTypeReference") return false
      if (bodyTypes.has(webName(type.typeName))) return true
      const alias = binding(type.typeName)?.defs[0]?.node
      return alias?.type === "TSTypeAliasDeclaration" && isBodyType(alias.typeAnnotation, seen)
    }

    function localOrigin(node, seen) {
      const variable = binding(node)
      const def = variable?.defs[0]
      if (!def) return node.name === "fetch" ? "fetch" : undefined
      const type = def.name.typeAnnotation?.typeAnnotation
      if (isBodyType(type, seen)) return "body"
      if (type?.type === "TSTypeQuery" && webName(type.exprName) === "fetch") return "fetch"
      for (let index = variable.references.length - 1; index >= 0; index--) {
        const { identifier, writeExpr } = variable.references[index]
        if (!writeExpr || writeExpr.range[1] > node.range[0]) continue
        if (!directWrites.has(identifier.parent.type)) continue
        const source = origin(writeExpr, seen)
        if (source) return source
        const statement = identifier.parent.parent
        if (
          statement.type === "ExpressionStatement" &&
          ["BlockStatement", "Program"].includes(statement.parent.type) &&
          statement.parent.range[1] >= node.range[1]
        )
          return
      }
      if (def.type === "Parameter" && def.node.params[0] === def.name) {
        const call = def.node.parent
        if (
          call.type === "CallExpression" &&
          call.arguments[0] === def.node &&
          memberName(call.callee) === "then"
        ) {
          return origin(call.callee.object, seen)
        }
      }
    }

    function origin(node, seen = new Set()) {
      if (!node || seen.has(node) || seen.size >= maxNodes) return
      seen.add(node)
      if (node.type === "AwaitExpression") return origin(node.argument, seen)
      if (wrappers.has(node.type)) return origin(node.expression, seen)
      if (node.type === "TSAsExpression" || node.type === "TSTypeAssertion") {
        if (node.typeAnnotation.type === "TSUnknownKeyword") return origin(node.expression, seen)
        if (isBodyType(node.typeAnnotation, seen)) return "body"
        return
      }
      if (node.type === "ConditionalExpression")
        return origin(node.consequent, seen) ?? origin(node.alternate, seen)
      if (node.type === "LogicalExpression") {
        if (node.operator === "&&") return origin(node.right, seen)
        return origin(node.left, seen) ?? origin(node.right, seen)
      }
      if (node.type === "Identifier") return localOrigin(node, seen)
      if (node.type === "MemberExpression" && webName(node) === "fetch") return "fetch"
      if (node.type === "NewExpression" && bodyTypes.has(webName(node.callee))) return "body"
      if (node.type !== "CallExpression") return
      const { callee } = node
      if (origin(callee, seen) === "fetch") return "body"
      if (callee.type === "Identifier" && !node.arguments.length) {
        const def = binding(callee)?.defs[0]
        const fn = def?.parent?.kind === "const" ? def.node.init : def?.node
        if (fn?.params?.length === 0) return origin(returnValue(fn), seen)
      }
      const method = memberName(callee)
      if (method === "then") return origin(returnValue(node.arguments[0]), seen)
      if (method === "catch" || method === "finally") return origin(callee.object, seen)
      if (method === "json" && ["Response", "NextResponse"].includes(webName(callee.object))) return "body"
      if (
        (method === "json" || method === "clone") &&
        !node.arguments.length &&
        origin(callee.object, seen) === "body"
      ) {
        return method === "clone" ? "body" : "json"
      }
    }

    function check(node) {
      if (node.typeAnnotation.type !== "TSUnknownKeyword" && origin(node.expression) === "json") {
        context.report({ node, messageId: "unchecked" })
      }
    }

    return { TSAsExpression: check, TSTypeAssertion: check }
  },
}

export default noUncheckedJsonAssertion
