export const roles = ["student", "verifier", "hod", "admin"] as const;
export type Role = (typeof roles)[number];

export interface AcademicYear {
  startYear: number;
  startsOn: string;
  endsOn: string;
}

export interface FoundationStore {
  findRole(issuer: string, subject: string): Promise<Role | null>;
  listYears(): Promise<AcademicYear[]>;
  saveYear(year: AcademicYear, createOnly: boolean): Promise<AcademicYear | null>;
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseYear(startYear: number, body: unknown): AcademicYear | null {
  if (!Number.isInteger(startYear) || startYear < 1900 || startYear > 9998) return null;
  if (typeof body !== "object" || body === null) return null;
  const { startsOn, endsOn } = body as Partial<AcademicYear>;
  if (!validDate(startsOn) || !validDate(endsOn) || endsOn <= startsOn ||
      Number(startsOn.slice(0, 4)) !== startYear) return null;

  return { startYear, startsOn, endsOn };
}

export function postgresStore(query: (text: string, values: unknown[]) => Promise<Record<string, unknown>[]>): FoundationStore {
  function academicYear(row: Record<string, unknown>): AcademicYear {
    return {
      startYear: Number(row.start_year),
      startsOn: String(row.starts_on),
      endsOn: String(row.ends_on),
    };
  }

  return {
    async findRole(issuer, subject) {
      const [row] = await query(
        "SELECT role FROM scholardesk.accounts WHERE issuer = $1 AND subject = $2 AND enabled",
        [issuer, subject],
      );
      return roles.find((role) => role === row?.role) ?? null;
    },
    async listYears() {
      const rows = await query(
        "SELECT start_year, starts_on::text, ends_on::text FROM scholardesk.academic_years ORDER BY start_year DESC",
        [],
      );
      return rows.map(academicYear);
    },
    async saveYear(year, createOnly) {
      const [row] = await query(
        `INSERT INTO scholardesk.academic_years (start_year, starts_on, ends_on)
         VALUES ($1, $2, $3)
         ON CONFLICT (start_year) DO UPDATE SET starts_on = excluded.starts_on, ends_on = excluded.ends_on
         WHERE NOT $4::boolean
         RETURNING start_year, starts_on::text, ends_on::text`,
        [year.startYear, year.startsOn, year.endsOn, createOnly],
      );
      return row ? academicYear(row) : null;
    },
  };
}
