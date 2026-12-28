const Module = require("module");

class MockTimestamp {
  constructor(ms = Date.now()) {
    this._ms = ms;
  }
  toDate() {
    return new Date(this._ms);
  }
  toMillis() {
    return this._ms;
  }
}

class MockHttpsError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

function clone(val) {
  if (val === undefined) return undefined;
  return JSON.parse(JSON.stringify(val));
}

function resolveFieldPath(obj, key) {
  if (!obj || typeof obj !== "object") return undefined;
  if (key.includes(".")) {
    return key.split(".").reduce((acc, part) => (acc ? acc[part] : undefined), obj);
  }
  return obj[key];
}

function applyPatch(target, patch) {
  const out = { ...(target || {}) };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && v.__type === "serverTimestamp") {
      out[k] = new MockTimestamp(Date.now());
    } else if (v && v.__type === "increment") {
      out[k] = Number(out[k] || 0) + v.n;
    } else if (v && v.__type === "arrayUnion") {
      const existing = Array.isArray(out[k]) ? out[k] : [];
      for (const item of v.items) {
        if (!existing.includes(item)) existing.push(item);
      }
      out[k] = existing;
    } else if (v && v.__type === "delete") {
      delete out[k];
    } else if (v && v.__type === "arrayRemove") {
      const existing = Array.isArray(out[k]) ? out[k] : [];
      out[k] = existing.filter((x) => !v.items.includes(x));
    } else if (v && v.__type === "vector") {
      out[k] = v.values;
    } else if (k.includes(".")) {
      const parts = k.split(".");
      let cursor = out;
      for (let i = 0; i < parts.length - 1; i++) {
        cursor[parts[i]] = { ...(cursor[parts[i]] || {}) };
        cursor = cursor[parts[i]];
      }
      cursor[parts[parts.length - 1]] = clone(v);
    } else {
      out[k] = clone(v);
    }
  }
  return out;
}

