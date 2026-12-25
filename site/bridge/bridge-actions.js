// Modified from templates/bridge/bridge-actions.js of cognizant-ai-labs/agentic-web (Apache 2.0) for Coach Concours BF.
//
// The actions this site shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls this site, the bridge loads it in a hidden frame on this site's origin, which has
// no page. Only the names in the manifest's "actions.agentTools" reach a partner's agents.
//
// It shares the two reads that return only what the public page and its public data
// files already show: the subject list and the exam search. Drawing and grading questions
// and the revision plan depend on one visitor's session on this page, so they are not
// shared. coach-service.js touches no DOM, so it runs in the frame.
import { CoachService } from "../coach-service.js";

/**
 * Shares this site's public reads with the partner sites that call its network.
 */
class BridgeActions {
  /**
   * Every site on the web. Both reads return only public catalogue data (the same JSON
   * files any browser can fetch from data/), never anything about a visitor.
   */
  static EVERY_SITE = ["*"];

  /** A fresh service, as a fresh page would have. */
  static service = new CoachService();

  /**
   * Register the shared reads.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.listSubjectsAction());
    actions.register(BridgeActions.findExamAction());
  }

  static listSubjectsAction() {
    return {
      // Same name and input as the page's own action, so the instructions fit both.
      name: "list_subjects",
      description: "List the subjects and themes that have practice questions on Coach Concours BF, with their slugs, names and question counts, the notice that they are preparation content and not official past papers, and officialSite, the official site for dates, registration and results. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: BridgeActions.listSubjects,
    };
  }

  static listSubjects() {
    return BridgeActions.service.listSubjects();
  }

  static findExamAction() {
    return {
      name: "find_exam",
      description: "Search the Coach Concours BF catalogue of Burkina Faso civil-service exams (concours) by words of the title, such as infirmier or douanes. Returns up to 10 exams with title, level, requiredDiploma and organiser exactly as in the data (null: the data does not say), and officialSite. The data has no dates, posts, fees or results. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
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
      execute: BridgeActions.findExam,
    };
  }

  static findExam(args) {
    return BridgeActions.service.findExam(args);
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
