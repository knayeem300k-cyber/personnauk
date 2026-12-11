/* Settings – company, currency, targets and working calendar */

const SETTING_FORMS = {
  company: { title: "Company", fields: [
    { k: "name", l: "Company name (shown in the sidebar and on PDFs)", req: 1, full: 1 }, { k: "address", l: "Address", t: "textarea", full: 1 },
    { k: "phone", l: "Phone", t: "tel" }, { k: "email", l: "Email", t: "email" }
  ], read: s => s.company, write: (s, v) => { s.company = v; } },
  currency: { title: "Currency", fields: [
    { k: "rate", l: "Taka for 1 US dollar (৳ per $1)", t: "number", req: 1 }, { k: "rateDate", l: "Rate updated on", t: "date" }
  ], read: s => ({ rate: s.rate, rateDate: s.rateDate }), write: (s, v) => { s.rate = v.rate; s.rateDate = v.rateDate || iso(TODAY); } },
  targets: { title: "Targets", fields: [
    { k: "targetMargin", l: "Target profit margin (%)", t: "number", req: 1 }, { k: "sampleReplyDays", l: "Days the buyer has to reply on a sample", t: "number", req: 1 }
  ], read: s => ({ targetMargin: s.targetMargin, sampleReplyDays: s.sampleReplyDays }), write: (s, v) => { s.targetMargin = v.targetMargin; s.sampleReplyDays = v.sampleReplyDays; } },
  calendar: { title: "Working calendar", fields: [
    { k: "weeklyOff", l: "Weekly holiday", t: "select", o: [["5", "Friday"], ["5,6", "Friday and Saturday"], ["6", "Saturday"], ["0", "Sunday"], ["", "No weekly holiday"]] },
    { k: "tnaWorkdays", l: "T&A counts", t: "select", o: [["yes", "Working days (skip weekly holiday and holidays)"], ["no", "Calendar days"]] },
    { k: "holidays", l: "Holidays (one row per holiday; give an end date for leave of several days)", t: "list", item: "Holiday", add: "Add holiday",
      cols: [["from", "Date", "date"], ["to", "End date (several days)", "date"], ["name", "Holiday name"]] }
  ], read: s => ({ weeklyOff: s.weeklyOff, tnaWorkdays: s.tnaWorkdays === false ? "no" : "yes", holidays: s.holidays }), write: (s, v) => { s.weeklyOff = v.weeklyOff; s.tnaWorkdays = v.tnaWorkdays !== "no"; s.holidays = v.holidays.filter(h => h.from).sort((a, b) => a.from.localeCompare(b.from)); } }
};

Actions.settingsEdit = el => {
  const f = SETTING_FORMS[el.dataset.s], s = Settings.get();
  Form.open({
    title: f.title, fields: f.fields, values: f.read(s), saved: f.title + " saved",
    onSave: v => {
      if (v.rate !== undefined && !(+v.rate > 0)) return "Enter the taka rate, for example 122.";
      if (v.targetMargin !== undefined && (+v.targetMargin < 0 || +v.targetMargin > 100)) return "Target margin must be between 0 and 100.";
      if (v.holidays && v.holidays.some(h => h.to && h.from && h.to < h.from)) return "An end date is before its start date.";
      f.write(s, v); Store.save();
    }
  });
};
Actions.settingsResetHolidays = () => {
  if (!confirm("Replace the holiday list with the default Bangladesh holidays?")) return;
  Settings.get().holidays = DEFAULT_HOLIDAYS.map(h => ({ ...h })); Store.save(); App.render(); toast("Default holidays loaded");
};

Pages.add({
  id: "settings", title: "Settings", sub: "Company, currency, targets and the Bangladesh working calendar", filter: false,
  render() {
    const s = Settings.get(), c = s.company || {};
    const kv = rows => `<div class="res bp">${rows.map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v === "" || v == null ? "–" : v)}</b>`).join("")}</div>`;
    const edit = (k, l = "Edit") => `<div class="card-foot"><button class="btn sm" data-act="settingsEdit" data-s="${k}">${l}</button></div>`;
    const off = Cal.offDays(), next30 = Cal.workdaysUntil(addDays(iso(TODAY), 30));
    const up = Cal.upcoming(10);

    return `<div class="g2 even">${
      Card("Company", kv([["Name", c.name], ["Address", c.address], ["Phone", c.phone], ["Email", c.email]]) + edit("company"))
    }${
      Card("Currency", kv([["$1 =", "৳" + Settings.rate().toLocaleString("en-IN")], ["Rate updated", fmtL(s.rateDate) + (daysFrom(s.rateDate) < -30 ? " · over a month old" : "")], ["Example: $4.20 per piece", bdt(4.2)], ["Example: $100,000 order", bdtShort(100000)]])
        + `<p class="note mute">Used to show taka next to dollar amounts, written in lakh and crore.</p>` + edit("currency", "Update rate"))
    }</div><div class="g2 even">${
      Card("Targets", kv([["Target profit margin", s.targetMargin + "%"], ["Buyer reply on samples", s.sampleReplyDays + " days"]])
        + `<p class="note mute">The margin target colours the margins in Costing. New samples get a reply due date this many days after they are sent.</p>` + edit("targets"))
    }${
      Card("Working days", kv([["Weekly holiday", off.length ? off.map(d => WEEKDAYS[d]).join(" and ") : "None"], ["Holidays in the list", String((s.holidays || []).length)], ["Working days in the next 30 days", String(next30)], ["Today", Cal.isWorkday(iso(TODAY)) ? "Working day" : "Holiday"], ["T&A counts", s.tnaWorkdays === false ? "Calendar days" : "Working days"]])
        + `<p class="note mute">Every order's T&A calendar counts back from the delivery date using these working days.</p>` + edit("calendar", "Edit calendar"))
    }</div>` + TB("Upcoming holidays", ["Date", "Holiday", "Days", "When"], up.map(h => ({
        cells: [h.to && h.to > h.from ? `${fmtD(h.from)} – ${fmtD(h.to)}` : fmtD(h.from), { html: `${esc(h.name)}${/approx/i.test(h.name) ? ' <span class="chip c-w">check date</span>' : ""}` }, Cal.daysOf(h), relDays(daysFrom(h.from)) || "today"],
        act: { act: "settingsEdit", s: "calendar" }
      })), { empty: "No upcoming holidays. Click Edit calendar to add them.", tools: `<button class="btn sm g" data-act="settingsResetHolidays">Load default BD holidays</button>` })
      + `<p class="note mute">Eid, Puja and other dates marked “check date” depend on the moon or the government gazette. Confirm them when they are announced and edit the list.</p>`;
  }
});
