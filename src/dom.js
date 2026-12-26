class Markup {
  constructor(text) { this.text = text; }
  toString() { return this.text; }
}

const print = (v) => {
  if (v instanceof Markup) return v.text;
  if (Array.isArray(v)) return v.map(print).join('');
  if (v == null || v === false) return '';
  return String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt()};`);
};

/** 差し込む値は必ずエスケープする。html`` どうしの入れ子だけは HTML のまま通す */
export const html = (parts, ...values) => new Markup(parts.map((p, i) => p + (i < values.length ? print(values[i]) : '')).join(''));
