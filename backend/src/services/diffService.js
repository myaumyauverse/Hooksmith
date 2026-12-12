// Why: the diff view (M9) compares two captured requests field by field. It is pure and never
// throws, because both sides are user-controlled bodies: deep nesting, odd keys like "__proto__"
// and values JSON.stringify cannot handle must still produce a result instead of a 500.
//
// Paths are dot paths with array indices as segments (`items.0.id`); the root is ''. Only own keys
// are read (Object.keys / Object.hasOwn), so a parsed "__proto__" key is an ordinary key and a key
// missing on one side is never looked up through the prototype chain.

// Past this depth the rest of a subtree is compared as one value, which bounds the recursion.
export const MAX_DEPTH = 64;

const kindOf = (value) => {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
};

const isContainer = (kind) => kind === 'object' || kind === 'array';

const join = (path, key) => (path === '' ? String(key) : `${path}.${key}`);

// A key whose value is undefined counts as absent, the same as JSON does.
const has = (obj, key) => Object.hasOwn(obj, key) && obj[key] !== undefined;

// JSON.stringify is itself recursive and throws on BigInt or very deep input; a comparison that
// cannot be made is reported as a change rather than thrown.
const sameWhole = (a, b) => {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
};

const walk = (a, b, path, depth, out) => {
  const kind = kindOf(a);
  if (kind !== kindOf(b)) {
    out.changed.push({ path, from: a, to: b });
    return;
  }
  if (!isContainer(kind)) {
    if (Object.is(a, b)) out.unchanged.push({ path, value: a });
    else out.changed.push({ path, from: a, to: b });
    return;
  }
  if (depth >= MAX_DEPTH) {
    if (sameWhole(a, b)) out.unchanged.push({ path, value: a });
    else out.changed.push({ path, from: a, to: b });
    return;
  }

  let keys;
  let inA;
  let inB;
  if (kind === 'array') {
    keys = Array.from({ length: Math.max(a.length, b.length) }, (_, i) => i);
    inA = (i) => i < a.length;
    inB = (i) => i < b.length;
  } else {
    keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    inA = (key) => has(a, key);
    inB = (key) => has(b, key);
  }

  // An empty container on both sides is still a path, so it stays visible as unchanged.
  if (!keys.some((key) => inA(key) || inB(key))) {
    out.unchanged.push({ path, value: a });
    return;
  }

  for (const key of keys) {
    const childPath = join(path, key);
    if (inA(key) && inB(key)) walk(a[key], b[key], childPath, depth + 1, out);
    else if (inA(key)) out.removed.push({ path: childPath, value: a[key] });
    else if (inB(key)) out.added.push({ path: childPath, value: b[key] });
  }
};

export const diff = (a, b) => {
  const out = { added: [], removed: [], changed: [], unchanged: [] };
  walk(a, b, '', 0, out);
  return out;
};

// Object.fromEntries defines own properties, so a "__proto__" header stays a header.
const lowerHeaders = (headers) =>
  kindOf(headers) === 'object'
    ? Object.fromEntries(
        Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]),
      )
    : {};

const bodyOf = (request) => request?.parsedBody ?? request?.rawBody;

export const diffRequests = (a, b) => ({
  ...diff(bodyOf(a), bodyOf(b)),
  headerDiff: diff(lowerHeaders(a?.headers), lowerHeaders(b?.headers)),
});
