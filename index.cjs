// zyvor-api — CommonJS build (untuk require() / project lama)
// Fitur identik dengan index.js (ESM).
"use strict";

const fs = require("node:fs/promises");

const DEFAULT_BASE = "https://api.zyvor.my.id";

class ZyvorError extends Error {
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

/** Parse path: bisa "<kategori>/<nama>", "/api/<kategori>/<nama>", atau full URL */
function resolveTarget(base, path, params, method) {
  let url;
  let cleanPath = path;
  if (/^https?:\/\//i.test(path)) {
    // full URL — params di-merge ke query-nya
    url = new URL(path);
    cleanPath = url.pathname.replace(/^\/api\//, "");
  } else {
    cleanPath = path.replace(/^\//, "").replace(/^api\//, "");
    if (!/^[a-z0-9_-]+\/[a-z0-9_-]+$/i.test(cleanPath)) {
      throw new Error(`path tidak valid: "${path}" — format: "<kategori>/<nama>" atau URL lengkap`);
    }
    url = new URL(`/api/${cleanPath}`, base);
  }
  if (method === "GET") {
    for (const [k, v] of Object.entries(params || {})) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
  }
  return { url, cleanPath };
}

class ZyvorAPI {
  /**
   * @param {object} [opts]
   * @param {string} [opts.base]   Base URL API (default https://api.zyvor.my.id)
   * @param {string} [opts.apiKey] X-API-KEY untuk endpoint VIP (env: ZYVOR_API_KEY)
   * @param {number} [opts.timeout] Timeout ms (default 180000)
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
   * Call endpoint: "<kategori>/<nama>" ATAU full URL.
   * @param {string} path  contoh: "image/enhanzo" | "/api/image/enhanzo" | "https://api.zyvor.my.id/api/image/enhanzo?url=..."
   * @param {object} [params] query (GET) / json body (POST)
   * @param {object} [opts] { method?: "GET"|"POST"|"PUT"|"DELETE"|"PATCH", as?: "json"|"buffer" }
   */
  async call(path, params = {}, { method = "GET", as = "json" } = {}) {
    method = method.toUpperCase();
    const isBinary = as === "buffer";
    const { url } = resolveTarget(this.base, path, params, method);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeout);
    try {
      const res = await fetch(url, {
        method,
        headers: this.#headers(method !== "GET" && !isBinary ? { "content-type": "application/json" } : {}),
        body: method !== "GET" && !isBinary ? JSON.stringify(params) : undefined,
        signal: ctrl.signal,
      });

      if (isBinary) {
        if (!res.ok) throw new ZyvorError(`HTTP ${res.status}`, res.status);
        return Buffer.from(await res.arrayBuffer());
      }

      const ct = res.headers.get("content-type") || "";
      if (ct.startsWith("image/")) {
        const buf = Buffer.from(await res.arrayBuffer());
        return { status: true, contentType: ct, bytes: buf.length, data: buf };
      }

      const json = await res.json().catch(() => ({ status: false, message: `Respons bukan JSON (${ct})` }));
      if (!res.ok) throw new ZyvorError(json.message || JSON.stringify(json), res.status, json);
      return json;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Daftar semua endpoint. filter: { category, q, status, fields } */
  async endpoints(f = {}) {
    const u = new URL("/api/list", this.base);
    for (const [k, v] of Object.entries(f)) if (v) u.searchParams.set(k, v);
    const res = await fetch(u, { headers: this.#headers() });
    const json = await res.json();
    if (!json.success) throw new ZyvorError(json.error || "list failed", res.status);
    return json.endpoints;
  }

  /** Validasi endpoint (ada/online) + method otomatis POST bila didukung, else GET.
   * path: "<kategori>/<nama>" atau full URL. */
  async smart(path, params = {}) {
    const { cleanPath } = resolveTarget(this.base, path, {}, "GET");
    const eps = await this.endpoints();
    const route = "/api/" + cleanPath;
    const ep = eps.find((e) => e.route === route);
    if (!ep) throw new ZyvorError(`Endpoint tidak ada: ${route}`, 404, eps);
    if (ep.status === "offline") throw new ZyvorError(`Endpoint offline: ${route}`, 503);
    const method = ep.methods.includes("POST") ? "POST" : "GET";
    return this.call(cleanPath, params, { method });
  }

  /** POST eksplisit (json body) */
  post(path, body) {
    return this.call(path, body, { method: "POST" });
  }

  /** Simpan hasil endpoint gambar/binary ke file */
  async save(path, params, outFile, opts = {}) {
    const buf = await this.call(path, params, { ...opts, as: "buffer" });
    await fs.writeFile(outFile, buf);
    return { path: outFile, bytes: buf.length };
  }

  /** Download URL media dari respons downloader ke file */
  async #downloadTo(url, out) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download media gagal: HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.writeFile(out, buf);
    return { path: out, bytes: buf.length };
  }

  #firstMediaUrl(json) {
    return (
      json?.result?.downloads?.noWatermark?.url ||
      json?.result?.downloadUrl ||
      json?.assets?.[0]?.url ||
      (typeof json?.result === "string" && /^https?:/.test(json.result) ? json.result : null)
    );
  }

  /** call endpoint downloader lalu simpan media pertamanya */
  async download(path, params, out) {
    const json = await this.call(path, params);
    const media = this.#firstMediaUrl(json);
    if (!media) throw new Error("Tidak menemukan URL media di respons: " + JSON.stringify(json).slice(0, 200));
    const saved = await this.#downloadTo(media, out);
    return { ...json, saved };
  }

  // ── Sugar endpoints ────────────────────────────────

  enhance(url, { scale = 2, out } = {}) {
    const p = { url, scale };
    return out ? this.save("image/enhanzo", p, out) : this.call("image/enhanzo", p);
  }

  tiktok(url, { out } = {}) {
    return out ? this.download("downloader/tiktokv7", { url }, out) : this.call("downloader/tiktokv7", { url });
  }

  fakeff({ type = "solo", username, usernames, lobby, out } = {}) {
    const params =
      type === "squad"
        ? { type, usernames: [].concat(usernames).join(","), lobby }
        : { type, username, lobby };
    return out ? this.save("maker/fakeff", params, out) : this.call("maker/fakeff", params);
  }

  bloodstrike(id, { aksi } = {}) {
    return this.call("stalker/bloodstrike", aksi ? { aksi } : { id });
  }

  gempa(aksi = "latest") {
    return this.call("search/gempa", { aksi });
  }

  aio(url) {
    return this.call("downloader/allinonev9", { url });
  }

  instagram(url, { out } = {}) {
    return out ? this.download("downloader/instagram", { url }, out) : this.call("downloader/instagram", { url });
  }
}

module.exports = ZyvorAPI;
module.exports.ZyvorAPI = ZyvorAPI;
module.exports.ZyvorError = ZyvorError;
module.exports.default = ZyvorAPI;
