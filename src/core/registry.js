// KAGE FLASH — Auto-Registry (Drop-in Content System)
// Naya move / power / animal / enemy / form / combo-block add karna ho
// toh sirf us folder me nayi file daalo — core ko chhedna nahi padega.

const modules = import.meta.glob(
  [
    '../moves/*.js',
    '../powers/*.js',
    '../animals/*.js',
    '../forms/form_*.js',
    '../ai/enemies/*.js',
    '../specialMoves/blocks/*.js'
  ],
  { eager: true }
);

class Registry {
  constructor() {
    this.buckets = new Map();
    this._load();
  }

  _bucket(kind) {
    if (!this.buckets.has(kind)) this.buckets.set(kind, new Map());
    return this.buckets.get(kind);
  }

  _load() {
    for (const [path, mod] of Object.entries(modules)) {
      const kind = this._detectKind(path);
      if (!kind) continue;
      const def = mod.default;
      if (!def) continue;

      const list = Array.isArray(def) ? def : [def];
      const fileName = path.split('/').pop().replace('.js', '');

      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        if (!item.id) item.id = fileName;
        if (item.filePath === undefined) item.filePath = path;
        this._bucket(kind).set(item.id, item);
      }
    }
  }

  _detectKind(path) {
    if (path.includes('/moves/')) return 'moves';
    if (path.includes('/powers/')) return 'powers';
    if (path.includes('/animals/')) return 'animals';
    if (path.includes('/forms/')) return 'forms';
    if (path.includes('/ai/enemies/')) return 'enemies';
    if (path.includes('/specialMoves/blocks/')) return 'blocks';
    return null;
  }

  register(kind, def) {
    if (!def || !def.id) {
      console.warn(`[Registry] ${kind} definition missing "id" — skipped`);
      return null;
    }
    this._bucket(kind).set(def.id, def);
    return def;
  }

  registerMany(kind, arr = []) {
    for (const def of arr) this.register(kind, def);
  }

  has(kind, id) {
    return !!this.buckets.get(kind)?.has(id);
  }

  get(kind, id) {
    return this.buckets.get(kind)?.get(id) || null;
  }

  all(kind) {
    const b = this.buckets.get(kind);
    if (!b) return [];
    return [...b.values()].sort(
      (a, b2) => (a.order ?? 50) - (b2.order ?? 50) || String(a.id).localeCompare(String(b2.id))
    );
  }

  ids(kind) {
    return this.all(kind).map((d) => d.id);
  }

  kinds() {
    return [...this.buckets.keys()];
  }
}

export const registry = new Registry();
