// Coach Concours BF — page script. Load it with <script type="module" src="app.js">.
//
// It creates the one page object, App.page, at startup. The page's own forms and buttons
// call its methods, and so does the assistant, through site-actions.js. Operations that
// only read return data and leave the page alone: the page's handlers render it.
// checkAnswer records the answer in this session's progress and re-renders the progress
// panel. Operations never move focus; handlers do.
import { CoachService, LEVELS } from "./coach-service.js";

const LETTERS = ["A", "B", "C", "D"];

/**
 * Create an element with a class and text.
 *
 * :param tag: The tag name.
 * :param className: The class attribute, or "".
 * :param text: The text, or undefined.
 * :return: The element.
 */
function el(tag, className = "", text = undefined) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Show a message in an alert element, or hide it when the message is empty.
 */
function showAlert(node, message) {
  node.textContent = message || "";
  node.hidden = !message;
}

export class CoachPage {
  /**
   * :param service: The CoachService that holds the site's rules.
   */
  constructor(service) {
    this.service = service;
    this.ui = {
      loadError: document.getElementById("load-error"),
      stats: {
        questions: document.getElementById("stat-questions"),
        subjects: document.getElementById("stat-subjects"),
        themes: document.getElementById("stat-themes"),
        exams: document.getElementById("stat-exams"),
      },
      drawForm: document.getElementById("draw-form"),
      subject: document.getElementById("subject"),
      theme: document.getElementById("theme"),
      level: document.getElementById("level"),
      count: document.getElementById("count"),
      drawButton: document.getElementById("draw-button"),
      drawError: document.getElementById("draw-error"),
      quiz: document.getElementById("quiz"),
      progressCorrect: document.getElementById("progress-correct"),
      progressAnswered: document.getElementById("progress-answered"),
      progressList: document.getElementById("progress-list"),
      examForm: document.getElementById("exam-form"),
      examQuery: document.getElementById("exam-query"),
      examError: document.getElementById("exam-error"),
      examResults: document.getElementById("exam-results"),
      planForm: document.getElementById("plan-form"),
      examDate: document.getElementById("exam-date"),
      hours: document.getElementById("hours"),
      planError: document.getElementById("plan-error"),
      planResult: document.getElementById("plan-result"),
    };
    this.subjects = [];
    this.ui.drawForm.addEventListener("submit", (event) => this.onDraw(event));
    this.ui.subject.addEventListener("change", () => this.fillThemes());
    this.ui.examForm.addEventListener("submit", (event) => this.onExamSearch(event));
    this.ui.planForm.addEventListener("submit", (event) => this.onPlan(event));
    this.ready = this.init();
  }

  /** Load the catalog, fill the selects and the counts. Never rejects. */
  async init() {
    try {
      const { subjects } = await this.service.listSubjects();
      this.subjects = subjects;
      const options = subjects.map((s) => new Option(s.name, s.slug));
      this.ui.subject.replaceChildren(...options);
      this.ui.subject.value = subjects[0]?.slug ?? "";
      this.fillThemes();
      this.ui.examDate.min = this.service.today().date;
      await this.renderProgress();
      const stats = await this.service.stats();
      const fr = new Intl.NumberFormat("fr-FR");
      this.ui.stats.questions.textContent = fr.format(stats.questions);
      this.ui.stats.subjects.textContent = fr.format(stats.subjects);
      this.ui.stats.themes.textContent = fr.format(stats.themes);
      this.ui.stats.exams.textContent = stats.exams === null ? "—" : fr.format(stats.exams);
      return true;
    } catch (error) {
      console.error("Coach Concours BF: data could not be loaded", error);
      showAlert(this.ui.loadError, "Les données du site n'ont pas pu être chargées. Rechargez la page.");
      return false;
    }
  }

  /** Fill the theme select for the chosen subject. */
  fillThemes() {
    const subject = this.subjects.find((s) => s.slug === this.ui.subject.value) ?? this.subjects[0];
    const themes = subject ? subject.themes : [];
    this.ui.theme.replaceChildren(...themes.map((t) => new Option(`${t.name} (${t.questions})`, t.slug)));
    this.ui.theme.value = themes[0]?.slug ?? "";
  }

  // ---- Operations: the same methods the assistant calls ----

  /** Subjects and themes with question counts. Read only. */
  listSubjects() {
    return this.service.listSubjects();
  }

  /** Search an exam by words of its title. Read only. */
  findExam(args) {
    return this.service.findExam(args);
  }

  /** Draw questions without their answers. Read only for the page. */
  drawQuestions(args) {
    return this.service.drawQuestions(args);
  }

  /** Revision plan. Read only. */
  revisionPlan(args) {
    return this.service.revisionPlan(args);
  }

  /** The session's progress. Read only. */
  progress() {
    return this.service.progress();
  }

  /**
   * Grade an answer, record it in the session's progress and refresh the progress panel.
   *
   * :return: The correction, or {ok: false, reason, field} with nothing recorded.
   */
  async checkAnswer(args) {
    const result = await this.service.checkAnswer(args);
    if (result.ok) {
      await this.renderProgress();
    }
    return result;
  }

  // ---- Rendering ----

