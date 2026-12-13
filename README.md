# zyvor-api

Unofficial Node.js client + CLI untuk **apiku API** (`https://api.zyvor.my.id`) — downloader, image AI, canvas generator, stalker & 560+ endpoint lainnya.

- ✅ **ESM & CommonJS** (`import` / `require` — dua-duanya jalan)
- ✅ **Zero dependency** — Node.js >= 18 (fetch bawaan)
- ✅ **Auto method** GET/POST + validasi endpoint ada/offline
- ✅ **Bisa panggil via path atau URL lengkap**
- ✅ Binary/gambar otomatis dibungkus atau disimpan ke file

## Install

```bash
npm install github:zyvor-project/zyvor-api
```

```js
// ESM (bot modern, wa-baileys, grammY, dll)
import ZyvorAPI from "zyvor-api";

// CommonJS (project lama)
const ZyvorAPI = require("zyvor-api");
```

## Quick Start

```js
const api = new ZyvorAPI({ apiKey: process.env.ZYVOR_API_KEY }); // opsional, untuk endpoint VIP

// call endpoint apa pun
const gempa = await api.call("search/gempa", { aksi: "terkini" });

// method otomatis (POST bila didukung) + validasi endpoint ada & online
const tt = await api.smart("downloader/tiktokv7", { url: "https://vt.tiktok.com/xxx/" });

// via URL lengkap juga bisa
const r = await api.call("https://api.zyvor.my.id/api/image/enhanzo?url=...&scale=4");
const r2 = await api.smart("https://api.zyvor.my.id/api/downloader/tiktokv7", { url: "..." });
```

## API

### `new ZyvorAPI({ base?, apiKey?, timeout? })`

| Opsi | Default | Keterangan |
|---|---|---|
| `base` | `https://api.zyvor.my.id` | base URL (untuk self-host) |
| `apiKey` | `process.env.ZYVOR_API_KEY` | header `X-API-KEY` endpoint VIP |
| `timeout` | `180000` | timeout ms (canvas/AI bisa lama) |

### Core methods

| Method | Fungsi |
|---|---|
| `call(path, params?, opts?)` | panggil endpoint. `path`: `"<kategori>/<nama>"`, `"/api/..."`, atau URL lengkap. `opts.method`: `GET/POST/PUT/DELETE/PATCH`, `opts.as`: `"json"` (default) / `"buffer"` |
| `smart(path, params?)` | validasi endpoint ada/offline via `/api/list`, pilih method otomatis (POST bila didukung, else GET) |
| `post(path, body)` | POST eksplisit (json body) |
| `endpoints(filter?)` | daftar semua endpoint. filter: `{ category, q, status: "online"\|"offline", fields: "route,methods" }` |
| `save(path, params, file)` | panggil endpoint lalu simpan hasil binary ke file |
| `download(path, params, file)` | panggil endpoint downloader, ambil URL media pertama, download & simpan |

Respons endpoint gambar (binary) dibungkus otomatis:
`{ status, contentType, bytes, data: Buffer }` — atau pakai `out:`/`save()` untuk langsung simpan.

### Shortcut endpoints

```js
await api.enhance("https://contoh.com/foto.jpg", { scale: 4, out: "hd.png" });  // remini-style
await api.tiktok("https://vt.tiktok.com/xxx/", { out: "video.mp4" });           // no-watermark
await api.instagram("https://www.instagram.com/reel/xxx/", { out: "ig.mp4" });
await api.aio("https://...");                                                   // all-in-one downloader
await api.fakeff({ type: "solo", username: "Zyyvor", lobby: 5, out: "kartu.jpg" });
await api.fakeff({ type: "squad", usernames: ["A","B","C","D"], lobby: 10 });
await api.bloodstrike("123456789");
await api.gempa("terkini");
```

## Untuk bot WhatsApp / Telegram / dll

```js
import ZyvorAPI from "zyvor-api";
const api = new ZyvorAPI();

// daftar SEMUA endpoint — build /help dinamis
const all = await api.endpoints();          // 560+ endpoint
const downloader = await api.endpoints({ category: "downloader" });
const cari = await api.endpoints({ q: "tiktok" });           // cari di route/name/params
const ringan = await api.endpoints({ fields: "route,params" }); // respons kecil

// helper /help per kategori:
const byCat = {};
for (const e of all) (byCat[e.category] ??= []).push(e);
// byCat = { downloader: [...], image: [...], maker: [...], ... }
```

Contoh handler bot:

```js
// bot.onText(/\/api (.+)/, async (msg, [, input]) => {
const [ep, ...kv] = input.split(" ");
const params = Object.fromEntries(kv.map((s) => { const i = s.indexOf("="); return [s.slice(0, i), s.slice(i + 1)]; }));
const res = await api.smart(ep, params);   // otomatis GET/POST + validasi
```

## CLI

Setelah install, tersedia perintah global `zyvor`:

```bash
export ZYVOR_API_KEY=...   # hanya untuk endpoint VIP

# shortcut
zyvor enhance <image-url> [--scale=1-4] [--out=hd.png]
zyvor tiktok <video-url> [--out=video.mp4]
zyvor fakeff --type=solo --username=Zyyvor --lobby=5 [--out=kartu.jpg]
zyvor fakeff --type=squad --usernames=A,B,C,D --lobby=10
zyvor gempa [all|latest|realtime|terkini|dirasakan]
zyvor aio <link>

# endpoint list (buat /help bot)
zyvor list                # semua endpoint per kategori + params
zyvor list --json         # raw JSON
zyvor search tiktok       # cari endpoint by nama/params/kategori

# generic — endpoint apapun (GET/POST otomatis via --method=post)
zyvor image/enhanzo url=https://... scale=4 --out=hd.png
zyvor stalker/bloodstrike id=123456789
zyvor downloader/allinonev9 url=https://... --out=media.mp4
```

## Server-side endpoint list

Server apiku expose **`/api/list`** dengan filter opsional:

```
/api/list                                   → semua endpoint
/api/list?category=image                    → filter kategori
/api/list?q=tiktok                          → search route/name/params
/api/list?status=offline                    → hanya offline
/api/list?category=downloader&fields=route,params  → ringan
```

## Error handling

```js
import ZyvorAPI, { ZyvorError } from "zyvor-api";
try {
  await api.call("kategori/nama");
} catch (e) {
  if (e instanceof ZyvorError) {
    console.log(e.status, e.message, e.data); // e.data = body error dari server
  }
}
```

## License

MIT
