// Modified from templates/site-actions.js of cognizant-ai-labs/agentic-web (Apache 2.0) for Coach Concours BF.
//
// Registers this website's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
// Each action wraps a method of App.page, the object the page's own forms use, so the
// assistant and the page share one set of rules (coach-logic.js, coach-service.js).
// Operations return {ok: false, reason, field} when they refuse input, before changing
// anything, and throw only on unexpected failures. A throw is reported as "unknown".
// app.js is imported by the same URL index.html loads it from, so there is one page state.
import { App } from "./app.js";

/**
 * Describes the site's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every site action with the runtime. The schemas use the real subject and
   * theme slugs, so this waits for the catalog. Without it, the slugs are free text and
   * the site's own check refuses unknown ones.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static async registerActions(actions) {
    let slugs = null;
    try {
      slugs = await App.page.service.slugs();
    } catch (error) {
      console.error("Coach Concours BF: catalog not loaded, schemas use free text", error);
    }
    actions.register(SiteActions.listSubjectsAction());
    actions.register(SiteActions.findExamAction());
    actions.register(SiteActions.drawQuestionsAction(slugs));
    actions.register(SiteActions.checkAnswerAction());
    actions.register(SiteActions.revisionPlanAction());
  }

  static listSubjectsAction() {
    return {
      name: "list_subjects",
      description: "List the subjects and themes that have practice questions, with their slugs, names and question counts, the notice that they are preparation content and not official past papers, and officialSite, the official site for dates, registration and results. Changes nothing. Call it before drawing questions, or when the visitor asks what they can practise.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: SiteActions.listSubjects,
    };
  }

  static listSubjects() {
    return App.page.listSubjects();
  }

  static findExamAction() {
    return {
      name: "find_exam",
      description: "Search the site's catalogue of Burkina Faso civil-service exams (concours) by words of the title, such as infirmier or douanes. Returns up to 10 exams with title, level, requiredDiploma and organiser exactly as in the data (null: the data does not say), and officialSite. The data has no dates, posts, fees or results. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: {
            type: "string",
            minLength: 1,
            maxLength: 80,
            description: "Words of the exam title, such as infirmier.",
          },
          limit: {
            type: "integer",
            minimum: 1,
            maximum: 10,
            description: "How many exams to return, 5 by default.",
          },
        },
      },
      execute: SiteActions.findExam,
    };
  }

  static findExam(args) {
    return App.page.findExam(args);
  }

  static drawQuestionsAction(slugs) {
    const subject = { type: "string", maxLength: 80, description: "Subject slug from website_list_subjects." };
    const theme = { type: "string", maxLength: 80, description: "Theme slug of that subject, from website_list_subjects." };
    if (slugs) {
      subject.enum = slugs.subjects;
      theme.enum = slugs.themes;
    }
    return {
      name: "draw_questions",
      description: "Draw random multiple-choice questions from one theme of the site's bank. Returns each question's id, text, choices A to D and level, without the correct answer; grade with website_check_answer. Changes nothing on the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["subject", "theme"],
        properties: {
          subject: subject,
          theme: theme,
          count: {
            type: "integer",
            minimum: 1,
            maximum: 10,
            description: "How many questions, 3 by default.",
          },
          level: {
            type: "string",
            enum: App.levels,
            description: "Only questions of this level, if the visitor gave one. SUP is higher education.",
          },
        },
      },
      execute: SiteActions.drawQuestions,
    };
  }

  static drawQuestions(args) {
    return App.page.drawQuestions(args);
  }

  static checkAnswerAction() {
    return {
      name: "check_answer",
      description: "Call it only when the visitor asks for a correction, with an id from website_draw_questions and the letter the visitor chose. Grades it on the page and records it in this session's progress, shown on the page and used by website_revision_plan. Returns correct (true or false), correctAnswer and explanation, or ok false with a reason, such as an id not drawn on this page.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id", "answer"],
        properties: {
          id: {
            type: "string",
            minLength: 1,
            maxLength: 200,
            description: "Question id from website_draw_questions.",
          },
          answer: {
            type: "string",
            minLength: 1,
            maxLength: 5,
            description: "The visitor's letter: A, B, C or D.",
          },
        },
      },
      execute: SiteActions.checkAnswer,
    };
  }

  static checkAnswer(args) {
    return App.page.checkAnswer(args);
  }

  static revisionPlanAction() {
    return {
      name: "revision_plan",
      description: "Work out a revision plan up to the exam: weeks left, hours, the session's weak themes (most errors first) and strong themes, and advice. Give examDate, or weeksFromNow when the visitor gives a delay. Every result has today's date. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          examDate: {
            type: "string",
            maxLength: 20,
            description: "Exam date as YYYY-MM-DD. If the visitor gave no year, use the next such date after today.",
          },
          weeksFromNow: {
            type: "integer",
            minimum: 1,
            maximum: 104,
            description: "Weeks until the exam, when the visitor gave a delay instead of a date.",
          },
          hoursPerWeek: {
            type: "integer",
            minimum: 1,
            maximum: 40,
            description: "Hours the visitor can study per week, 6 by default.",
          },
        },
      },
      execute: SiteActions.revisionPlan,
    };
  }

  static revisionPlan(args) {
    return App.page.revisionPlan(args);
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
