// node --test coach-logic.test.mjs
import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';
import { createCoach, _resetForTests } from './coach-logic.js';

const files = {
  'data/index.json': {
    avertissement: 'Pas des annales officielles.',
    matieres: {
      'culture-generale': {
        nom: 'Culture générale',
        themes: { 'histoire-burkina': { nom: 'Histoire du Burkina Faso', questions: 2, fichier: 'qcm/culture-generale/histoire-burkina.json' } },
      },
    },
  },
  'data/qcm/culture-generale/histoire-burkina.json': {
    questions: [
      { enonce: 'En quelle année la Haute-Volta devient-elle le Burkina Faso ?', choix: ['1960', '1984', '1987', '1991'], reponse: 1, explication: 'Le 4 août 1984.', niveau: 'CEP' },
      { enonce: 'Question BAC', choix: ['a', 'b', 'c', 'd'], reponse: 3, explication: 'x', niveau: 'BAC' },
    ],
  },
  'data/concours.json': [
    { slug: 'infirmiers', intitule: 'Infirmiers diplômés d’État', niveau: 'BAC', domaine: 'sante', diplome_requis: 'BAC', organisateur: 'X' },
    { slug: 'douanes', intitule: 'Agents des douanes', niveau: 'BEPC', domaine: 'finances', diplome_requis: 'BEPC', organisateur: 'Y' },
  ],
};

const fakeFetch = async (url) => {
  const path = new URL(url).pathname.split('/site/')[1];
  const body = files[path];
  return body ? { ok: true, json: async () => body } : { ok: false, status: 404 };
};

beforeEach(() => _resetForTests());

test('liste les matières avec l’avertissement', async () => {
  const r = await createCoach({ fetchImpl: fakeFetch }).listSubjects();
  assert.equal(r.ok, true);
  assert.equal(r.subjects[0].themes[0].questions, 2);
  assert.match(r.notice, /annales/);
});

test('trouve un concours sans tenir compte des accents', async () => {
  const r = await createCoach({ fetchImpl: fakeFetch }).findExam({ query: 'infirmier' });
  assert.equal(r.ok, true);
  assert.equal(r.exams[0].slug, 'infirmiers');
});

test('refuse une recherche trop courte', async () => {
  const r = await createCoach({ fetchImpl: fakeFetch }).findExam({ query: 'in' });
  assert.equal(r.ok, false);
});

test('le tirage ne révèle pas la réponse, la correction est faite par la page', async () => {
  const coach = createCoach({ fetchImpl: fakeFetch, seed: 1 });
  const drawn = await coach.drawQuestions({ subject: 'culture-generale', theme: 'histoire-burkina', count: 1, level: 'CEP' });
  assert.equal(drawn.ok, true);
  assert.equal('reponse' in drawn.questions[0], false);
  const good = await coach.checkAnswer({ id: drawn.questions[0].id, answer: 'B' });
  assert.equal(good.correct, true);
  assert.match(good.explanation, /1984/);
  const bad = await coach.checkAnswer({ id: drawn.questions[0].id, answer: 'a' });
  assert.equal(bad.correct, false);
  assert.equal(bad.correctAnswer, 'B. 1984');
});

test('thème inconnu et réponse invalide renvoient ok:false sans exception', async () => {
  const coach = createCoach({ fetchImpl: fakeFetch });
  assert.equal((await coach.drawQuestions({ subject: 'x', theme: 'y' })).ok, false);
  assert.equal((await coach.checkAnswer({ id: 'nope', answer: 'A' })).ok, false);
});

test('un identifiant désigne la même question avec ou sans filtre de niveau', async () => {
  const coach = createCoach({ fetchImpl: fakeFetch, seed: 3 });
  const bac = await coach.drawQuestions({ subject: 'culture-generale', theme: 'histoire-burkina', count: 1, level: 'BAC' });
  assert.equal(bac.questions[0].id, 'culture-generale/histoire-burkina/1');
  await coach.drawQuestions({ subject: 'culture-generale', theme: 'histoire-burkina', count: 2 });
  const r = await coach.checkAnswer({ id: bac.questions[0].id, answer: 'D' });
  assert.equal(r.correct, true);
});

test('le bilan compte les réponses par thème sans rien changer', async () => {
  const coach = createCoach({ fetchImpl: fakeFetch, seed: 4 });
  assert.deepEqual(coach.progress(), { ok: true, answered: 0, correct: 0, byTheme: [] });
  const d = await coach.drawQuestions({ subject: 'culture-generale', theme: 'histoire-burkina', count: 1, level: 'CEP' });
  await coach.checkAnswer({ id: d.questions[0].id, answer: 'B' });
  await coach.checkAnswer({ id: d.questions[0].id, answer: 'C' });
  const p = coach.progress();
  assert.equal(p.answered, 2);
  assert.equal(p.correct, 1);
  assert.deepEqual(p.byTheme, [{ theme: 'culture-generale/histoire-burkina', asked: 2, wrong: 1 }]);
  assert.deepEqual(coach.progress(), p);
});

test('plan de révision : thèmes faibles d’abord', async () => {
  const coach = createCoach({ fetchImpl: fakeFetch, seed: 2 });
  const d = await coach.drawQuestions({ subject: 'culture-generale', theme: 'histoire-burkina', count: 1, level: 'CEP' });
  await coach.checkAnswer({ id: d.questions[0].id, answer: 'A' });
  const future = new Date(Date.now() + 60 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const plan = await coach.revisionPlan({ examDate: future });
  assert.equal(plan.ok, true);
  assert.equal(plan.weakThemes[0].theme, 'culture-generale/histoire-burkina');
  assert.equal((await coach.revisionPlan({ examDate: '2020-01-01' })).ok, false);
});