function hydrateData(raw) {
  if (!raw) return undefined;
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v && v._ms !== undefined) {
      out[k] = new MockTimestamp(v._ms);
    } else if (v && typeof v === "object" && !Array.isArray(v)) {
      out[k] = hydrateData(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

class InMemoryFirestore {
  constructor() {
    this.store = new Map(); // normalized docPath -> plain object
    this._autoId = 0;
    this._txChain = Promise.resolve();
  }

  reset() {
    this.store.clear();
    this._autoId = 0;
  }

  seed(path, data) {
    this.store.set(path, applyPatch({}, data));
  }

  readRaw(path) {
    return this.store.get(path);
  }

  doc(path) {
    const clean = path.replace(/^\/+|\/+$/g, "");
    const db = this;
    const parts = clean.split("/");
    const id = parts[parts.length - 1];
    return {
      id,
      path: clean,
      collection(sub) {
        return db.collection(`${clean}/${sub}`);
      },
      async get() {
        const val = db.store.get(clean);
        return {
          id,
          ref: this,
          exists: val !== undefined,
          data: () => (val !== undefined ? hydrateData(clone(val)) : undefined),
        };
      },
      async set(data, opts) {
        const existing = opts && opts.merge ? db.store.get(clean) || {} : {};
        db.store.set(clean, applyPatch(existing, data));
      },
      async update(patch) {
        if (!db.store.has(clean)) {
          throw new Error(`NOT_FOUND: No document to update at ${clean}`);
        }
        const cur = db.store.get(clean);
        db.store.set(clean, applyPatch(cur, patch));
      },
      async delete() {
        db.store.delete(clean);
      },
    };
  }

  collection(colPath) {
    const cleanCol = colPath.replace(/^\/+|\/+$/g, "");
    const db = this;

    const buildQuery = (filters = [], order = null, lim = null) => ({
      where(field, op, val) {
        return buildQuery([...filters, { field, op, val }], order, lim);
      },
      orderBy(field, dir = "asc") {
        return buildQuery(filters, { field, dir }, lim);
      },
      limit(n) {
        return buildQuery(filters, order, n);
      },
      startAfter() {
        return buildQuery(filters, order, lim);
      },
      async get() {
        const prefix = `${cleanCol}/`;
        const colDepth = cleanCol.split("/").length;
        let docs = [];
        for (const [docPath, data] of db.store.entries()) {
          if (!docPath.startsWith(prefix)) continue;
          const segments = docPath.split("/");
          if (segments.length !== colDepth + 1) continue;
          const id = segments[segments.length - 1];
          const hydrated = hydrateData(clone(data));
          let ok = true;
          for (const f of filters) {
            const actual = resolveFieldPath(hydrated, f.field);
            const toComparable = (v) =>
              v && typeof v.toMillis === "function" ? v.toMillis() : v;
            if (f.op === "==" && actual !== f.val) ok = false;
            else if (f.op === "!=" && actual === f.val) ok = false;
            else if (f.op === "<=" && !(toComparable(actual) <= toComparable(f.val))) ok = false;
            else if (f.op === "<" && !(toComparable(actual) < toComparable(f.val))) ok = false;
            else if (f.op === ">=" && !(toComparable(actual) >= toComparable(f.val))) ok = false;
            else if (f.op === ">" && !(toComparable(actual) > toComparable(f.val))) ok = false;
            else if (f.op === "in" && (!Array.isArray(f.val) || !f.val.includes(actual))) ok = false;
            else if (f.op === "array-contains" && (!Array.isArray(actual) || !actual.includes(f.val))) ok = false;
          }
          if (ok) {
            docs.push({
              id,
              ref: db.doc(docPath),
              exists: true,
              data: () => hydrated,
            });
          }
        }
        if (order) {
          docs.sort((a, b) => {
            const av = resolveFieldPath(a.data(), order.field);
            const bv = resolveFieldPath(b.data(), order.field);
            if (av === bv) return 0;
            const cmp = av > bv ? 1 : -1;
            return order.dir === "desc" ? -cmp : cmp;
          });
        }
        if (typeof lim === "number") {
          docs = docs.slice(0, lim);
        }
        return {
          empty: docs.length === 0,
          size: docs.length,
          docs,
        };
      },
    });

    return {
      ...buildQuery(),
      path: cleanCol,
      doc(docId) {
        const id = docId || `auto_${++db._autoId}`;
        return db.doc(`${cleanCol}/${id}`);
      },
      async add(data) {
        const id = `auto_${++db._autoId}`;
        const ref = db.doc(`${cleanCol}/${id}`);
        await ref.set(data);
        return ref;
      },
    };
  }

  batch() {
    const ops = [];
    const db = this;
    return {
      set(ref, data, opts) {
        ops.push({ type: "set", ref, data, opts });
      },
      update(ref, patch) {
        ops.push({ type: "update", ref, patch });
      },
      delete(ref) {
        ops.push({ type: "delete", ref });
      },
      async commit() {
        for (const op of ops) {
          if (op.type === "set") await op.ref.set(op.data, op.opts);
          else if (op.type === "update") await op.ref.update(op.patch);
          else if (op.type === "delete") await op.ref.delete();
        }
      },
    };
  }

  // Serialized atomic transaction runner so concurrent races accurately commit/reject cleanly
  runTransaction(fn) {
    const exec = async () => {
      const staged = [];
      const tx = {
        async get(ref) {
          return ref.get();
        },
        set(ref, data, opts) {
          staged.push({ type: "set", ref, data, opts });
        },
        update(ref, patch) {
          staged.push({ type: "update", ref, patch });
        },
        delete(ref) {
          staged.push({ type: "delete", ref });
        },
      };
      const result = await fn(tx);
      for (const op of staged) {
        if (op.type === "set") await op.ref.set(op.data, op.opts);
        else if (op.type === "update") await op.ref.update(op.patch);
        else if (op.type === "delete") await op.ref.delete();
      }
      return result;
    };
    const next = this._txChain.then(exec, exec);
    this._txChain = next.catch(() => {});
    return next;
  }
}

function installFirebaseMock({ fetchImpl } = {}) {
  const db = new InMemoryFirestore();
  const storageFiles = new Map();

  const adminMock = {
    apps: [{}],
    initializeApp: () => {},
    firestore: Object.assign(() => db, {
      FieldValue: {
        serverTimestamp: () => ({ __type: "serverTimestamp" }),
        increment: (n) => ({ __type: "increment", n }),
        arrayUnion: (...items) => ({ __type: "arrayUnion", items }),
        arrayRemove: (...items) => ({ __type: "arrayRemove", items }),
        delete: () => ({ __type: "delete" }),
        vector: (values) => ({ __type: "vector", values }),
      },
      Timestamp: {
        fromDate: (d) => new MockTimestamp(d.getTime()),
        now: () => new MockTimestamp(Date.now()),
      },
    }),
    storage: () => ({
      bucket: (name = "akeko-test.appspot.com") => ({
        name,
        file: (filePath) => ({
          async save(buf, meta) {
            storageFiles.set(filePath, { buf, meta });
          },
        }),
      }),
    }),
    messaging: () => ({ send: async () => "msg_1" }),
    appCheck: () => ({
      verifyToken: async (tok) => {
        if (tok === "valid-appcheck") return { appId: "test-app" };
        throw new Error("invalid token");
      },
    }),
    auth: () => ({
      verifyIdToken: async (tok) => {
        if (tok && tok.startsWith("uid:")) return { uid: tok.slice(4) };
        throw new Error("Invalid auth token");
      },
      getUserByEmail: async () => {
        throw { code: "auth/user-not-found" };
      },
      createUser: async ({ email, displayName }) => ({
        uid: `user_${Math.random().toString(36).slice(2, 8)}`,
        email,
        displayName,
      }),
      updateUser: async () => ({}),
    }),
  };

  const makeCallable = (optsOrFn, maybeFn) => {
    const handler = typeof optsOrFn === "function" ? optsOrFn : maybeFn;
    const callable = async (request) => handler(request);
    callable.run = handler;
    return callable;
  };

  const makeHttp = (optsOrFn, maybeFn) => {
    const handler = typeof optsOrFn === "function" ? optsOrFn : maybeFn;
    return handler;
  };

  const functionsV2Https = {
    onCall: makeCallable,
    onRequest: makeHttp,
    HttpsError: MockHttpsError,
  };

  const functionsV1 = {
    https: {
      onCall: (fn) => async (data, context) => fn(data, context),
      onRequest: makeHttp,
      HttpsError: MockHttpsError,
    },
    pubsub: {
      schedule: () => ({ onRun: (fn) => fn }),
    },
    firestore: {
      document: () => ({
        onCreate: (fn) => fn,
        onUpdate: (fn) => fn,
        onWrite: (fn) => fn,
      }),
    },
    config: () => ({}),
    region: () => functionsV1,
    runWith: () => functionsV1,
  };

  const originalRequire = Module.prototype.require;
  Module.prototype.require = function (id) {
    if (id === "firebase-admin") return adminMock;
    if (id === "firebase-functions/v2/https") return functionsV2Https;
    if (id === "firebase-functions/v2/scheduler") return { onSchedule: (_s, fn) => fn };
    if (id === "firebase-functions/v2/firestore") return { onDocumentCreated: (_p, fn) => fn, onDocumentUpdated: (_p, fn) => fn };
    if (id === "firebase-functions/params") {
      return {
        defineSecret: (name) => ({ value: () => process.env[name] || "test-secret" }),
        defineString: (name) => ({ value: () => process.env[name] || "" }),
      };
    }
    if (id === "firebase-functions" || id === "firebase-functions/v1") {
      return { ...functionsV1, https: functionsV1.https };
    }
    if (id === "node-fetch" && fetchImpl) {
      return fetchImpl;
    }
    return originalRequire.apply(this, arguments);
  };

  if (fetchImpl) {
    globalThis.fetch = fetchImpl;
  }

  return {
    db,
    storageFiles,
    adminMock,
    MockHttpsError,
    MockTimestamp,
    restore() {
      Module.prototype.require = originalRequire;
    },
  };
}

module.exports = {
  InMemoryFirestore,
  MockHttpsError,
  MockTimestamp,
  installFirebaseMock,
};
