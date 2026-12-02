"use strict";
/* Offline storage: the same small db/assets interface the app uses, kept on this phone in IndexedDB. */
(() => {
  const COLLS = ["brands", "cars", "goals"];
  const T = (faText, enText) => document.documentElement.lang === "en" ? enText : faText;
  const mem = { brands: new Map(), cars: new Map(), goals: new Map() }, subs = {}, blobs = new Map();
  window.localUrls = {};
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  let idb;
  const open = () => new Promise((ok, no) => {
    const r = indexedDB.open("vayura64", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("docs"); r.result.createObjectStore("blobs"); r.result.createObjectStore("meta"); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const tx = (stores, fn) => new Promise((ok, no) => {
    const t = idb.transaction(stores, "readwrite"); fn(t);
    t.oncomplete = () => ok();
    t.onabort = t.onerror = () => no({ code: t.error && t.error.name === "QuotaExceededError" ? "quota_exceeded" : "unavailable" });
  });
  const readAll = store => new Promise((ok, no) => {
    const out = [], r = idb.transaction(store).objectStore(store).openCursor();
    r.onsuccess = () => { const c = r.result; if (!c) return ok(out); out.push([c.key, c.value]); c.continue(); };
    r.onerror = () => no(r.error);
  });
  const snap = c => ({ docs: [...mem[c]].map(([id, v]) => ({ id, data: () => structuredClone(v) })) });
  const emit = c => subs[c] && subs[c](snap(c));
  const ref = (c, id) => ({
    id,
    async set(v) { await tx("docs", t => t.objectStore("docs").put(v, c + "/" + id)); mem[c].set(id, structuredClone(v)); emit(c); },
    async update(v) { await this.set({ ...mem[c].get(id), ...v }); },
    async delete() { await tx("docs", t => t.objectStore("docs").delete(c + "/" + id)); mem[c].delete(id); emit(c); }
  });
  const db = {
    collection: c => ({ doc: id => ref(c, id || newId()), onSnapshot: f => { subs[c] = f; setTimeout(() => emit(c)); } }),
    doc: p => ref(...p.split("/"))
  };
  const remember = (id, b) => { blobs.set(id, b); localUrls[id] = URL.createObjectURL(b); };
  const assets = {
    async upload(b) { const id = newId(); await tx("blobs", t => t.objectStore("blobs").put(b, id)); remember(id, b); return { id, url: localUrls[id] }; },
    async delete(id) { await tx("blobs", t => t.objectStore("blobs").delete(id)); blobs.delete(id); }
  };
  const ready = (async () => {
    idb = await open();
    for (const [k, v] of await readAll("docs")) { const [c, id] = k.split("/"); if (mem[c]) mem[c].set(id, v); }
    for (const [k, v] of await readAll("blobs")) remember(k, v);
    if (!(await readAll("meta")).length) {
      const first = [["hotwheels", "Hot Wheels"], ["matchbox", "Matchbox"], ["minigt", "Mini GT"]];
      await tx(["docs", "meta"], t => { first.forEach(([id, name], i) => t.objectStore("docs").put({ name, createdAt: i + 1 }, "brands/" + id)); t.objectStore("meta").put(true, "seeded"); });
      first.forEach(([id, name], i) => mem.brands.set(id, { name, createdAt: i + 1 }));
    }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  })();
  window.claude = { use: async name => { try { await ready; } catch (e) { return null; } return name === "db" ? db : assets; } };

  /* backup and restore */
  const toDataUrl = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
  async function backup() {
    const out = { app: "vayura64", version: 1, docs: {}, photos: {} };
    for (const c of COLLS) out.docs[c] = Object.fromEntries(mem[c]);
    const used = new Set(COLLS.flatMap(c => [...mem[c].values()].flatMap(v => [...(v.photos || []), v.photo].filter(Boolean))));
    for (const id of used) if (blobs.has(id)) out.photos[id] = await toDataUrl(blobs.get(id));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: "application/json" }));
    a.download = "vayura64-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  async function restore(file) {
    let data, photos;
    try {
      data = JSON.parse(await file.text());
      if (data.app !== "vayura64" || !COLLS.every(c => data.docs[c])) throw 0;
      photos = [];
      for (const [id, url] of Object.entries(data.photos)) {
        if (!url.startsWith("data:image/")) throw 0;
        photos.push([id, await (await fetch(url)).blob()]);
      }
    } catch (e) { return alert(T("این فایل پشتیبان vayura64 نیست یا خراب شده.", "This is not a vayura64 backup file, or it is damaged.")); }
    if (!confirm(T("اطلاعات فعلی این گوشی پاک و با فایل پشتیبان جایگزین می‌شود. ادامه می‌دهی؟", "The data on this phone will be erased and replaced with the backup. Continue?"))) return;
    try {
      await tx(["docs", "blobs"], t => {
        t.objectStore("docs").clear(); t.objectStore("blobs").clear();
        for (const c of COLLS) for (const [id, v] of Object.entries(data.docs[c])) t.objectStore("docs").put(v, c + "/" + id);
        for (const [id, b] of photos) t.objectStore("blobs").put(b, id);
      });
      location.reload();
    } catch (e) { alert(T("بازیابی انجام نشد. حافظه‌ی گوشی را بررسی کن.", "Restore failed. Check your phone's storage.")); }
  }
  let installEvent = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvent = e; const b = document.getElementById("installBtn"); if (b) b.hidden = false; });
  window.localInstall = () => {
    const b = document.createElement("button"); b.textContent = T("نصب برنامه", "Install app"); b.id = "installBtn"; b.className = "primary"; b.style.cssText = "display:block;margin:16px auto 0"; b.hidden = !installEvent;
    b.onclick = async () => { if (!installEvent) return; await installEvent.prompt(); installEvent = null; b.hidden = true; };
    return b;
  };
  window.localTools = () => {
    const box = document.createElement("div"); box.className = "panel row";
    const btn = (text, fn) => { const b = document.createElement("button"); b.textContent = text; b.onclick = fn; box.append(b); return b; };
    btn(T("گرفتن فایل پشتیبان", "Save backup file"), () => backup().catch(() => alert(T("ساخت فایل پشتیبان انجام نشد.", "Could not create the backup file."))));
    const file = document.createElement("input"); file.type = "file"; file.accept = ".json,application/json"; file.hidden = true; file.id = "restoreFile";
    file.onchange = () => file.files[0] && restore(file.files[0]);
    btn(T("بازیابی از پشتیبان", "Restore from backup"), () => file.click()); box.append(file);
    return box;
  };
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
