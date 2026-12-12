// Why: turns a parsed JSON body into a plain node list for the collapsible tree. Bodies can be up to
// 1MB and arbitrarily nested, so depth and node count are capped; past a cap the node says how much
// was left out instead of rendering it. Only own enumerable keys are read (Object.keys), so a key
// named "__proto__" from JSON.parse is just a label, never a prototype lookup.

export const MAX_DEPTH = 32;
export const MAX_NODES = 2000;

const kindOf = (v) => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v === 'object' ? 'object' : typeof v; // string | number | boolean
};

const childPath = (parent, key, isIndex) => {
  if (isIndex) return `${parent}[${key}]`;
  const safe = /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key);
  if (!parent) return safe === key ? key : `[${safe}]`;
  return safe === key ? `${parent}.${key}` : `${parent}[${safe}]`;
};

/**
 * @returns {{ root: Node, count: number, truncated: boolean }}
 * Node: { key, path, kind, value?, children?, size?, omitted?, depthCapped? }
 */
export function buildJsonTree(value, { maxDepth = MAX_DEPTH, maxNodes = MAX_NODES } = {}) {
  let count = 0;
  let truncated = false;

  function visit(v, key, path, depth) {
    count += 1;
    const kind = kindOf(v);
    if (kind !== 'object' && kind !== 'array') {
      return { key, path, kind, value: kind === 'string' ? v : String(v) };
    }
    const keys = kind === 'array' ? v.map((_, i) => i) : Object.keys(v);
    const node = { key, path, kind, size: keys.length, children: [], omitted: 0 };
    if (depth >= maxDepth) {
      if (keys.length) {
        node.depthCapped = true;
        node.omitted = keys.length;
        truncated = true;
      }
      return node;
    }
    for (const k of keys) {
      if (count >= maxNodes) {
        node.omitted = keys.length - node.children.length;
        truncated = true;
        break;
      }
      node.children.push(visit(v[k], k, childPath(path, String(k), kind === 'array'), depth + 1));
    }
    return node;
  }

  const root = visit(value, null, '', 0);
  return { root, count, truncated };
}

/** Parsed JSON for the tree, or undefined when the body is not JSON. */
export function jsonBodyOf(request) {
  if (!request || request.isBinary || !request.rawBody) return undefined;
  try {
    return JSON.parse(request.rawBody);
  } catch {
    return undefined;
  }
}
