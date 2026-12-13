// zyvor-api — unofficial client untuk apiku API (https://api.zyvor.my.id)
// ESM. Node >= 18 (pakai fetch bawaan).

const DEFAULT_BASE = "https://api.zyvor.my.id";
const API_PREFIX = "/api";

export class ZyvorAPI {
  /**
   * @param {object} [opts]
   * @param {string} [opts.base]   Base URL API (default https://api.zyvor.my.id)
   * @param {string} [opts.apiKey] X-API-KEY untuk endpoint VIP
   * @param {number} [opts.timeout] Timeout ms (default 180000 — canvas/AI bisa lama)
   */
  constructor({ base = DEFAULT_BASE, apiKey = process.env.ZYVOR_API_KEY, timeout = 180_000 } = {}) {
    this.base = base.replace(/\/$/, "");
    this.apiKey = apiKey;
    this.timeout = timeout;
  }

  #headers(extra = {}) {
    const h = { accept: "application/json", ...extra };
    if (this.apiKey) h["x-api-key"] = this.apiKey;
    return h;
  }

  /**
   * Call endpoint apa pun: `/api/<kategori>/<nama>`
   * @param {string} path  contoh "image/enhanzo" atau "downloader/tiktokv7"
   * @param {object} [params] query params (GET) / json body (POST)
   * @param {object} [opts] { method?: "GET"|"POST", as?: "json"|"buffer", signal? }
   * @returns {Promise<object|Buffer>} JSON object, atau Buffer bila as:"buffer"
   */
  async call(path, params = {}, { method = "GET", as = "json", signal } = {}) {
    const clean = path.replace(/^\//, "");
    if (!/^[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(clean)) {
      throw new Error(`path tidak valid: "${path}" — format: "<kategori>/<nama>"`);
    }
    const url = new URL(`${API_PREFIX}/${clean}`, this.base);
    const isBinary = as === "buffer";

    if (method === "GET") {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
      }
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeout);
    if (signal) signal.addEventListener("abort", () => ctrl.abort());

    try {
      const res = await fetch(url, {
        method,
        headers: this.#headers(
          method === "POST" && !isBinary ? { "content-type": "application/json" } : {}
        ),
        body: method === "POST" && !isBinary ? JSON.stringify(params) : undefined,
        signal: ctrl.signal,
      });

      if (isBinary) {
        if (!res.ok) throw new ZyvorError(`HTTP ${res.status}`, res.status);
        return Buffer.from(await res.arrayBuffer());
      }

      const ct = res.headers.get("content-type") || "";
      if (ct.startsWith("image/")) {
        // endpoint image mengembalikan binary meski as:"json" — wrap info
        const buf = Buffer.from(await res.arrayBuffer());
        return {
          status: true,
          contentType: ct,
          bytes: buf.length,
          scale: res.headers.get("x-scale"),
          meta: safeJson(res.headers.get("x-meta")),
          data: buf,
        };
      }

      const json = await res.json().catch(() => ({ status: false, message: `Respons bukan JSON (${ct})` }));
      if (!res.ok) throw new ZyvorError(json.message || JSON.stringify(json), res.status, json);
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Simpan hasil endpoint gambar (binary) ke file */
  async save(path, params, outFile, opts = {}) {
    const buf = await this.call(path, params, { ...opts, as: "buffer" });
    const { writeFile } = await import("node:fs/promises");
    await writeFile(outFile, buf);
    return { path: outFile, bytes: buf.length };
  }

  /** Daftar semua endpoint (dari /api/list) — untuk bot/docs dinamis.
   * @param {object} [f] filter: { category, q, status: "online"|"offline", fields: "route,methods" } */
  async endpoints(f = {}) {
    const u = new URL("/api/list", this.base);
    for (const [k, v] of Object.entries(f)) if (v) u.searchParams.set(k, v);
    const res = await fetch(u, { headers: this.#headers() });
    const json = await res.json();
    if (!json.success) throw new ZyvorError(json.error || "list failed", res.status);
    return json.endpoints;
  }

  /** Endpoint tervalidasi otomatis: dapatkan method+params schema, lalu call.
   * bot-safe: GET bila method mendukung & params cocok query, POST untuk body kompleks. */
  async smart(path, params = {}) {
    const eps = await this.endpoints();
    const clean = "/api/" + path.replace(/^\//, "");
    const ep = eps.find((e) => e.route === clean);
    if (!ep) throw new ZyvorError(`Endpoint tidak ada: ${clean}`, 404, eps);
    if (ep.status === "offline") throw new ZyvorError(`Endpoint offline: ${clean}`, 503);
    const method = ep.methods.includes("POST") ? "POST" : "GET";
    return this.call(path, params, { method });
  }

  /** Enhance/upscale foto (remini-style). scale 1-4, default 2 */
  enhance(url, { scale = 2, out } = {}) {
    const p = { url, scale };
    return out ? this.save("image/enhanzo", p, out) : this.call("image/enhanzo", p);
  }

  /** Download TikTok no-watermark (v7) */
  tiktok(url, { out } = {}) {
    return out ? this.save2("downloader/tiktokv7", { url }, out) : this.call("downloader/tiktokv7", { url });
  }

  /** Kartu lobby fake Free Fire. type: "solo"|"squad" */
  fakeff({ type = "solo", username, usernames, lobby, out } = {}) {
    const params = type === "squad" ? { type, usernames: [].concat(usernames).join(","), lobby } : { type, username, lobby };
    return out ? this.save("maker/fakeff", params, out) : this.call("maker/fakeff", params);
  }

  /** Blood Strike stalker */
  bloodstrike(id, { aksi } = {}) {
    return this.call("stalker/bloodstrike", aksi ? { aksi } : { id });
  }

  /** Info gempa BMKG. aksi: all|latest|realtime|terkini|dirasakan */
  gempa(aksi = "latest") {
    return this.call("search/gempa", { aksi });
  }

  /** Downloader all-in-one v9 (getdl.space) */
  aio(url) {
    return this.call("downloader/allinonev9", { url });
  }

  /** Instagram downloader */
  instagram(url, { out } = {}) {
    return out ? this.save2("downloader/instagram", { url }, out) : this.call("downloader/instagram", { url });
  }

  async save2(path, params, out) {
    const json = await this.call(path, params);
    // ambil URL media pertama dari respons downloader umum
    const url =
      json?.result?.downloads?.noWatermark?.url ||
      json?.result?.downloadUrl ||
      json?.assets?.[0]?.url ||
      (typeof json?.result === "string" && /^https?:/.test(json.result) ? json.result : null);
    if (!url) throw new Error("Tidak menemukan URL media di respons: " + JSON.stringify(json).slice(0, 200));
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download media gagal: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const { writeFile } = await import("node:fs/promises");
    await writeFile(out, buf);
    return { ...json, saved: { path: out, bytes: buf.length } };
  }
}

export class ZyvorError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = "ZyvorError";
    this.status = status;
    this.data = data;
  }
}

function safeJson(s) {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export default ZyvorAPI;
