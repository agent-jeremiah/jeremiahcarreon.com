// What the home page lists under "What I build", in the owner's order.
// It is what he can build, and not only what he has shipped. His words:
// "I want it to be like something in my capacity. I do not want to limit
// it to just what I have done in production." An item he has shipped is
// marked as in production.
//
// The items are his, relayed on 6 December 2026. The shorter names, the
// lines under three of them, and the two group names are the workstation
// session's wording of his list, kept to his meaning. He corrects them on
// the live page. An item gets a demo only when it has one.

export interface BuildItem {
  title: string;
  text?: string;
  demo?: string;
  /** True only for what he has shipped. */
  production: boolean;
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
        title: "Prior authorization letters",
        // From his description of the flow on 5 December 2026.
        text: "One button pulls a patient's details from the EHR and ends with a new prior authorization draft, ready to print, fax, or run again.",
        demo: "/demo/prior-authorization",
        production: true,
      },
      {
        title: "eBay store agent",
        text: "Runs the day-to-day work of a store.",
        production: true,
      },
      { title: "RMA photo review", production: true },
      { title: "Sales call analysis", production: true },
    ],
  },
  {
    name: "Systems and data",
    items: [
      { title: "REST APIs for ERP and order management", production: true },
      { title: "Monitoring and observability", production: true },
      {
        title: "Real-time inventory sync across marketplaces",
        text: "Automation with no AI in it.",
        production: true,
      },
      { title: "SQL reporting", production: true },
      // In his capacity, and not shipped. So it has no mark, and no words
      // may say it ran in production.
      {
        title: "Data warehouse pipelines and a company chat bot",
        text: "ETL into Databricks or Snowflake, and a chat bot that answers from that data.",
        production: false,
      },
    ],
  },
];
