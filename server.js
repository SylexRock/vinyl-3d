// Servidor sin dependencias (Node 18 o superior). Funciona en local y en hostings como Render.
// Sirve la página y hace de intermediario con Discogs, para que el token no quede en el navegador.
const http = require("http"), fs = require("fs"), path = require("path");
const PORT = process.env.PORT || 8888;
const TOKEN = process.env.DISCOGS_TOKEN || "";
const CLIENT_ID = process.env.SPOTIFY_CLIENT_ID || "";
const UA = "VinylViewer/1.0";
const H = { "User-Agent": UA, Authorization: "Discogs token=" + TOKEN };

http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://" + (req.headers.host || "127.0.0.1"));
  const send = (code, type, body) => { res.writeHead(code, { "Content-Type": type }); res.end(body); };
  try {
    if (u.pathname === "/config") {
      return send(200, "application/json", JSON.stringify({ clientId: CLIENT_ID, hasDiscogs: !!TOKEN }));
    }
    if (u.pathname === "/discogs") {
      const p = u.searchParams.get("p") || "";
      if (!/^\/(database\/search\?|releases\/\d+$)/.test(p)) return send(400, "text/plain", "Ruta no permitida");
      const r = await fetch("https://api.discogs.com" + p, { headers: H });
      return send(r.status, "application/json", Buffer.from(await r.arrayBuffer()));
    }
    if (u.pathname === "/lyrics") {
      const q = k => u.searchParams.get(k) || "";
      const norm = t => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const clean = t => t.replace(/[\(\[].*?[\)\]]/g, "").replace(/\s[-–]\s.*$/, "").trim();
      const base = "https://lrclib.net/api/", h = { "User-Agent": UA };
      const J = async p => { const r = await fetch(base + p, { headers: h }); return r.ok ? r.json() : null; };
      const first = norm(q("artist")).split(" ")[0];
      const pick = a => Array.isArray(a)
        ? ((a = a.filter(x => norm(x.artistName || "").includes(first))).find(x => x.syncedLyrics) || a.find(x => x.plainLyrics) || null)
        : a;
      const tries = [
        () => J("get?" + new URLSearchParams({ artist_name: q("artist"), track_name: q("track"), album_name: q("album"), duration: q("duration") })),
        () => J("search?" + new URLSearchParams({ track_name: q("track"), artist_name: q("artist") })).then(pick),
        () => J("search?" + new URLSearchParams({ track_name: clean(q("track")), artist_name: q("artist") })).then(pick),
        () => J("search?" + new URLSearchParams({ q: clean(q("track")) + " " + q("artist") })).then(pick)
      ];
      let d = null, err = null;
      for (const t of tries) {
        try { d = await t(); if (d && (d.syncedLyrics || d.plainLyrics || d.instrumental)) break; d = null; }
        catch (e) { err = String(e); d = null; }
      }
      return send(200, "application/json", JSON.stringify(d ? { synced: d.syncedLyrics || null, plain: d.plainLyrics || null, instrumental: !!d.instrumental } : (err ? { error: err } : {})));
    }
    if (u.pathname === "/img") {
      const t = new URL(u.searchParams.get("u") || "");
      if (t.protocol !== "https:" || !/(^|\.)discogs\.com$/.test(t.hostname)) return send(400, "text/plain", "Host no permitido");
      const r = await fetch(t, { headers: H });
      res.writeHead(r.status, { "Content-Type": r.headers.get("content-type") || "image/jpeg", "Cache-Control": "max-age=86400" });
      return res.end(Buffer.from(await r.arrayBuffer()));
    }
    send(200, "text/html; charset=utf-8", fs.readFileSync(path.join(__dirname, "index.html")));
  } catch (e) { send(500, "text/plain", String(e)); }
}).listen(PORT, process.env.PORT ? "0.0.0.0" : "127.0.0.1", () => {
  console.log("Servidor listo en el puerto " + PORT + (process.env.PORT ? "" : ": abrí http://127.0.0.1:" + PORT + "/"));
  if (!TOKEN) console.log("Aviso: falta DISCOGS_TOKEN");
  if (!CLIENT_ID) console.log("Aviso: falta SPOTIFY_CLIENT_ID");
});
