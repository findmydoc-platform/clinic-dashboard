import { findVariable, getStaticValue } from "@eslint-community/eslint-utils"

const globalReceivers = new Set(["global", "globalThis", "self", "window"])
const wrappers = new Set([
  "ChainExpression",
  "TSAsExpression",
  "TSNonNullExpression",
  "TSSatisfiesExpression",
  "TSTypeAssertion",
])

function unwrap(node) {
  while (node && wrappers.has(node.type)) node = node.expression
  return node
}

function memberSource(receiver, name) {
  if (receiver !== "global") return undefined
  if (name === "fetch") return "fetch"
  if (globalReceivers.has(name)) return "global"
}

const noUiFetch = {
  meta: {
    type: "problem",
    schema: [
      {
        type: "object",
        properties: { requireClientDirective: { type: "boolean" } },
        additionalProperties: false,
      },
    ],
    messages: { fetch: "Use a named browser operation for HTTP requests in UI code." },
  },
  create(context) {
    const { sourceCode } = context
    if (
      context.options[0]?.requireClientDirective &&
      !sourceCode.ast.body.some((node) => node.directive === "use client")
    ) {
      return {}
    }

    function propertyName(node) {
      const key = node.type === "Property" ? node.key : node.property
      if (!node.computed && key.type === "Identifier") return key.name
      return getStaticValue(key, sourceCode.getScope(key))?.value
    }

    function writtenSource(target, value, seen) {
      const { parent } = target
      if (parent.type === "VariableDeclarator" && parent.id === target && parent.init === value) {
        return sourceOf(value, seen)
      }
      if (parent.type === "AssignmentExpression" && parent.operator === "=" && parent.left === target) {
        return sourceOf(value, seen)
      }
      if (parent.type === "Property" && parent.value === target && parent.parent.type === "ObjectPattern") {
        return memberSource(writtenSource(parent.parent, value, seen), propertyName(parent))
      }
    }

    function bindingSource(node, seen) {
      const variable = findVariable(sourceCode.getScope(node), node)
      if (!variable?.defs.some((definition) => definition.type !== "Type")) {
        if (node.name === "fetch") return "fetch"
        if (globalReceivers.has(node.name)) return "global"
        return undefined
      }

      if (seen.has(variable) || variable.defs.length !== 1 || variable.defs[0].type !== "Variable") {
        return undefined
      }

      const writes = variable.references.filter((reference) => reference.isWrite())
      if (writes.length !== 1 || !writes[0].writeExpr) return undefined

      const [{ identifier, writeExpr }] = writes
      return writtenSource(identifier, writeExpr, new Set(seen).add(variable))
    }

    function sourceOf(value, seen = new Set()) {
      const node = unwrap(value)
      if (node.type === "Identifier") return bindingSource(node, seen)

      if (node.type === "MemberExpression") {
        return memberSource(sourceOf(node.object, seen), propertyName(node))
      }

      if (node.type === "CallExpression") {
        const callee = unwrap(node.callee)
        if (
          callee.type === "MemberExpression" &&
          propertyName(callee) === "bind" &&
          sourceOf(callee.object, seen) === "fetch"
        ) {
          return "fetch"
        }
      }
    }

    return {
      CallExpression(node) {
        const callee = unwrap(node.callee)
        const method = callee.type === "MemberExpression" ? propertyName(callee) : undefined
        if (
          sourceOf(callee) === "fetch" ||
          ((method === "call" || method === "apply") && sourceOf(callee.object) === "fetch")
        ) {
          context.report({ node, messageId: "fetch" })
        }
      },
    }
  },
}

export default noUiFetch
