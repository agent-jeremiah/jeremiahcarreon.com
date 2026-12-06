// The failure catalog, from direction/16. This is the heart of the MCP
// server: what breaks, held in one place.
//
// For each kind of step, what can go wrong, and for each entry:
// - the question, in plain words, about the visitor's own step
// - the answers, one recommended and why
// - the trouble each answer adds to the script, and how it ends
// - the part of the Laravel sample that does it
// - the test in the sample that proves it
//
// Every entry maps to something the sample really does. A test reads each
// file and each test name below from samples/laravel-php. The entries the
// sample can't back yet are not here. They are listed for the owner in
// the agent's notes, until the sample gains code and tests for them.
//
// No trade word from our side: a visitor here knows their chore and not
// software. TRADE_WORDS is the list a test holds every word against.

/** Words the chat and the catalog never use first, from direction/16. */
export const TRADE_WORDS = [
  "api",
  "webhook",
  "retry policy",
  "idempotent",
  "idempotency",
  "queue",
  "endpoint",
  "payload",
] as const;

/** What a station is, for the plan: where the work starts, a system, and so on. */
export type Role = "start" | "system" | "agent" | "person" | "out" | "other";

/** Every kit object's role. A test holds that every object in every kit has one. */
export const ROLES: Readonly<Record<string, Role>> = {
  // The shared kit.
  "front-desk": "start",
  cabinet: "system",
  robot: "agent",
  "writing-desk": "person",
  "way-out": "out",
  "robot-counter": "agent",
  "label-printer": "out",
  // Data warehouse pipelines and a chat bot.
  sources: "system",
  "wash-arch": "agent",
  warehouse: "system",
  "card-catalog": "system",
  "chat-window": "start",
  // The eBay store agent.
  storefront: "start",
  shelf: "system",
  conveyor: "out",
  "person-desk": "person",
  // Real-time inventory sync.
  "count-shelf": "system",
  "gear-hub": "agent",
  "marketplace-a": "system",
  "marketplace-b": "system",
  "marketplace-c": "system",
  "waiting-tray": "other",
  // Monitoring and observability.
  "service-rack": "system",
  "dashboard-wall": "system",
  "on-call-phone": "person",
  // REST APIs for ERP and order management.
  "cart-store": "start",
  "api-gate": "agent",
  "erp-cabinet": "system",
  antenna: "out",
  "warehouse-building": "system",
  office: "system",
  // RMA photo review.
  "customer-phone": "start",
  "robot-bench": "agent",
  "rule-book": "system",
  chutes: "out",
  // Sales call analysis.
  "call-desk": "start",
  "robot-desk": "agent",
  "team-board": "out",
  // SQL reporting.
  asker: "start",
  database: "system",
  easel: "out",
  calendar: "other",
};

/** Where a beat of a trouble happens, by what it is to the step asked about. */
export type Where = "step" | "system" | "agent" | "first";

/** One beat of the trouble an answer adds. {station} is the step's station. */
export interface TroubleBeat {
  caption: string;
  verb: string;
  at: Where;
  from?: Where;
  again?: true;
  twice?: true;
  tape?: string[];
}

export interface Answer {
  id: string;
  label: string;
  recommended?: true;
  /** Why it is recommended. Only the recommended answer has one. */
  reason?: string;
  /** The trouble it adds, and how the run ends after it. */
  trouble: TroubleBeat[];
  ends: "stop" | "next" | "same";
  /** The part of the Laravel sample that does it. */
  code: { file: string; symbol: string; what: string };
  /** The test in the sample that proves it. */
  test: { file: string; name: string };
}

/** What a step must be for an entry to ask about it. */
export type Applies =
  | "start"
  | "read"
  | "agent"
  | "sign"
  | "out"
  | "out-signed"
  | "run-stuck"
  | "run-record";

export interface Entry {
  id: string;
  applies: Applies;
  /** The question. {station} is the step's station, by its label. */
  question: string;
  /** The trouble's name in the Break it tray. */
  label: string;
  answers: Answer[];
}

const RUN = "app/PriorAuth/PriorAuthRun.php";
const POLICY = "app/Policies/PriorAuthorizationPolicy.php";
const TROUBLES = "tests/Feature/TroublesTest.php";
const FAILING = "tests/Feature/FailingRunTest.php";

