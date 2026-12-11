/* Order colour/size breakdown and the packing list worked out from it (cartons, weights, CBM) */

const bdTotal = b => b ? sum(b.rows || [], r => sum(b.sizes || [], s => r.qty && r.qty[s])) : 0;
const bdRowTotal = (b, r) => sum(b.sizes || [], s => r.qty && r.qty[s]);
const bdSizeTotal = (b, s) => sum(b.rows || [], r => r.qty && r.qty[s]);

/* "S:1, M:2, L:2" → { S: 1, M: 2, L: 2 } (only sizes of the order) */
function parseRatio(txt, sizes) {
  const out = {};
  String(txt || "").split(/[,;]/).forEach(p => {
    const m = p.trim().match(/^(.+?)\s*[:=x×]\s*(\d+)$/i);
    if (!m) return;
    const size = sizes.find(s => s.toLowerCase() === m[1].trim().toLowerCase());
    if (size && +m[2] > 0) out[size] = +m[2];
  });
  return out;
}

/* Approximate usable space in a container (cubic metres) */
const CONTAINERS = [["20 ft", 28], ["40 ft", 58], ["40 ft high cube", 68]];
function containerFor(cbm) {
  if (!cbm) return "–";
  const fit = CONTAINERS.find(c => cbm <= c[1]);
  if (fit) return `${fit[0]} (about ${Math.round(cbm / fit[1] * 100)}% full)`;
  const n = Math.ceil(cbm / 68);
  return `${n} × 40 ft high cube`;
}

/* Build the packing list. Solid: one colour and one size per carton. Ratio: one colour, a set of sizes per carton;
   pieces left over after the full sets are packed solid. */
function packPlan(o) {
  const b = o.breakdown, p = o.packing;
  if (!b || !p || !bdTotal(b)) return null;
  const cbm1 = (+p.l || 0) * (+p.w || 0) * (+p.h || 0) / 1e6, pw = +p.pcWeight || 0, cw = +p.ctnWeight || 0;
  const rows = [];
  let no = +p.startNo || 1;
  const add = (color, size, pcs, ctns) => {
    if (!(ctns > 0) || !(pcs > 0)) return;
    rows.push({ from: no, to: no + ctns - 1, color, size, pcs, ctns, total: pcs * ctns, nw: pcs * pw, gw: pcs * pw + cw, cbm: cbm1 });
    no += ctns;
  };
  const solid = (color, size, qty, per) => {
    const full = Math.floor(qty / per), rest = qty - full * per;
    add(color, size, per, full);
    add(color, size, rest, 1);
  };
  const ratio = p.method === "ratio" ? parseRatio(p.ratio, b.sizes) : null;
  const setPcs = ratio ? sum(Object.values(ratio), n => n) : 0;
  /* a ratio carton holds as many full sets as fit in "pieces per carton" (24 pcs with S1 M2 L2 XL1 = 4 sets) */
  const setsPerCtn = setPcs ? Math.max(1, Math.floor((+p.pcs || setPcs) / setPcs)) : 1;
  const label = k => ratio ? Object.entries(ratio).map(([s, n]) => `${s}×${n * k}`).join(" ") : "";
  (b.rows || []).forEach(r => {
    if (ratio && setPcs) {
      const sets = Math.min(...Object.entries(ratio).map(([s, n]) => Math.floor((+r.qty[s] || 0) / n)));
      const fullCtns = Math.floor(sets / setsPerCtn), restSets = sets - fullCtns * setsPerCtn;
      add(r.color, label(setsPerCtn), setPcs * setsPerCtn, fullCtns);
      add(r.color, label(restSets), setPcs * restSets, restSets ? 1 : 0);
      b.sizes.forEach(s => { const left = (+r.qty[s] || 0) - (ratio[s] || 0) * sets; if (left > 0) solid(r.color, s, left, Math.max(1, +p.pcs || setPcs)); });
    } else {
      b.sizes.forEach(s => { const q = +r.qty[s] || 0; if (q > 0) solid(r.color, s, q, Math.max(1, +p.pcs || 1)); });
    }
  });
  const t = { ctns: sum(rows, x => x.ctns), pcs: sum(rows, x => x.total), nw: sum(rows, x => x.nw * x.ctns), gw: sum(rows, x => x.gw * x.ctns), cbm: sum(rows, x => x.cbm * x.ctns) };
  return { rows, t, cbm1, ratio, setPcs, setsPerCtn };
}

