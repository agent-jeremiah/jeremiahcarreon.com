// What the home page lists under "What I build", in the owner's order.
// It is what he can build, and not only what he has shipped. His words:
// "I want it to be like something in my capacity. I do not want to limit
// it to just what I have done in production." An item he has shipped is
// marked as in production. The item names are his words, relayed on 6
// December 2026. The two group names are the workstation session's
// reading of his list. An item gets a sentence and a demo only when he
// gives them, so most are names alone for now.

export interface BuildItem {
  title: string;
  /** True only for what he has shipped. */
  production: boolean;
  text?: string;
  demo?: string;
}

export interface BuildGroup {
  name: string;
  items: BuildItem[];
}

export const buildGroups: BuildGroup[] = [
  {
    name: "AI agents",
    items: [
      {
        title: "Prior authorization drafts",
        production: true,
        // From his description of the flow on 5 December 2026.
        text: "One button pulls a patient's details from the EHR and ends with a new prior authorization draft, ready to print, fax, or run again.",
        demo: "/demo/prior-authorization",
      },
      {
        title: "eBay agent to manage entire store operations",
        production: true,
      },
      { title: "RMA image reviewer", production: true },
      { title: "Sales call analyzer", production: true },
    ],
  },
  {
    name: "Systems and data",
    items: [
      { title: "REST API for ERP and OMS", production: true },
      {
        title: "Monitoring and observability added to systems",
        production: true,
      },
      {
        title:
          "Automation without AI, real time inventory updates across all marketplace channels",
        production: true,
      },
      { title: "Custom SQL queries for reporting", production: true },
      // In his capacity, and not shipped. So it has no mark, and no words
      // may say it ran in production.
      {
        title:
          "Large data warehouse ETLs for Databricks or Snowflake, and then using that as the context or data for an internal company chat bot with RAG or LangChain",
        production: false,
      },
    ],
  },
];
