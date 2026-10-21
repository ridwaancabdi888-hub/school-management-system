// Minimal CSV writer for report/export use, with no external dependency.
// Spreadsheet applications can execute string cells beginning with one of the
// formula prefixes below. Prefixing those values with an apostrophe keeps the
// exported value visible while forcing spreadsheet software to treat it as
// text. Numeric values are left untouched so legitimate negative amounts keep
// their numeric type when the CSV is opened.
function protectSpreadsheetCell(value) {
  if (typeof value !== 'string') return value;
  return /^\s*[=+\-@]/.test(value) ? `'${value}` : value;
}

function toCsv(rows, columns) {
  const escape = (val) => {
    if (val == null) return '';
    const str = String(protectSpreadsheetCell(val));
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const header = columns.map(c => escape(c.label)).join(',');
  const lines = rows.map(row => columns.map(c => escape(row[c.key])).join(','));
  return [header, ...lines].join('\n');
}

function sendCsv(res, filename, rows, columns) {
  const csv = toCsv(rows, columns);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csv);
}

module.exports = { protectSpreadsheetCell, toCsv, sendCsv };