/* ---------- breakdown editor ---------- */
function bdEditor(id) {
  const o = Store.get("orders", id);
  if (!o) return;
  const b = o.breakdown && o.breakdown.sizes ? o.breakdown : { sizes: ["S", "M", "L", "XL"], rows: [{ color: "", qty: {} }] };
  UI.bd = { id, sizes: b.sizes.slice(), rows: (b.rows || []).map(r => ({ color: r.color, qty: { ...r.qty } })) };
  if (!UI.bd.rows.length) UI.bd.rows.push({ color: "", qty: {} });
  bdOpen();
}
function bdOpen(focusLast) {
  const b = UI.bd, o = Store.get("orders", b.id);
  View.open({
    title: "Colour and size breakdown",
    head: `<div class="vh"><div><h2>Colour and size breakdown, ${esc(o.id)}</h2><p class="mute">${esc(o.buyer)} · ${esc(o.style)} · PO quantity ${num(o.qty)} pcs</p></div></div>`,
    body: `<div class="bd-sizes"><label class="fd"><span>Sizes, separated by commas</span><input id="bdSizes" value="${esc(b.sizes.join(", "))}" spellcheck="false"></label><button type="button" class="btn sm g" data-act="bdSizes">Update sizes</button></div>
      <div class="tw"><table class="bdg"><thead><tr><th>Colour</th>${b.sizes.map(s => `<th>${esc(s)}</th>`).join("")}<th>Total</th><th></th></tr></thead>
      <tbody>${b.rows.map((r, i) => `<tr><td><input data-f="color" value="${esc(r.color || "")}" placeholder="Colour" aria-label="Colour"></td>${b.sizes.map(s => `<td><input type="number" min="0" step="1" data-act="bdLive" data-s="${esc(s)}" value="${esc(r.qty[s] ?? "")}" aria-label="${esc(s)}"></td>`).join("")}<td class="bd-rt">0</td><td><button type="button" class="x" data-act="bdDel" data-i="${i}" aria-label="Remove colour">×</button></td></tr>`).join("")}</tbody>
      <tfoot><tr><td>Total</td>${b.sizes.map(s => `<td class="bd-st" data-s="${esc(s)}">0</td>`).join("")}<td class="bd-gt">0</td><td></td></tr></tfoot></table></div>
      <div class="card-foot"><button type="button" class="btn sm g" data-act="bdAdd">+ Add colour</button></div>
      <p class="note" id="bdSum"></p><p class="err" id="bdErr" hidden></p>`,
    buttons: [{ l: "Cancel", a: { act: "formClose" }, g: 1 }, { l: "Save breakdown", a: { act: "bdSave" } }]
  });
  bdLiveTotals();
  const rows = document.querySelectorAll(".bdg tbody tr");
  if (focusLast && rows.length) rows[rows.length - 1].querySelector("input").focus();
}
function bdRead() {
  const b = UI.bd;
  b.rows = [...document.querySelectorAll(".bdg tbody tr")].map(tr => {
    const qty = {};
    tr.querySelectorAll("input[data-s]").forEach(i => { if (i.value !== "") qty[i.dataset.s] = Math.max(0, Math.round(+i.value || 0)); });
    return { color: tr.querySelector('input[data-f="color"]').value.trim(), qty };
  });
}
function bdLiveTotals() {
  const b = UI.bd, o = Store.get("orders", b.id);
  if (!document.querySelector(".bdg")) return;
  bdRead();
  document.querySelectorAll(".bdg tbody tr").forEach((tr, i) => { tr.querySelector(".bd-rt").textContent = num(bdRowTotal(b, b.rows[i])); });
  document.querySelectorAll(".bdg .bd-st").forEach(td => { td.textContent = num(bdSizeTotal(b, td.dataset.s)); });
  const tot = bdTotal(b), diff = tot - (+o.qty || 0);
  document.querySelector(".bdg .bd-gt").textContent = num(tot);
  const el = document.getElementById("bdSum");
  el.className = "note " + (diff === 0 ? "gd" : "wn");
  el.textContent = diff === 0 ? `Matches the PO quantity of ${num(o.qty)} pcs.` : `${num(Math.abs(diff))} pcs ${diff > 0 ? "more" : "less"} than the PO quantity of ${num(o.qty)} (${(diff / (+o.qty || 1) * 100).toFixed(1)}%).`;
}
Actions.bdEdit = el => bdEditor(el.dataset.id);
Actions.bdLive = () => bdLiveTotals();
Actions.bdAdd = () => { bdRead(); UI.bd.rows.push({ color: "", qty: {} }); bdOpen(true); };
Actions.bdDel = el => { bdRead(); UI.bd.rows.splice(+el.dataset.i, 1); if (!UI.bd.rows.length) UI.bd.rows.push({ color: "", qty: {} }); bdOpen(); };
Actions.bdSizes = () => {
  bdRead();
  const sizes = [...new Set(document.getElementById("bdSizes").value.split(",").map(s => s.trim()).filter(Boolean))];
  if (!sizes.length) return toast("Add at least one size.");
  UI.bd.sizes = sizes; bdOpen();
};
Actions.bdSave = () => {
  bdRead();
  const b = UI.bd, err = document.getElementById("bdErr"), show = m => { err.textContent = m; err.hidden = false; };
  const rows = b.rows.filter(r => r.color || bdRowTotal(b, r));
  if (rows.some(r => !r.color)) return show("Every row with quantities needs a colour name.");
  const names = rows.map(r => r.color.toLowerCase());
  if (new Set(names).size !== names.length) return show("The same colour is listed twice.");
  const o = Store.get("orders", b.id);
  o.breakdown = { sizes: b.sizes, rows: rows.map(r => ({ color: r.color, qty: Object.fromEntries(b.sizes.filter(s => r.qty[s]).map(s => [s, r.qty[s]])) })) };
  logWork(`Updated colour and size breakdown`, o.id);
  Logic.sync(); Form.close(); App.render(); toast("Breakdown saved");
};

