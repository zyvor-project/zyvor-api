#!/usr/bin/env node
// zyvor CLI — panggil endpoint apiku dari terminal
//
// Usage:
//   zyvor <kategori>/<nama> [--key=value ...]           # call endpoint (JSON)
//   zyvor <kategori>/<nama> --out=hasil.png [params]    # simpan hasil binary/gambar
//   zyvor enhance <image-url> [--scale=4] [--out=f.png] # shortcut remini-style
//   zyvor tiktok <video-url> [--out=video.mp4]          # shortcut tiktok no-wm
//   zyvor fakeff --type=solo --username=Zyyvor --lobby=5 [--out=kartu.jpg]
//   zyvor gempa [aksi]
//   zyvor aio <link>                                    # all-in-one downloader
//
// Env: ZYVOR_API_KEY (untuk endpoint VIP), ZYVOR_BASE (default https://api.zyvor.my.id)

import { ZyvorAPI } from "./index.js";

const argv = process.argv.slice(2);
const cmd = argv.shift();

function parseArgs(args) {
  const flags = {};
  const positional = [];
  for (const a of args) {
    if (a.startsWith("--")) {
      const [k, v = "true"] = a.slice(2).split("=", 2);
      flags[k] = v;
    } else if (a.includes("=")) {
      const i = a.indexOf("=");
      flags[a.slice(0, i)] = a.slice(i + 1); // dukung url=https://... tanpa -- juga
    } else positional.push(a);
  }
  return { flags, positional };
}

const { flags, positional } = parseArgs(argv);
const client = new ZyvorAPI({ base: flags.base || process.env.ZYVOR_BASE });

const out = (v) => console.log(typeof v === "string" ? v : JSON.stringify(v, null, 2));

try {
  switch (cmd) {
    case "enhance": {
      const { scale, out: file } = flags;
      const r = await client.enhance(positional[0], { scale: scale ? Number(scale) : 2, out: file });
      out(file ? r : { ...r, data: `<${r.bytes} bytes — pakai --out=file untuk simpan>` });
      break;
    }
    case "tiktok": {
      out(await client.tiktok(positional[0], { out: flags.out }));
      break;
    }
    case "fakeff": {
      out(await client.fakeff({ ...flags, out: flags.out }));
      break;
    }
    case "gempa": {
      out(await client.gempa(positional[0] || flags.aksi || "latest"));
      break;
    }
    case "aio": {
      out(await client.aio(positional[0]));
      break;
    }
    case "list": {
      const eps = await client.endpoints();
      if (flags.json) {
        out({ total: eps.length, endpoints: eps });
        break;
      }
      const cats = {};
      for (const e of eps) (cats[e.category] ??= []).push(e);
      for (const [cat, items] of Object.entries(cats).sort()) {
        console.log(`\n## ${cat} (${items.length})`);
        for (const e of items) {
          console.log(`  ${e.route.replace("/api/", "")}  [${e.methods.join("|")}]  ${e.status === "online" ? "✓" : "✗ " + e.status}`);
          if (e.params.length) console.log(`      params: ${e.params.join(", ")}`);
          if (e.name) console.log(`      ${e.name}`);
        }
      }
      console.log(`\nTotal: ${eps.length} endpoint, ${Object.keys(cats).length} kategori`);
      break;
    }
    case "search": {
      const q = positional.join(" ").toLowerCase();
      const eps = (await client.endpoints()).filter((e) =>
        [e.route, e.name, e.category, ...e.params].join(" ").toLowerCase().includes(q)
      );
      for (const e of eps) console.log(`${e.route}  [${e.methods.join("|")}]  params: ${e.params.join(", ") || "–"}  (${e.status})`);
      console.log(`-- ${eps.length} hasil untuk "${q}"`);
      break;
    }
    case "help":
    case undefined:
      console.log(`zyvor CLI — client apiku API (${client.base})

Usage:
  zyvor <kategori>/<nama> [--key=value ...] [--out=file] [--method=post]
  zyvor enhance <image-url> [--scale=1-4] [--out=hasil.png]
  zyvor tiktok <video-url> [--out=video.mp4]
  zyvor fakeff --type=solo --username=Nama --lobby=5 [--out=kartu.jpg]
  zyvor fakeff --type=squad --usernames=A,B,C,D --lobby=10 [--out=kartu.jpg]
  zyvor gempa [all|latest|realtime|terkini|dirasakan]
  zyvor aio <link>
  zyvor list [--json]                 # semua endpoint + params (buat bot)
  zyvor search <kata>                 # cari endpoint

Contoh endpoint langsung:
  zyvor image/enhanzo url=https://... scale=4 --out=hd.png
  zyvor stalker/bloodstrike id=123456789
  zyvor search/gempa aksi=terkini

Env: ZYVOR_API_KEY, ZYVOR_BASE`);
      break;
    default: {
      // generic: zyvor <kategori>/<nama> --params...
      if (!cmd.includes("/")) {
        console.error(`Perintah tidak dikenal: ${cmd} (lihat "zyvor help")`);
        process.exit(1);
      }
      const method = (flags.method || "GET").toUpperCase();
      const { out: file, method: _m, base: _b, ...params } = flags;
      for (const [i, v] of positional.entries()) params[`arg${i}`] = v;
      if (file) {
        out(await client.save(cmd, params, file, { method }));
      } else {
        out(await client.call(cmd, params, { method }));
      }
    }
  }
} catch (e) {
  console.error("Error:", e.message);
  if (e.data) console.error(JSON.stringify(e.data, null, 2));
  process.exit(1);
}
