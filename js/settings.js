/* Company settings, USD → BDT rate, targets and the Bangladesh working calendar */

/* Bangladesh holidays. Dates marked "approx." follow the moon or the official gazette: check and edit them. */
const DEFAULT_HOLIDAYS = [
  { from: "2026-12-16", to: "", name: "Victory Day" },
  { from: "2026-12-25", to: "", name: "Christmas Day" },
  { from: "2027-02-21", to: "", name: "Shaheed Day and International Mother Language Day" },
  { from: "2027-03-08", to: "2027-03-14", name: "Eid-ul-Fitr leave (approx.)" },
  { from: "2027-03-26", to: "", name: "Independence Day" },
  { from: "2027-04-14", to: "", name: "Pohela Boishakh" },
  { from: "2027-05-01", to: "", name: "May Day" },
  { from: "2027-05-14", to: "2027-05-20", name: "Eid-ul-Adha leave (approx.)" },
  { from: "2027-06-15", to: "", name: "Ashura (approx.)" },
  { from: "2027-08-15", to: "", name: "Eid-e-Miladunnabi (approx.)" },
  { from: "2027-10-09", to: "", name: "Durga Puja, Bijoya Dashami (approx.)" },
  { from: "2027-12-16", to: "", name: "Victory Day" },
  { from: "2027-12-25", to: "", name: "Christmas Day" }
];
const defaultSettings = () => ({
  company: { name: "Merchandiser", address: "", phone: "", email: "" },
  rate: 122, rateDate: iso(TODAY),
  targetMargin: 8, sampleReplyDays: 10,
  tnaWorkdays: true,                    // T&A counts working days (skips weekly holiday and holidays)
  weeklyOff: "5",                       // JavaScript day numbers: 5 = Friday, 6 = Saturday
  holidays: DEFAULT_HOLIDAYS.map(h => ({ ...h }))
});

const Settings = {
  get() {
    if (!Store.d.settings) Store.d.settings = defaultSettings();
    const s = Store.d.settings, d = defaultSettings();
    Object.keys(d).forEach(k => { if (s[k] === undefined) s[k] = d[k]; });
    return s;
  },
  rate() { return +this.get().rate || 0; },
  margin() { return +this.get().targetMargin || 0; }
};

/* Taka, written the Bangladesh way: ৳12,34,567 · ৳4.5 lakh · ৳1.25 crore */
const bdt = usd => "৳" + Math.round((+usd || 0) * Settings.rate()).toLocaleString("en-IN");
const bdtShort = usd => {
  const t = (+usd || 0) * Settings.rate(), a = Math.abs(t);
  return a >= 1e7 ? `৳${(t / 1e7).toFixed(2)} crore` : a >= 1e5 ? `৳${(t / 1e5).toFixed(1)} lakh` : "৳" + Math.round(t).toLocaleString("en-IN");
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/* Working calendar: weekly holiday + holiday list */
const Cal = {
  offDays() { return String(Settings.get().weeklyOff || "").split(",").filter(Boolean).map(Number); },
  holidayOn(s) { return (Settings.get().holidays || []).find(h => h.from && s >= h.from && s <= (h.to || h.from)); },
  isWorkday(s) { const d = parseD(s); return !!d && !this.offDays().includes(d.getDay()) && !this.holidayOn(s); },
  /* Move n working days from a date (n < 0 goes back). With n = 0 a holiday moves back to the last working day. */
  addWorkdays(s, n) {
    if (!s) return "";
    let d = s, left = Math.abs(n), step = n < 0 ? -1 : 1;
    if (n === 0) { for (let i = 0; i < 60 && !this.isWorkday(d); i++) d = addDays(d, -1); return d; }
    for (let i = 0; i < 2000 && left > 0; i++) { d = addDays(d, step); if (this.isWorkday(d)) left--; }
    return d;
  },
  /* Working days from a to b: positive when b is later, negative when b is earlier */
  workdaysBetween(a, b) {
    if (!a || !b || a === b) return 0;
    const step = b > a ? 1 : -1;
    let n = 0, d = a;
    for (let i = 0; i < 2000 && d !== b; i++) { d = addDays(d, step); if (step > 0 ? this.isWorkday(d) : this.isWorkday(addDays(d, 1))) n++; }
    return step * n;
  },
  /* Why a date is not a working day: holiday name or weekday */
  offReason(s) { const h = this.holidayOn(s), d = parseD(s); return h ? h.name : d ? WEEKDAYS[d.getDay()] : ""; },
  /* working days from today up to a date (not counting today) */
  workdaysUntil(s) {
    let n = 0, d = iso(TODAY);
    for (let i = 0; i < 400 && d < s; i++) { d = addDays(d, 1); if (this.isWorkday(d)) n++; }
    return n;
  },
  upcoming(n = 8) {
    const t = iso(TODAY);
    return (Settings.get().holidays || []).filter(h => h.from && (h.to || h.from) >= t).sort((a, b) => a.from.localeCompare(b.from)).slice(0, n);
  },
  daysOf(h) { return h.to && h.to > h.from ? Math.round((parseD(h.to) - parseD(h.from)) / 864e5) + 1 : 1; }
};
