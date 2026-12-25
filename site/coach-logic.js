// Coach Concours BF — logique métier des actions du site (lecture seule).
//
// Ce module ne dépend pas du runtime agentique : il lit les fichiers publics de
// data/ et renvoie des objets simples. site-actions.js (gabarit du dépôt
// cognizant-ai-labs/agentic-web) n'a plus qu'à enregistrer ces fonctions comme
// actions « read ». Une entrée invalide renvoie { ok: false, reason }, jamais
// une exception (une exception est signalée à l'agent comme « issue inconnue »).
//
// Aucune action n'écrit côté serveur : la progression du candidat reste dans
// la mémoire de la page (et éventuellement localStorage).

const cache = new Map();

async function loadJson(path, fetchImpl = fetch) {
  if (cache.has(path)) return cache.get(path);
  const res = await fetchImpl(new URL(path, import.meta.url));
  if (!res.ok) throw new Error(`HTTP ${res.status} sur ${path}`);
  const data = await res.json();
  cache.set(path, data);
  return data;
}

function normalize(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .trim();
}

// Générateur pseudo-aléatoire à graine (mulberry32) : tirages reproductibles
// pour les tests, aléatoires en production (graine = Date.now()).
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Questions servies dans la séance en cours : la correction se fait ici, pas
// par le modèle, pour qu'il ne puisse ni inventer ni se tromper de réponse.
const session = { served: new Map(), results: [] };

export function createCoach({ fetchImpl = fetch, seed = Date.now() } = {}) {
  const random = rng(seed);
  const load = (p) => loadJson(p, fetchImpl);

  return {
    /** Matières et thèmes disponibles, avec le nombre de questions publiées. */
    async listSubjects() {
      const index = await load('./data/index.json');
      const subjects = Object.entries(index.matieres).map(([slug, m]) => ({
        slug,
        name: m.nom,
        themes: Object.entries(m.themes).map(([t, info]) => ({ slug: t, name: info.nom, questions: info.questions })),
      }));
      return { ok: true, subjects, notice: index.avertissement };
    },

    /** Recherche d'un concours par mots du titre (ex. « infirmier », « douane »). */
    async findExam({ query, limit = 5 } = {}) {
      const q = normalize(query);
      if (q.length < 3) return { ok: false, reason: 'Donnez au moins 3 lettres du nom du concours.' };
      const all = await load('./data/concours.json');
      const words = q.split(' ').filter((w) => w.length > 2);
      const scored = all
        .map((c) => ({ c, score: words.filter((w) => normalize(c.intitule).includes(w)).length }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, Math.min(Math.max(Number(limit) || 5, 1), 10))
        .map(({ c }) => ({
          slug: c.slug,
          title: c.intitule,
          level: c.niveau,
          domain: c.domaine,
          requiredDiploma: c.diplome_requis,
          organiser: c.organisateur,
        }));
      if (scored.length === 0) return { ok: false, reason: `Aucun concours trouvé pour « ${query} ».` };
      return { ok: true, exams: scored };
    },

    /** Tire `count` questions (1 à 10) d'un thème. La bonne réponse n'est PAS renvoyée. */
    async drawQuestions({ subject, theme, count = 3, level } = {}) {
      const index = await load('./data/index.json');
      const info = index.matieres?.[subject]?.themes?.[theme];
      if (!info) return { ok: false, reason: `Thème inconnu : ${subject} / ${theme}. Utilisez listSubjects.` };
      const data = await load(`./data/${info.fichier}`);
      let pool = data.questions;
      if (level) pool = pool.filter((q) => q.niveau === level);
      if (pool.length === 0) return { ok: false, reason: `Aucune question de niveau ${level} dans ce thème.` };
      const n = Math.min(Math.max(Number(count) || 3, 1), 10);
      const picked = [...pool].sort(() => random() - 0.5).slice(0, n);
      return {
        ok: true,
        questions: picked.map((q) => {
          // Index in the full theme file, not in the level-filtered pool, so one id always
          // names the same question whatever level filter was used to draw it.
          const id = `${subject}/${theme}/${data.questions.indexOf(q)}`;
          session.served.set(id, { q, subject, theme });
          return { id, question: q.enonce, choices: q.choix.map((c, i) => `${'ABCD'[i]}. ${c}`), level: q.niveau };
        }),
      };
    },

    /** Corrige une réponse (lettre A-D ou index 0-3) et renvoie l'explication. */
    async checkAnswer({ id, answer } = {}) {
      const entry = session.served.get(id);
      if (!entry) return { ok: false, reason: 'Question inconnue : tirez-la d’abord avec drawQuestions.' };
      const letter = String(answer ?? '').trim().toUpperCase();
      const given = /^[ABCD]$/.test(letter) ? 'ABCD'.indexOf(letter) : Number.parseInt(letter, 10);
      if (!(given >= 0 && given <= 3)) return { ok: false, reason: 'Réponse attendue : A, B, C ou D.' };
      const correct = given === entry.q.reponse;
      session.results.push({ subject: entry.subject, theme: entry.theme, correct });
      return {
        ok: true,
        correct,
        correctAnswer: `${'ABCD'[entry.q.reponse]}. ${entry.q.choix[entry.q.reponse]}`,
        explanation: entry.q.explication,
      };
    },

    /** Bilan de la séance (réponses corrigées jusqu'ici), sans rien modifier. */
    progress() {
      const byTheme = new Map();
      let correct = 0;
      for (const r of session.results) {
        const key = `${r.subject}/${r.theme}`;
        const s = byTheme.get(key) ?? { theme: key, asked: 0, wrong: 0 };
        s.asked += 1;
        if (r.correct) correct += 1;
        else s.wrong += 1;
        byTheme.set(key, s);
      }
      return { ok: true, answered: session.results.length, correct, byTheme: [...byTheme.values()] };
    },

    /** Bilan de la séance et plan de révision jusqu'à la date du concours. */
    async revisionPlan({ examDate, hoursPerWeek = 6 } = {}) {
      const date = new Date(examDate);
      if (Number.isNaN(date.getTime())) return { ok: false, reason: 'Date attendue au format AAAA-MM-JJ.' };
      const weeks = Math.ceil((date - Date.now()) / (7 * 24 * 3600 * 1000));
      if (weeks < 1) return { ok: false, reason: 'La date du concours est déjà passée ou trop proche.' };
      const byTheme = new Map();
      for (const r of session.results) {
        const key = `${r.subject}/${r.theme}`;
        const s = byTheme.get(key) ?? { theme: key, asked: 0, wrong: 0 };
        s.asked += 1;
        if (!r.correct) s.wrong += 1;
        byTheme.set(key, s);
      }
      const weak = [...byTheme.values()]
        .map((s) => ({ ...s, errorRate: s.wrong / s.asked }))
        .sort((a, b) => b.errorRate - a.errorRate);
      const hours = Math.min(Math.max(Number(hoursPerWeek) || 6, 1), 40);
      return {
        ok: true,
        weeksLeft: weeks,
        hoursPerWeek: hours,
        answered: session.results.length,
        weakThemes: weak.filter((w) => w.errorRate > 0).slice(0, 5),
        strongThemes: weak.filter((w) => w.errorRate === 0).map((w) => w.theme),
        advice:
          session.results.length < 10
            ? 'Moins de 10 réponses : faites encore quelques questions pour un plan fiable.'
            : 'Consacrez environ la moitié du temps aux thèmes faibles, le reste aux révisions générales.',
      };
    },
  };
}

// Pour les tests uniquement.
export function _resetForTests() {
  cache.clear();
  session.served.clear();
  session.results.length = 0;
}
