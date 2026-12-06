// What the home page lists under "What I build", in the owner's order.
// The item names are his words, relayed on 6 December 2026. The two
// group names are the workstation session's reading of his list. An item
// gets a sentence and a demo only when he gives them, so most are names
// alone for now.

export interface BuildItem {
  title: string;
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
        // From his description of the flow on 5 December 2026.
        text: "One button pulls a patient's details from the EHR and ends with a new prior authorization draft, ready to print, fax, or run again.",
        demo: "/demo/prior-authorization",
      },
      { title: "eBay agent to manage entire store operations" },
      { title: "RMA image reviewer" },
      { title: "Sales call analyzer" },
    ],
  },
  {
    name: "Systems and data",
    items: [
      { title: "REST API for ERP and OMS" },
      { title: "Monitoring and observability added to systems" },
      {
        title:
          "Automation without AI, real time inventory updates across all marketplace channels",
      },
      { title: "Custom SQL queries for reporting" },
      // His ninth item, data warehouse ETLs for Databricks or Snowflake
      // feeding an internal chat bot, is not shipped yet. It stays off a
      // list of what he builds until it is.
    ],
  },
];
