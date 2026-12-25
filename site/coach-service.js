// Coach Concours BF — page-independent service over coach-logic.js.
//
// It touches no DOM, so the page (app.js) and the action bridge (bridge/bridge-actions.js)
// can both use it. It adds what the model and the page need around coach-logic.js:
// readable theme names, today's date, the official site and input checks. The business
// rules stay in coach-logic.js. Bad input returns {ok: false, reason, field}; nothing throws
// except an unexpected failure, such as a data file that cannot be read.
import { createCoach } from "./coach-logic.js";

/** The official site for exam dates, registration, posts and results. */
export const OFFICIAL_SITE = "https://www.concours.gov.bf/";

/** The levels the question bank uses, from the easiest to the hardest. */
export const LEVELS = ["CEP", "BEPC", "BAC", "SUP"];

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 3600 * 1000;

/**
 * Format a date as YYYY-MM-DD in local time.
 *
 * :param date: A Date.
 * :return: The date string.
 */
export function isoDate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Format a date for a reader in French, with its weekday.
 *
 * :param date: A Date.
 * :param timeZone: Optional time zone, such as "UTC" for a date parsed from YYYY-MM-DD.
 * :return: Such as "samedi 19 décembre 2026".
 */
export function frenchDate(date, timeZone = undefined) {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

export class CoachService {
  /**
   * :param options.coach: The coach from createCoach(); a new one by default.
   * :param options.fetchImpl: The fetch used for the exam count; global fetch by default.
   * :param options.clock: Returns the current Date; tests may pin it.
   */
  constructor({ coach = createCoach(), fetchImpl = null, clock = () => new Date() } = {}) {
    this.coach = coach;
    this.fetchImpl = fetchImpl;
    this.clock = clock;
    this.namesPromise = null;
  }

  /** Today's date, worked out from the clock on every call. */
  today() {
    const now = this.clock();
    return { date: isoDate(now), label: frenchDate(now) };
  }

  /**
   * Subjects and themes with their names, read once.
   *
   * :return: A promise of {subjects, names} where names maps "subject/theme" to labels.
   */
  async catalog() {
    if (!this.namesPromise) {
      this.namesPromise = this.coach.listSubjects().then((result) => {
        const names = new Map();
        for (const s of result.subjects) {
          for (const t of s.themes) {
            names.set(`${s.slug}/${t.slug}`, { subject: s.name, theme: t.name });
          }
        }
        return { ...result, names };
      });
      // A failed read may work on the next call.
      this.namesPromise.catch(() => {
        this.namesPromise = null;
      });
    }
    return this.namesPromise;
  }

  /** Subject slugs and the set of theme slugs, for the action schemas. */
  async slugs() {
    const { subjects } = await this.catalog();
    const themes = new Set();
    for (const s of subjects) {
      for (const t of s.themes) themes.add(t.slug);
    }
    return { subjects: subjects.map((s) => s.slug), themes: [...themes].sort() };
  }

  /** Counts shown on the page: questions, subjects, themes and exams. */
  async stats() {
    const { subjects } = await this.catalog();
    let questions = 0;
    let themes = 0;
    for (const s of subjects) {
      for (const t of s.themes) {
        themes += 1;
        questions += t.questions;
      }
    }
    const doFetch = this.fetchImpl || globalThis.fetch;
    const res = await doFetch(new URL("./data/concours.json", import.meta.url));
    const exams = res.ok ? (await res.json()).length : null;
    return { questions, subjects: subjects.length, themes, exams };
  }

  /** Readable names for a "subject/theme" key. */
  async themeLabel(key) {
    const { names } = await this.catalog();
    const n = names.get(key);
    return n ? `${n.subject} — ${n.theme}` : key;
  }

  async listSubjects() {
    const { subjects, notice } = await this.catalog();
    return { ok: true, subjects, notice, officialSite: OFFICIAL_SITE };
  }

  async findExam({ query, limit } = {}) {
    const result = await this.coach.findExam({ query, limit });
    if (!result.ok) return { ...result, field: "query", officialSite: OFFICIAL_SITE };
    return { ...result, officialSite: OFFICIAL_SITE };
  }

  async drawQuestions({ subject, theme, count, level } = {}) {
    if (level !== undefined && level !== null && level !== "" && !LEVELS.includes(level)) {
      return { ok: false, reason: `Niveau inconnu : ${level}. Niveaux : ${LEVELS.join(", ")}.`, field: "level" };
    }
    const result = await this.coach.drawQuestions({ subject, theme, count, level: level || undefined });
    if (!result.ok) return { ...result, field: "theme" };
    return { ...result, theme: await this.themeLabel(`${subject}/${theme}`), notice: (await this.catalog()).notice };
  }

  async checkAnswer({ id, answer } = {}) {
    const result = await this.coach.checkAnswer({ id, answer });
    if (!result.ok) return { ...result, field: "answer" };
    return result;
  }

  /** The session's progress, with readable theme names. Changes nothing. */
  async progress() {
    const p = this.coach.progress();
    const byTheme = [];
    for (const t of p.byTheme) {
      byTheme.push({ ...t, label: await this.themeLabel(t.theme) });
    }
    return { ...p, byTheme };
  }

  /**
   * Revision plan up to an exam date, or a number of weeks from today.
   *
   * :param args.examDate: YYYY-MM-DD.
   * :param args.weeksFromNow: Used when examDate is missing.
   * :param args.hoursPerWeek: Hours available per week.
   */
  async revisionPlan({ examDate, weeksFromNow, hoursPerWeek } = {}) {
    const today = this.today();
    let date = examDate;
    if ((date === undefined || date === null || date === "") && weeksFromNow !== undefined && weeksFromNow !== null) {
      const weeks = Number(weeksFromNow);
      if (!Number.isInteger(weeks) || weeks < 1 || weeks > 104) {
        return { ok: false, reason: "Nombre de semaines attendu : un entier de 1 à 104.", field: "weeksFromNow", today };
      }
      date = isoDate(new Date(this.clock().getTime() + weeks * 7 * DAY_MS));
    }
    if (date === undefined || date === null || date === "") {
      return { ok: false, reason: "Indiquez la date du concours (AAAA-MM-JJ) ou le nombre de semaines qui restent.", field: "examDate", today };
    }
    const parts = ISO_DATE.exec(String(date));
    const check = parts ? new Date(Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]))) : null;
    if (!check || check.getUTCMonth() !== Number(parts[2]) - 1 || check.getUTCDate() !== Number(parts[3])) {
      return { ok: false, reason: "Date attendue au format AAAA-MM-JJ, par exemple 2027-05-15.", field: "examDate", today };
    }
    const result = await this.coach.revisionPlan({ examDate: date, hoursPerWeek });
    if (!result.ok) return { ...result, field: "examDate", today };
    const label = async (t) => ({ ...t, label: await this.themeLabel(t.theme) });
    const weakThemes = [];
    for (const t of result.weakThemes) weakThemes.push(await label(t));
    const strongThemes = [];
    for (const key of result.strongThemes) strongThemes.push({ theme: key, label: await this.themeLabel(key) });
    return {
      ...result,
      examDate: date,
      examDateLabel: frenchDate(check, "UTC"),
      today,
      totalHours: result.weeksLeft * result.hoursPerWeek,
      weakThemes,
      strongThemes,
    };
  }
}
