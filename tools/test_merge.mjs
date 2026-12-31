// Two people, one form: checks merge3 from app.js, by example and with random edits.
import fs from "node:fs"; import assert from "node:assert";
const src = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8"), a = src.indexOf("  const roomKey = (s, n)"), b = src.indexOf("  // One form up to SharePoint. Everything");
const merge3 = new Function(src.slice(a, b) + "; return merge3;")(); const ok = m => console.log("ok   ", m), J = o => JSON.stringify(o);
const F = (o = {}) => ({ name: "1 A St", rooms: 0, text: {}, who: {}, asks: {}, photos: {}, ink: [], updated: 1, ...o }), W = (t, by, at) => Object.fromEntries(Object.keys(t).map(k => [k, [by, at]]));
const st = (id, at = "f0", by = "Sue") => ({ id, by, t: 1, at, p: [[1, 1, .5]] }), ph = id => ({ id, t: 1 });
const base = F({ text: { bedrooms: "3", roof: "2015" }, who: W({ bedrooms: 1, roof: 1 }, "Sue", 1), ink: [st("s1"), st("s2")], photos: { kitchen: [ph("p1"), ph("p2")] } });
const mk = (b, by, at, text, rest = {}) => ({ ...JSON.parse(J(b)), text: { ...b.text, ...text }, who: { ...b.who, ...W(text, by, at) }, by, ...rest });
let m = mk(base, "Sue", 5, { bedrooms: "4", style: "Bungalow" }), t = mk(base, "Kinnaly", 6, { furnace: "2019" }), r = merge3(base, m, t);
assert.deepEqual(r.text, { bedrooms: "4", roof: "2015", style: "Bungalow", furnace: "2019" }); assert.equal(J(r.asks), "{}"); assert.equal(r.who.furnace[0], "Kinnaly"); assert.equal(r.who.style[0], "Sue"); ok("different boxes combine, each with its author");
r = merge3(base, mk(base, "Sue", 5, { roof: "2017" }), mk(base, "Kinnaly", 6, { roof: "2018" })); assert.deepEqual(r.asks.roof.list.map(x => [x.v, x.by]), [["2017", "Sue"], ["2018", "Kinnaly"]]); ok("same box: both answers kept, with names");
r = merge3(base, mk(base, "Sue", 5, { roof: "2017" }), mk(base, "Kinnaly", 6, { roof: "2017" })); assert.equal(J(r.asks), "{}"); assert.equal(r.text.roof, "2017"); ok("same box, same answer: no question");
r = merge3(base, mk(base, "Sue", 5, { roof: "" }), base); assert(!r.text.roof); r = merge3(base, mk(base, "Sue", 5, { roof: "" }), mk(base, "Kinnaly", 6, { roof: "2018" })); assert.deepEqual(r.asks.roof.list.map(x => x.v), ["", "2018"]); ok("cleared by one: cleared; cleared by one and changed by the other: asks");
let open = merge3(base, mk(base, "Sue", 5, { roof: "2017" }), mk(base, "Kinnaly", 6, { roof: "2018" })); let picked = mk({ ...open, asks: {} }, "Kinnaly", 6, { roof: "2017" }); r = merge3(open, mk(open, "Sue", 9, { style: "x" }), picked); assert.equal(J(r.asks), "{}"); assert.equal(r.text.roof, "2017"); assert.equal(r.text.style, "x"); ok("one person picks: the question is gone for both");
r = merge3(open, mk(open, "Sue", 9, { style: "x" }), mk(open, "Kinnaly", 9, { baths: "2" })); assert(r.asks.roof); ok("nobody picked yet: the question stays");
r = merge3(base, mk(base, "Sue", 5, { "survey-yes": "x" }), mk(base, "Kinnaly", 6, { "survey-no": "x" })); assert.equal(r.asks["survey-yes"].pair, "survey-no"); assert.deepEqual(r.asks["survey-yes"].list.map(x => [x.v, x.by]), [["Yes", "Sue"], ["No", "Kinnaly"]]); ok("one ticked Yes, the other No: asks");
r = merge3(base, { ...base, ink: [st("s1"), st("s9")] }, { ...base, ink: [st("s1"), st("s2"), st("k1", "f1", "Kinnaly")] }); assert.deepEqual(r.ink.map(x => x.id).sort(), ["k1", "s1", "s9"]); ok("handwriting: both kept, erased stays erased");
r = merge3(base, { ...base, photos: { kitchen: [ph("p2"), ph("p1"), ph("m1")] } }, { ...base, photos: { kitchen: [ph("p1"), ph("p2"), ph("t1")], yard: [ph("t2")] } }); assert.deepEqual(r.photos.kitchen.map(p => p.id), ["p2", "p1", "m1", "t1"]); assert.equal(r.photos.yard.length, 1); r = merge3(base, { ...base, photos: { kitchen: [ph("p1")] } }, base); assert.deepEqual(r.photos.kitchen.map(p => p.id), ["p1"]); ok("photos: both kept, removed stays removed, chosen main photo kept");
const rb = F({ rooms: 1, text: { "room-1-name": "Den" }, photos: { "room-1": [ph("d")] }, ink: [st("r", "room-1")] });
m = mk(rb, "Sue", 5, { "room-2-name": "Garage" }, { rooms: 2, ink: [st("r", "room-1"), st("g", "room-2")], photos: { "room-1": [ph("d")], "room-2": [ph("gp")] } }); t = mk(rb, "Kinnaly", 6, { "room-2-name": "Sunroom", "room-3-name": "Storage" }, { rooms: 3, photos: { "room-1": [ph("d")], "room-2": [ph("sp")] } });
r = merge3(rb, m, t); assert.equal(r.rooms, 4); assert.deepEqual([1, 2, 3, 4].map(n => r.text[`room-${n}-name`]), ["Den", "Sunroom", "Storage", "Garage"]); assert.equal(r.ink.find(x => x.id === "g").at, "room-4"); assert.equal(r.photos["room-4"][0].id, "gp"); assert.equal(r.photos["room-2"][0].id, "sp"); assert.equal(J(r.asks), "{}"); ok("both added rooms: all rooms kept, each with its own notes, writing and photos");
const gone = F({ rooms: 0 }); r = merge3(rb, gone, rb); assert.equal(r.rooms, 0); assert(!r.text["room-1-name"] && !r.photos["room-1"] && !r.ink.length); r = merge3(rb, gone, mk(rb, "Kinnaly", 6, { "room-1-notes": "New shelves" })); assert.equal(r.rooms, 1); assert.equal(r.text["room-1-notes"], "New shelves"); assert.equal(r.text["room-1-name"], "Den"); assert.equal(r.photos["room-1"].length, 1); assert.equal(r.ink.length, 1); ok("one removed a room the other was using: it stays");
r = merge3(null, m, t); assert(r.text["room-1-name"]); r = merge3(base, { ...base, name: "1 A Street" }, { ...base }); assert.equal(r.name, "1 A Street"); ok("no earlier version to compare with; corrected address");
// random: whatever either person added or changed must be findable afterwards, and both sides must agree
let seed = 7; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n; let id = 0;
function edit(f, by) {
  f = JSON.parse(J(f)); f.by = by; const added = { v: [], ink: [], ph: [] };
  for (let i = rnd(8); i >= 0; i--) {
    const k = rnd(7);
    if (k === 0) { f.rooms++; f.text[`room-${f.rooms}-name`] = "R" + ++id; f.who[`room-${f.rooms}-name`] = [by, ++id]; }
    else if (k <= 2) { const fid = rnd(3) || !f.rooms ? "q" + rnd(6) : `room-${1 + rnd(f.rooms)}-notes`; f.text[fid] = "v" + ++id; f.who[fid] = [by, id]; delete f.asks[fid]; }
    else if (k === 3) f.ink.push(st("i" + ++id, f.rooms && rnd(2) ? `room-${1 + rnd(f.rooms)}` : "f" + rnd(3), by));
    else if (k === 4) { const s = f.rooms && rnd(2) ? `room-${1 + rnd(f.rooms)}` : "kitchen"; (f.photos[s] = f.photos[s] || []).push(ph("x" + ++id)); }
    else if (k === 5 && f.ink.length) f.ink.splice(rnd(f.ink.length), 1);
    else if (k === 6 && f.rooms && !rnd(3)) { const n = f.rooms; for (const o of [f.text, f.who, f.asks, f.photos]) for (const x of Object.keys(o)) if (x === `room-${n}` || x.startsWith(`room-${n}-`)) delete o[x]; f.ink = f.ink.filter(s => s.at !== `room-${n}`); f.rooms--; }
  }
  return f;
}
const vals = f => new Set([...Object.values(f.text), ...Object.values(f.asks).flatMap(x => x.list.map(y => y.v))].filter(Boolean)), inks = f => new Set(f.ink.map(s => s.id)), phs = f => new Set(Object.values(f.photos).flat().map(p => p.id));
for (let i = 0; i < 30000; i++) {
  const B = edit(edit(F(), "Sue"), "Kinnaly"), M = edit(B, "Sue"), T = edit(B, "Kinnaly"), R = merge3(B, M, T), R2 = merge3(B, T, M);
  for (const f of [M, T]) { for (const [g, n] of [[vals, "answer"], [inks, "stroke"], [phs, "photo"]]) { const was = g(B), now = g(R); for (const v of g(f)) if (!was.has(v)) assert(now.has(v), `lost ${n} ${v}\n${J(B)}\n${J(M)}\n${J(T)}\n${J(R)}`); } }
  assert.deepEqual([...vals(R)].sort(), [...vals(R2)].sort()); assert.deepEqual([...inks(R)].sort(), [...inks(R2)].sort()); assert.deepEqual([...phs(R)].sort(), [...phs(R2)].sort()); assert.equal(R.rooms, R2.rooms);
  for (const k of [...Object.keys(R.text), ...Object.keys(R.photos), ...R.ink.map(s => s.at)]) { const n = /^room-(\d+)/.exec(k); if (n) assert(+n[1] <= R.rooms, `${k} beyond ${R.rooms}`); }
  assert.equal(new Set(R.ink.map(s => s.id)).size, R.ink.length); const same = merge3(B, B, T); assert.deepEqual([...vals(same)].sort(), [...vals(T)].sort()); assert.equal(same.rooms, T.rooms);
}
ok("30,000 random two-person edits: nothing added was lost, and both devices reach the same form"); console.log("all passed");