export const CATALOG: readonly Entry[] = [
  {
    id: "start-twice",
    applies: "start",
    question:
      "The same request comes in twice at {station}. What should happen?",
    label: "Started twice",
    answers: [
      {
        id: "once",
        label: "Do it once. The second start does nothing new.",
        recommended: true,
        reason: "People click twice, and systems send things twice.",
        trouble: [
          {
            caption: "The same request comes in twice.",
            verb: "press",
            at: "step",
            twice: true,
          },
          {
            caption: "The second one starts nothing new.",
            verb: "stamp",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: "app/Models/PriorAuthorization.php",
          symbol: "function startOnce",
          what: "The same key always finds the same job, so a second start begins nothing.",
        },
        test: {
          file: TROUBLES,
          name: "test_two_presses_with_the_same_key_make_one_request_one_letter_and_one_send",
        },
      },
    ],
  },
  {
    id: "start-person",
    applies: "start",
    question:
      "Someone who isn't allowed to tries to start it at {station}. What should happen?",
    label: "The wrong person starts it",
    answers: [
      {
        id: "turn-away",
        label: "Turn them away before anything else happens.",
        recommended: true,
        reason:
          "Nothing should be read or written for someone who may not ask.",
        trouble: [
          {
            caption: "Someone who may not start it tries.",
            verb: "press",
            at: "step",
          },
          {
            caption: "They are turned away. Nothing starts.",
            verb: "refuse",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: POLICY,
          symbol: "public function create",
          what: "The policy says who may start one, and the job checks it before anything else.",
        },
        test: {
          file: TROUBLES,
          name: "test_a_guest_is_refused_before_the_ehr_is_asked_and_before_any_model_reply_is_read",
        },
      },
    ],
  },
  {
    id: "read-down",
    applies: "read",
    question: "{station} doesn't answer at all. What should happen?",
    label: "{station} is down",
    answers: [
      {
        id: "retry-then-person",
        label: "Try again a little later, then stop and tell a person.",
        recommended: true,
        reason:
          "Most outages are short. If it stays down, a person finishes the job.",
        trouble: [
          { caption: "{station} doesn't answer.", verb: "wait", at: "system" },
          {
            caption: "It tries again later. Still no answer.",
            verb: "retry",
            at: "system",
            again: true,
          },
          {
            caption: "It stops and tells a person to finish it.",
            verb: "alert",
            at: "system",
            again: true,
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "public $tries",
          what: "The job's own tries and wait decide how often it tries again. When they run out, it stops and says so.",
        },
        test: {
          file: TROUBLES,
          name: "test_when_the_ehr_never_answers_the_job_stops_after_its_tries_and_says_so",
        },
      },
      {
        id: "person-now",
        label: "Stop at once and tell a person.",
        trouble: [
          { caption: "{station} doesn't answer.", verb: "wait", at: "system" },
          {
            caption: "It stops at once and tells a person.",
            verb: "alert",
            at: "system",
            again: true,
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "public $tries",
          what: "With tries set to one, the job stops on the first failure and says so.",
        },
        test: {
          file: FAILING,
          name: "test_the_job_sets_its_own_tries_and_backoff",
        },
      },
    ],
  },
  {
    id: "read-slow",
    applies: "read",
    question:
      "{station} is slow and doesn't answer in time. What should happen?",
    label: "{station} is slow",
    answers: [
      {
        id: "wait-then-retry",
        label: "Give up on that try after a set time, then try once more.",
        recommended: true,
        reason: "A slow answer usually comes on the next try.",
        trouble: [
          {
            caption: "{station} is slow to answer.",
            verb: "wait",
            at: "system",
          },
          {
            caption: "The step is marked stuck, and a person hears.",
            verb: "alert",
            at: "system",
          },
          {
            caption: "It tries once more, and the answer comes.",
            verb: "retry",
            at: "system",
          },
        ],
        ends: "next",
        code: {
          file: "app/PriorAuth/HttpEhr.php",
          symbol: "->timeout(",
          what: "Each ask has a set time to answer. Past it, the step is marked stuck and tried again after a short wait.",
        },
        test: {
          file: FAILING,
          name: "test_the_stuck_request_is_watched_alerted_retried_and_the_job_goes_on",
        },
      },
      {
        id: "wait-longer",
        label: "Wait longer for an answer before giving up on a try.",
        trouble: [
          {
            caption: "{station} is slow to answer.",
            verb: "wait",
            at: "system",
          },
          {
            caption: "It waits longer, as set, and the answer comes.",
            verb: "wait",
            at: "system",
          },
        ],
        ends: "next",
        code: {
          file: "config/prior-auth.php",
          symbol: "timeout_seconds",
          what: "How long each ask waits is one setting.",
        },
        test: {
          file: "tests/Feature/FrameworkPartsTest.php",
          name: "test_the_ehr_is_asked_through_the_http_client_with_a_timeout",
        },
      },
    ],
  },
  {
    id: "read-missing",
    applies: "read",
    question:
      "What {station} sends back is missing something the next step needs. What should happen?",
    label: "Missing from {station}",
    answers: [
      {
        id: "ask-person",
        label: "Stop and ask a person. Never guess.",
        recommended: true,
        reason: "A guess can go out under someone's name.",
        trouble: [
          {
            caption: "What came back is missing something.",
            verb: "look",
            at: "agent",
            from: "system",
          },
          {
            caption: "It stops and asks a person. It does not guess.",
            verb: "ask",
            at: "agent",
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "needs_review",
          what: "When a field is missing, the job stops in needs review and says which field.",
        },
        test: {
          file: TROUBLES,
          name: "test_a_record_without_a_field_the_letter_needs_stops_in_needs_review",
        },
      },
    ],
  },
  {
    id: "agent-blank",
    applies: "agent",
    question:
      "The agent's answer at {station} leaves a blank. What should happen?",
    label: "The agent leaves a blank",
    answers: [
      {
        id: "hold-back",
        label: "Hold it back, and let nothing with a blank go further.",
        recommended: true,
        reason: "Only a whole answer should move on.",
        trouble: [
          {
            caption: "The agent's answer leaves a blank.",
            verb: "work",
            at: "agent",
          },
          {
            caption: "It is held back, and a person fills the blank.",
            verb: "ask",
            at: "agent",
          },
        ],
        ends: "stop",
        code: {
          file: "app/PriorAuth/LetterTemplate.php",
          symbol: "was not picked",
          what: "A draft with a blank the agent didn't fill is refused before it goes on.",
        },
        test: {
          file: "tests/Feature/PartsTest.php",
          name: "test_a_letter_with_a_blank_that_was_not_picked_is_refused",
        },
      },
    ],
  },
  {
    id: "sign-who",
    applies: "sign",
    question:
      "Someone who isn't allowed to tries to sign at {station}. What should happen?",
    label: "The wrong person signs",
    answers: [
      {
        id: "only-named",
        label: "Refuse it. Only the named person may sign.",
        recommended: true,
        reason: "A signature means a person stands behind what goes out.",
        trouble: [
          { caption: "Someone else tries to sign.", verb: "sign", at: "step" },
          {
            caption: "It is refused. Only the named person may sign.",
            verb: "refuse",
            at: "step",
          },
        ],
        ends: "same",
        code: {
          file: POLICY,
          symbol: "public function sign",
          what: "The policy says who may sign, and the job checks it before the signature counts.",
        },
        test: {
          file: TROUBLES,
          name: "test_staff_may_not_sign_and_only_a_prescriber_may",
        },
      },
    ],
  },
  {
    id: "send-unsigned",
    applies: "out-signed",
    question:
      "Something reaches {station} before anyone has signed it. What should happen?",
    label: "Not signed yet",
    answers: [
      {
        id: "never",
        label: "Never send it. Only a signed one goes out.",
        recommended: true,
        reason: "Nothing leaves without a person standing behind it.",
        trouble: [
          {
            caption: "It reaches {station} with no signature.",
            verb: "wait",
            at: "step",
          },
          {
            caption: "It is never sent. It goes back to be signed.",
            verb: "refuse",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "LetterNotSigned",
          what: "The send step refuses anything that isn't signed.",
        },
        test: { file: TROUBLES, name: "test_an_unsigned_letter_is_never_sent" },
      },
    ],
  },
  {
    id: "send-twice",
    applies: "out",
    question:
      "The same thing could go out twice from {station}. What should happen?",
    label: "It could go out twice",
    answers: [
      {
        id: "once",
        label: "Send it once, whatever happens.",
        recommended: true,
        reason: "Twice looks careless, and it can cost money.",
        trouble: [
          {
            caption: "The same thing is about to go out again.",
            verb: "wait",
            at: "step",
          },
          {
            caption: "It goes once. The second is stopped.",
            verb: "stamp",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: "app/Models/PriorAuthorization.php",
          symbol: "function startOnce",
          what: "One key for each job means one send, even when the start comes twice.",
        },
        test: { file: TROUBLES, name: "test_a_signed_letter_is_sent_once" },
      },
    ],
  },
  {
    id: "run-stuck",
    applies: "run-stuck",
    question: "The job gets stuck partway, at {station}. What should happen?",
    label: "The job is stuck",
    answers: [
      {
        id: "tell-all",
        label: "Mark it stuck, and tell a person by chat, email, and text.",
        recommended: true,
        reason: "A stuck job nobody hears about is a job nobody finishes.",
        trouble: [
          {
            caption: "The job is stuck at {station}.",
            verb: "wait",
            at: "step",
          },
          {
            caption:
              "It is marked stuck. A person hears by chat, email, and text.",
            verb: "alert",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: "app/Notifications/StepStuck.php",
          symbol: "public function via",
          what: "One alert goes out three ways at once. It names the step, and never the person the job is about.",
        },
        test: {
          file: FAILING,
          name: "test_one_alert_goes_out_on_slack_mail_and_text_with_the_same_message",
        },
      },
    ],
  },
  {
    id: "run-record",
    applies: "run-record",
    question:
      "Later, someone asks what happened to one job. What should they find?",
    label: "Someone asks what happened",
    answers: [
      {
        id: "record",
        label: "A record of every step, that nobody can change.",
        recommended: true,
        reason: "It answers questions, and it shows what went out and when.",
        trouble: [
          {
            caption: "Later, someone asks what happened.",
            verb: "look",
            at: "agent",
            from: "first",
          },
          {
            caption:
              "Every step is on the record, and nothing on it has changed.",
            verb: "work",
            at: "agent",
            tape: ["Every step is on the record."],
          },
        ],
        ends: "stop",
        code: {
          file: "app/Models/LedgerEntry.php",
          symbol: "LedgerIsAppendOnly",
          what: "Every step writes a row, and a row can never be changed or deleted.",
        },
        test: {
          file: "tests/Feature/LedgerTest.php",
          name: "test_the_model_refuses_an_update",
        },
      },
    ],
  },
];