/* ---------- packing set-up ---------- */
Actions.packEdit = el => {
  const o = Store.get("orders", el.dataset.id);
  if (!o) return;
  const p = o.packing || { method: "solid", pcs: 12, ratio: "", l: 60, w: 40, h: 30, pcWeight: 0.25, ctnWeight: 0.9, startNo: 1 };
  Form.open({
    title: `Packing, ${o.id}`, values: p, saved: "Packing saved",
    fields: [
      { k: "method", l: "Packing method", t: "select", o: [["solid", "Solid: one colour, one size per carton"], ["ratio", "Ratio pack: one colour, mixed sizes per carton"]], full: 1 },
      { k: "pcs", l: "Pieces per carton (ratio pack: a multiple of one set, e.g. 24 = 4 sets of 6)", t: "number", req: 1 },
      { k: "ratio", l: `Size ratio per carton for ratio pack, e.g. ${(o.breakdown ? o.breakdown.sizes : ["S", "M", "L"]).slice(0, 4).map((s, i) => `${s}:${i === 1 || i === 2 ? 2 : 1}`).join(", ")}` },
      { k: "l", l: "Carton length (cm)", t: "number", req: 1 }, { k: "w", l: "Carton width (cm)", t: "number", req: 1 }, { k: "h", l: "Carton height (cm)", t: "number", req: 1 },
      { k: "pcWeight", l: "Net weight per piece (kg)", t: "number", req: 1 }, { k: "ctnWeight", l: "Empty carton weight (kg)", t: "number", d: 0 },
      { k: "startNo", l: "First carton number", t: "number", d: 1 }
    ],
    onSave: v => {
      if (!(v.pcs >= 1)) return "Pieces per carton must be at least 1.";
      if (v.method === "ratio" && !Object.keys(parseRatio(v.ratio, o.breakdown ? o.breakdown.sizes : [])).length) return "Write the ratio with the order's sizes, for example S:1, M:2, L:2.";
      o.packing = { ...v, startNo: v.startNo || 1 };
      logWork("Updated packing set-up", o.id);
      Logic.sync();
    }
  });
};

/* ---------- export ---------- */
function packSpec(o) {
  const pl = packPlan(o), b = o.breakdown, kg = n => +(+n).toFixed(2);
  return {
    file: `packing-list-${o.id}`, title: `Packing list, PO ${o.id}`, note: `${o.buyer} · ${o.style} ${o.product || ""} · ${num(pl.t.ctns)} cartons · ${num(pl.t.pcs)} pcs · ${pl.t.cbm.toFixed(2)} CBM`,
    sheets: [
      { name: "Packing list", cols: [{ h: "Carton no.", w: 12 }, { h: "Colour", w: 14 }, { h: "Size", w: 16 }, { h: "Pcs / carton", w: 11, f: "int" }, { h: "Cartons", w: 9, f: "int" }, { h: "Total pcs", w: 10, f: "int" }, { h: "NW / carton (kg)", w: 14 }, { h: "GW / carton (kg)", w: 14 }, { h: "Total NW (kg)", w: 13 }, { h: "Total GW (kg)", w: 13 }, { h: "CBM", w: 9 }],
        rows: [...pl.rows.map(r => [r.from === r.to ? String(r.from) : `${r.from}–${r.to}`, r.color, r.size, r.pcs, r.ctns, r.total, kg(r.nw), kg(r.gw), kg(r.nw * r.ctns), kg(r.gw * r.ctns), +(r.cbm * r.ctns).toFixed(3)]),
          ["TOTAL", "", "", "", pl.t.ctns, pl.t.pcs, "", "", kg(pl.t.nw), kg(pl.t.gw), +pl.t.cbm.toFixed(3)]] },
      { name: "Breakdown", cols: [{ h: "Colour", w: 16 }, ...b.sizes.map(s => ({ h: s, w: 8, f: "int" })), { h: "Total", w: 10, f: "int" }],
        rows: [...b.rows.map(r => [r.color, ...b.sizes.map(s => +r.qty[s] || 0), bdRowTotal(b, r)]), ["TOTAL", ...b.sizes.map(s => bdSizeTotal(b, s)), bdTotal(b)]] }
    ]
  };
}
Actions.plXlsx = el => { const o = Store.get("orders", el.dataset.id); if (o && packPlan(o)) Exporter.xlsx(packSpec(o)); };
Actions.plPdf = el => { const o = Store.get("orders", el.dataset.id); if (o && packPlan(o)) Exporter.pdf(packSpec(o)); };

