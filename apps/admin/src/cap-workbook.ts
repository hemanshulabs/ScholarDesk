export function parseCap(rows: unknown[][]) {
  const header = ["Sr. No.", "Merit No.", "Merit %", "Application ID", "Name of the Candidate",
    "Gender", "Technical", "Category", "Seat Type"];
  const start = rows.findIndex(row => header.every((name, i) => String(row[i]).trim() === name));
  const title = rows.slice(0, start).map(row => row[0]).join(" ");
  const year = title.match(/Academic Year\s+(20\d\d)[\u2013-](\d\d)/i);
  if (start < 0 || !year || !/Civil Engineering/i.test(title) || !/CAP Round[- ]I\b/i.test(title))
    throw new Error("Choose the Civil Engineering CAP Round I workbook with its original title and headers.");
  const seen = new Set<string>();
  const candidates = [];
  let vacant = 0;
  for (const [index, row] of rows.entries()) {
    if (index <= start || row.every(cell => cell == null) || /^Source\b/i.test(String(row[0]))) continue;
    const [serial, merit, percent, id, name, gender, technical, category, seat] = row.map(cell => String(cell ?? "").trim());
    if (!id && name === "VACANT") {
      vacant++;
      continue;
    }
    if (!/^\d+$/.test(serial) || !id || !name || !merit || !percent || !category || !seat ||
        !["M", "F"].includes(gender) || !["Y", "N"].includes(technical) ||
        !Number.isInteger(Number(merit)) || !Number.isFinite(Number(percent)) || seen.has(id))
      throw new Error(`Check row ${index + 1} for missing fields or a duplicate Application ID.`);
    seen.add(id);
    candidates.push({ application_id: id, full_name: name, merit_no: Number(merit),
      merit_percent: Number(percent), gender, technical, category, seat_type: seat,
      academic_year: year[1] + "-" + year[2] });
  }
  if (!candidates.length) throw new Error("No candidates found.");
  return { candidates, vacant };
}
