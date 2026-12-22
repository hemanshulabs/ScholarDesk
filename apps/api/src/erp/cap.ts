import type { Identity } from "../auth.ts";

type Query = (sql: string, values: unknown[]) => Promise<Record<string, unknown>[]>;
const categories = ["OPEN", "OBC", "SC", "ST", "VJNT", "SBC", "EBC", "EWS", "SEBC", "MINORITY"];

export function validRoster(rows: unknown) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 500) return false;
  const ids = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row.application_id !== "string" || !/^[A-Z0-9_-]{3,64}$/.test(row.application_id) ||
        ids.has(row.application_id) || !Number.isInteger(row.merit_no) || row.merit_no < 1 || row.merit_no > 2147483647 ||
        !Number.isFinite(row.merit_percent) || row.merit_percent < 0 || row.merit_percent > 100 ||
        !["M", "F"].includes(row.gender) || !["Y", "N"].includes(row.technical) ||
        ![row.full_name, row.category, row.seat_type].every(v => typeof v === "string" && v.trim() && v.length <= 200) ||
        typeof row.academic_year !== "string" || !/^20\d\d-\d\d$/.test(row.academic_year) ||
        (Number(row.academic_year.slice(0, 4)) + 1) % 100 !== Number(row.academic_year.slice(-2))) return false;
    ids.add(row.application_id);
  }
  return true;
}

export function capStore(query: Query) {
  return {
    list(issuer: string) {
      return query(`SELECT r.application_id, r.full_name, r.category, r.academic_year, r.confirmed_category,
          u.email, s.erp_student_id IS NOT NULL AS completed
        FROM scholardesk.cap_roster r
        LEFT JOIN neon_auth."user" u ON u.id::text=r.account_subject AND r.issuer=$1
        LEFT JOIN scholardesk.students s ON s.erp_student_id=r.application_id
        ORDER BY r.merit_no`, [issuer]);
    },
    async importRows(rows: unknown, actor: string) {
      const [result] = await query(`WITH added AS (
        INSERT INTO scholardesk.cap_roster
          (application_id,full_name,merit_no,merit_percent,gender,technical,category,seat_type,academic_year)
        SELECT application_id,full_name,merit_no,merit_percent,gender,technical,category,seat_type,academic_year
        FROM jsonb_to_recordset($1::jsonb) AS x(application_id text,full_name text,merit_no integer,
          merit_percent numeric,gender text,technical text,category text,seat_type text,academic_year text)
        WHERE NOT EXISTS (SELECT 1 FROM scholardesk.students s WHERE s.erp_student_id=x.application_id OR s.admission_number=x.application_id)
        ON CONFLICT DO NOTHING RETURNING application_id)
        INSERT INTO scholardesk.erp_sync_log(mode, actor_subject, students_synced, status, summary)
        SELECT 'cap-excel',$2,count(*)::int,'ok','Imported Civil Engineering CAP candidates' FROM added
        RETURNING students_synced AS imported`, [JSON.stringify(rows), actor]);
      return result;
    },
    async assign(identity: Identity, id: string, email: string, category: string) {
      if (!categories.includes(category)) return false;
      const rows = await query(`WITH matched AS (
          SELECT a.subject FROM scholardesk.accounts a JOIN neon_auth."user" u ON u.id::text=a.subject
          WHERE a.enabled AND a.role='student' AND a.issuer=$1 AND u."emailVerified" AND lower(u.email)=lower($2)
        ), linked AS (
          UPDATE scholardesk.cap_roster r SET issuer=$1, account_subject=m.subject, confirmed_category=$4
          FROM matched m WHERE r.application_id=$3 AND r.account_subject IS NULL AND (SELECT count(*) FROM matched)=1
          AND NOT EXISTS (SELECT 1 FROM scholardesk.students s WHERE (s.issuer=$1 AND s.account_subject=m.subject)
            OR s.erp_student_id=r.application_id OR s.admission_number=r.application_id)
          AND NOT EXISTS (SELECT 1 FROM scholardesk.cap_roster c WHERE c.issuer=$1 AND c.account_subject=m.subject)
          RETURNING r.application_id)
        INSERT INTO scholardesk.erp_sync_log(mode,actor_subject,status,summary)
        SELECT 'cap-link',$5,'ok','Assigned CAP application ' || application_id FROM linked RETURNING id`,
      [identity.issuer, email.trim(), id, category, identity.subject]);
      return rows.length === 1;
    },
    async pending(identity: Identity) {
      const [candidate] = await query(`SELECT r.application_id, r.full_name, u.email FROM scholardesk.cap_roster r
        JOIN neon_auth."user" u ON u.id::text=r.account_subject AND u."emailVerified"
        WHERE r.issuer=$1 AND r.account_subject=$2`, [identity.issuer, identity.subject]);
      return candidate;
    },
    async complete(identity: Identity, income: number) {
      const rows = await query(`WITH created AS (
        INSERT INTO scholardesk.students (erp_student_id, issuer, account_subject, full_name, email, gender,
          admission_number, admission_year, admission_type, course, department, academic_year, year_of_study,
          category, sub_category, family_income, income_source, source)
        SELECT r.application_id,r.issuer,r.account_subject,r.full_name,u.email,
          CASE r.gender WHEN 'F' THEN 'girl' ELSE 'boy' END,r.application_id,left(r.academic_year,4)::int,
          'CAP Round I','Diploma in Civil Engineering','Civil Engineering',r.academic_year,'FY',
          r.confirmed_category,r.category,$3,'student-declared','cap-excel'
        FROM scholardesk.cap_roster r JOIN neon_auth."user" u ON u.id::text=r.account_subject AND u."emailVerified"
        WHERE r.issuer=$1 AND r.account_subject=$2 AND r.confirmed_category IS NOT NULL
        ON CONFLICT DO NOTHING RETURNING erp_student_id)
        INSERT INTO scholardesk.erp_sync_log(mode,actor_subject,status,summary)
        SELECT 'cap-complete',$2,'ok','Completed CAP profile ' || erp_student_id FROM created RETURNING id`,
      [identity.issuer, identity.subject, income]);
      return rows.length === 1;
    },
  };
}