/* ---------- cards for the order file ---------- */
function breakdownCards(o) {
  const b = o.breakdown, tot = bdTotal(b), diff = tot - (+o.qty || 0), pl = packPlan(o), p = o.packing;
  const bdBody = tot ? `<div class="tw"><table class="bdt"><thead><tr><th>Colour</th>${b.sizes.map(s => `<th>${esc(s)}</th>`).join("")}<th>Total</th></tr></thead><tbody>${b.rows.map(r => `<tr><td>${esc(r.color)}</td>${b.sizes.map(s => `<td>${r.qty[s] ? num(r.qty[s]) : "–"}</td>`).join("")}<td><b>${num(bdRowTotal(b, r))}</b></td></tr>`).join("")}<tr class="tot"><td>Total</td>${b.sizes.map(s => `<td>${num(bdSizeTotal(b, s))}</td>`).join("")}<td><b>${num(tot)}</b></td></tr></tbody></table></div>
      <p class="note ${diff === 0 ? "gd" : "wn"}">${diff === 0 ? `Matches the PO quantity of ${num(o.qty)} pcs.` : `${num(Math.abs(diff))} pcs ${diff > 0 ? "more" : "less"} than the PO quantity of ${num(o.qty)} (${(diff / (+o.qty || 1) * 100).toFixed(1)}%). Check the buyer's allowed tolerance.`}</p>`
    : `<p class="empty">No breakdown yet. Add the colours and sizes from the PO.</p>`;
  const bdCard = Card("Colour and size breakdown", bdBody + `<div class="card-foot"><button class="btn sm" data-act="bdEdit" data-id="${esc(o.id)}">${tot ? "Edit breakdown" : "Add breakdown"}</button></div>`);
  const packBody = !tot ? `<p class="empty">Add the colour and size breakdown first.</p>`
    : !p ? `<p class="empty">Set the carton size, pieces per carton and weights to build the packing list.</p>`
    : `<div class="res bp"><span>Method</span><b>${p.method === "ratio" ? `Ratio pack (${esc(p.ratio)}), ${pl.setsPerCtn} set${pl.setsPerCtn > 1 ? "s" : ""} = ${num(pl.setPcs * pl.setsPerCtn)} pcs per carton` : `Solid, ${num(p.pcs)} pcs per carton`}</b><span>Carton</span><b>${esc(`${p.l} × ${p.w} × ${p.h} cm`)} · ${pl.cbm1.toFixed(3)} CBM</b><span>Cartons</span><b>${num(pl.t.ctns)}</b><span>Pieces</span><b>${num(pl.t.pcs)}</b><span>Net weight</span><b>${num(Math.round(pl.t.nw))} kg</b><span>Gross weight</span><b>${num(Math.round(pl.t.gw))} kg</b><span>Volume</span><b>${pl.t.cbm.toFixed(2)} CBM</b><span>Container (approx.)</span><b>${esc(containerFor(pl.t.cbm))}</b></div>`;
  const packCard = Card("Packing list", packBody + (tot ? `<div class="card-foot"><button class="btn sm${p ? " g" : ""}" data-act="packEdit" data-id="${esc(o.id)}">${p ? "Edit packing" : "Set up packing"}</button>${pl ? `<button class="btn sm" data-act="plXlsx" data-id="${esc(o.id)}">Excel</button><button class="btn sm g" data-act="plPdf" data-id="${esc(o.id)}">PDF</button>` : ""}</div>` : ""));
  const table = pl ? TB(`Cartons, PO ${o.id}`, ["Carton no.", "Colour", "Size", "Pcs / carton", "Cartons", "Total pcs", "NW / ctn", "GW / ctn", "CBM"],
    pl.rows.map(r => [r.from === r.to ? String(r.from) : `${r.from}–${r.to}`, r.color, r.size, num(r.pcs), num(r.ctns), num(r.total), r.nw.toFixed(2) + " kg", r.gw.toFixed(2) + " kg", (r.cbm * r.ctns).toFixed(2)]),
    { scroll: 1, tools: `<small class="mute">${num(pl.t.ctns)} cartons · ${num(pl.t.pcs)} pcs</small>` }) : "";
  return `<div class="g2 even">${bdCard}${packCard}</div>${table}`;
}