  async renderProgress() {
    const p = await this.service.progress();
    this.ui.progressCorrect.textContent = String(p.correct);
    this.ui.progressAnswered.textContent = String(p.answered);
    const items = p.byTheme.map((t) => {
      const li = el("li", t.wrong > 0 ? "has-errors" : "all-right");
      li.append(el("span", "progress-theme", t.label), el("span", "progress-count", `${t.asked - t.wrong}/${t.asked}`));
      return li;
    });
    if (items.length === 0) {
      items.push(el("li", "muted", "Aucune réponse pour l'instant."));
    }
    this.ui.progressList.replaceChildren(...items);
  }

  renderQuiz(result) {
    const cards = result.questions.map((q, index) => this.questionCard(q, index));
    const header = el("p", "quiz-header", `${result.theme} — ${result.questions.length} question(s)`);
    this.ui.quiz.replaceChildren(header, ...cards);
  }

  questionCard(q, index) {
    const card = el("article", "card question");
    const head = el("p", "question-meta");
    head.append(el("span", "question-number", `Question ${index + 1}`));
    if (q.level) head.append(el("span", "badge", q.level));
    const text = el("p", "question-text", q.question);
    const choices = el("div", "choices");
    const feedback = el("div", "feedback");
    feedback.hidden = true;
    const buttons = q.choices.map((label, i) => {
      const button = el("button", "choice", label);
      button.type = "button";
      button.addEventListener("click", () => this.onAnswer(q.id, LETTERS[i], buttons, feedback));
      return button;
    });
    choices.append(...buttons);
    card.append(head, text, choices, feedback);
    return card;
  }

  // ---- Handlers for the page's own forms and buttons ----

  async onDraw(event) {
    event.preventDefault();
    showAlert(this.ui.drawError, "");
    const result = await this.drawQuestions({
      subject: this.ui.subject.value,
      theme: this.ui.theme.value,
      count: Number(this.ui.count.value) || 3,
      level: this.ui.level.value || undefined,
    });
    if (!result.ok) {
      showAlert(this.ui.drawError, result.reason);
      return;
    }
    this.renderQuiz(result);
  }

  async onAnswer(id, letter, buttons, feedback) {
    for (const b of buttons) b.disabled = true;
    const result = await this.checkAnswer({ id, answer: letter });
    if (!result.ok) {
      feedback.replaceChildren(el("p", "alert", result.reason));
      feedback.hidden = false;
      for (const b of buttons) b.disabled = false;
      return;
    }
    const chosen = buttons[LETTERS.indexOf(letter)];
    const right = buttons[LETTERS.indexOf(result.correctAnswer.charAt(0))];
    if (right) right.className = "choice is-right";
    if (chosen && chosen !== right) chosen.className = "choice is-wrong";
    const verdict = el("p", result.correct ? "verdict ok" : "verdict ko", result.correct ? "Bonne réponse." : `Réponse attendue : ${result.correctAnswer}`);
    feedback.replaceChildren(verdict, el("p", "explanation", result.explanation || ""));
    feedback.hidden = false;
  }

  async onExamSearch(event) {
    event.preventDefault();
    showAlert(this.ui.examError, "");
    const result = await this.findExam({ query: this.ui.examQuery.value, limit: 10 });
    if (!result.ok) {
      this.ui.examResults.replaceChildren();
      showAlert(this.ui.examError, result.reason);
      return;
    }
    this.ui.examResults.replaceChildren(...result.exams.map((exam) => this.examItem(exam)));
  }

  examItem(exam) {
    const li = el("li", "card exam");
    const title = el("h3", "exam-title", exam.title);
    const list = el("dl", "exam-facts");
    const add = (term, value) => {
      list.append(el("dt", "", term), el("dd", value ? "" : "muted", value || "Non précisé dans nos données"));
    };
    add("Niveau", exam.level);
    add("Diplôme ou condition demandés", exam.requiredDiploma);
    add("Organisateur", exam.organiser);
    li.append(title, list);
    return li;
  }

  async onPlan(event) {
    event.preventDefault();
    showAlert(this.ui.planError, "");
    const result = await this.revisionPlan({
      examDate: this.ui.examDate.value,
      hoursPerWeek: Number(this.ui.hours.value) || 6,
    });
    if (!result.ok) {
      this.ui.planResult.replaceChildren();
      showAlert(this.ui.planError, result.reason);
      return;
    }
    this.ui.planResult.replaceChildren(this.planCard(result));
  }

  planCard(plan) {
    const card = el("article", "card plan");
    card.append(
      el("h3", "", `Concours le ${plan.examDateLabel}`),
      el("p", "plan-summary", `${plan.weeksLeft} semaine(s) de préparation, ${plan.hoursPerWeek} h par semaine, soit environ ${plan.totalHours} h en tout. Réponses prises en compte : ${plan.answered}.`),
    );
    if (plan.weakThemes.length) {
      card.append(el("h4", "", "À travailler en priorité"));
      const ul = el("ul", "plan-list");
      for (const t of plan.weakThemes) {
        ul.append(el("li", "", `${t.label} : ${t.wrong} erreur(s) sur ${t.asked}`));
      }
      card.append(ul);
    }
    if (plan.strongThemes.length) {
      card.append(el("h4", "", "Déjà réussis pendant la séance"));
      const ul = el("ul", "plan-list");
      for (const t of plan.strongThemes) ul.append(el("li", "", t.label));
      card.append(ul);
    }
    card.append(el("p", "plan-advice", plan.advice));
    return card;
  }
}

/** The page's one App object. site-actions.js imports it by this same URL. */
export class App {
  static page = new CoachPage(new CoachService());
  static levels = LEVELS;
}
