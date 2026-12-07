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

/**
 * One beat of the trouble an answer adds. Its caption and tape lines take
 * the same marks as a question: see fill in failure-plan.ts.
 */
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
  | "run-who"
  | "run-how"
  | "start"
  | "timer"
  | "read"
  | "agent"
  | "sign"
  | "out"
  | "out-signed"
  | "out-second"
  | "run-stuck"
  | "run-record";

export interface Entry {
  id: string;
  applies: Applies;
  /**
   * The question. Its marks are filled from the script: {station}, the
   * step's station by its label, {thing} and {a thing}, what the work is
   * about, {signer}, who signs, and {line}, the way out that can be busy.
   * {Signer} and {Line} start a sentence.
   */
  question: string;
  /** The trouble's name in the Break it tray. */
  label: string;
  answers: Answer[];
}

/**
 * Direction/21: an entry is a safeguard or a call. A safeguard has one safe
 * answer, and is built in. Nobody is asked. A call has two or more real
 * answers, and is the visitor's to make. A setting is an answer for each of
 * its values, so it makes a call.
 */
export const kindOf = (entry: Entry): "call" | "safeguard" =>
  entry.answers.length >= 2 ? "call" : "safeguard";

const RUN = "app/PriorAuth/PriorAuthRun.php";
const SEND = "app/PriorAuth/SendLetter.php";
const CHECK = "app/Console/Commands/CheckSignatures.php";
const ALERTS = "app/PriorAuth/Alerts.php";
const STUCK = "app/Notifications/StepStuck.php";
const SETTINGS = "tests/Feature/SettingsTest.php";
const POLICY = "app/Policies/PriorAuthorizationPolicy.php";
const TROUBLES = "tests/Feature/TroublesTest.php";
const FAILING = "tests/Feature/FailingRunTest.php";
const MORE = "tests/Feature/MoreTroublesTest.php";
const EVEN_MORE = "tests/Feature/EvenMoreTroublesTest.php";

export const CATALOG: readonly Entry[] = [
  // Direction/21 and 22: who hears when a job needs a person, then how.
  // They come first, and every "tell a person" names the role chosen.
  {
    id: "who-hears",
    applies: "run-who",
    question: "When {a thing} needs a person, who should hear about it?",
    label: "Who hears",
    answers: [
      {
        id: "in-charge",
        label: "The person in charge of this.",
        recommended: true,
        reason:
          "One person sees every problem, and nothing waits on whoever is away.",
        trouble: [
          { caption: "This {thing} needs someone.", verb: "ask", at: "agent" },
          {
            caption: "The person in charge hears.",
            verb: "alert",
            at: "agent",
          },
        ],
        ends: "stop",
        code: {
          file: ALERTS,
          symbol: "public static function people",
          what: "An alert reaches the person who started the job, or whoever holds the role in charge, as the plan's setting says. Roles only, never a name.",
        },
        test: {
          file: SETTINGS,
          name: "test_an_alert_reaches_the_role_the_plan_names",
        },
      },
      {
        id: "starter",
        label: "Whoever started it.",
        trouble: [
          { caption: "This {thing} needs someone.", verb: "ask", at: "agent" },
          {
            caption: "The person who started it hears.",
            verb: "alert",
            at: "agent",
          },
        ],
        ends: "stop",
        code: {
          file: ALERTS,
          symbol: "public static function people",
          what: "An alert reaches the person who started the job, or whoever holds the role in charge, as the plan's setting says. Roles only, never a name.",
        },
        test: {
          file: SETTINGS,
          name: "test_an_alert_reaches_the_role_the_plan_names",
        },
      },
    ],
  },
  {
    id: "how-hears",
    applies: "run-how",
    question: "How should they hear?",
    label: "How they hear",
    answers: [
      {
        id: "email",
        label: "Email.",
        trouble: [
          { caption: "They hear by email.", verb: "alert", at: "agent" },
        ],
        ends: "stop",
        code: {
          file: STUCK,
          symbol: "public function via",
          what: "Each alert goes only by the ways the plan's setting lists.",
        },
        test: {
          file: SETTINGS,
          name: "test_an_alert_goes_only_by_the_ways_the_plan_names",
        },
      },
      {
        id: "text",
        label: "Text.",
        trouble: [
          { caption: "They hear by text.", verb: "alert", at: "agent" },
        ],
        ends: "stop",
        code: {
          file: STUCK,
          symbol: "public function via",
          what: "Each alert goes only by the ways the plan's setting lists.",
        },
        test: {
          file: SETTINGS,
          name: "test_an_alert_goes_only_by_the_ways_the_plan_names",
        },
      },
      {
        id: "chat",
        label: "Chat, such as Slack or Teams.",
        trouble: [
          { caption: "They hear in chat.", verb: "alert", at: "agent" },
        ],
        ends: "stop",
        code: {
          file: STUCK,
          symbol: "public function via",
          what: "Each alert goes only by the ways the plan's setting lists.",
        },
        test: {
          file: SETTINGS,
          name: "test_an_alert_goes_only_by_the_ways_the_plan_names",
        },
      },
      {
        id: "email-and-text",
        label: "Email and text.",
        recommended: true,
        reason: "Email keeps a record. A text gets seen.",
        trouble: [
          {
            caption: "They hear by email and text.",
            verb: "alert",
            at: "agent",
          },
        ],
        ends: "stop",
        code: {
          file: STUCK,
          symbol: "public function via",
          what: "Each alert goes only by the ways the plan's setting lists.",
        },
        test: {
          file: SETTINGS,
          name: "test_an_alert_goes_only_by_the_ways_the_plan_names",
        },
      },
    ],
  },
  {
    id: "start-twice",
    applies: "start",
    question: "The same {thing} is started twice. What should happen?",
    label: "Started twice",
    answers: [
      {
        id: "once",
        label: "Do it once. The second start does nothing new.",
        recommended: true,
        reason: "People click twice, and systems send things twice.",
        trouble: [
          {
            caption: "The same {thing} comes in twice.",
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
      "Someone who isn't allowed to tries to start {a thing} at {station}. What should happen?",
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
    id: "timer-overlap",
    applies: "timer",
    question:
      "The next timed run at {station} is due while the last one is still going. What should happen?",
    label: "A run is due while one still goes",
    answers: [
      {
        id: "wait",
        label: "Wait. Two runs never go at once.",
        recommended: true,
        reason: "Two runs at once can do the same work twice.",
        trouble: [
          {
            caption: "The next run is due, but the last one is still going.",
            verb: "wait",
            at: "step",
          },
          {
            caption: "It waits. Two runs never go at once.",
            verb: "stamp",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: "app/Console/Commands/RunDue.php",
          symbol: "->lock('prior-auth:run-due'",
          what: "The timed run takes a lock before it starts, so a second one can't start while the first still goes.",
        },
        test: {
          file: EVEN_MORE,
          name: "test_a_timed_run_never_starts_while_the_last_is_still_going",
        },
      },
    ],
  },
  {
    id: "timer-missed",
    applies: "timer",
    question:
      "The machine was off when a timed run at {station} was due. What should happen?",
    label: "A timed run was missed",
    answers: [
      {
        id: "catch-up",
        label: "Run once to catch up, and say so.",
        recommended: true,
        reason: "Many missed times still leave one job to do, not many.",
        trouble: [
          {
            caption: "The machine was off when the run was due.",
            verb: "wait",
            at: "step",
          },
          {
            caption: "It runs once to catch up, and says so.",
            verb: "press",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: "app/Console/Commands/RunDue.php",
          symbol: "catch-up",
          what: "On start, a run that was missed while the machine was off runs once, and the record says it caught up.",
        },
        test: {
          file: EVEN_MORE,
          name: "test_a_missed_timed_run_runs_once_to_catch_up_and_says_so",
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
        id: "three-tries",
        label: "Try 3 times over ten minutes, then stop and tell a person.",
        recommended: true,
        reason:
          "Most outages are short. If it stays down, a person finishes the job.",
        trouble: [
          { caption: "{station} doesn't answer.", verb: "wait", at: "system" },
          {
            caption: "It tries 3 times over ten minutes. Still no answer.",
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
          symbol: "private function tryAgainLater",
          what: "The records system's tries and waits come from the plan's setting, retry.ehr. When they run out, the job stops and a person hears.",
        },
        test: {
          file: SETTINGS,
          name: "test_the_records_system_is_tried_as_often_and_as_far_apart_as_the_plan_sets",
        },
      },
      {
        id: "five-tries",
        label: "Try 5 times over an hour, then stop and tell a person.",
        trouble: [
          { caption: "{station} doesn't answer.", verb: "wait", at: "system" },
          {
            caption: "It tries 5 times over an hour. Still no answer.",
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
          symbol: "private function tryAgainLater",
          what: "The records system's tries and waits come from the plan's setting, retry.ehr. When they run out, the job stops and a person hears.",
        },
        test: {
          file: SETTINGS,
          name: "test_the_records_system_is_tried_as_often_and_as_far_apart_as_the_plan_sets",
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
        label: "Give up on that try after 5 seconds, then try once more.",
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
          what: "Each ask waits 5 seconds for an answer, as the config says. Past it, the step is marked stuck and tried again after a short wait.",
        },
        test: {
          file: FAILING,
          name: "test_the_stuck_request_is_watched_alerted_retried_and_the_job_goes_on",
        },
      },
      {
        id: "wait-longer",
        label:
          "Wait longer than 5 seconds for an answer before giving up on a try.",
        trouble: [
          {
            caption: "{station} is slow to answer.",
            verb: "wait",
            at: "system",
          },
          {
            caption: "It waits longer than 5 seconds, and the answer comes.",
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
    id: "read-pass",
    applies: "read",
    question: "{station} turns the job's pass away. What should happen?",
    label: "{station} turns the pass away",
    answers: [
      {
        id: "renew",
        label: "Stop, and tell a person to renew the pass.",
        recommended: true,
        reason: "Trying again with a pass that's no good only gets it locked.",
        trouble: [
          {
            caption: "{station} turns the pass away.",
            verb: "refuse",
            at: "system",
          },
          {
            caption: "It stops. A person must renew the pass.",
            verb: "alert",
            at: "system",
            again: true,
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "private function refusedAccess",
          what: "When the system turns the pass away, the job stops without trying again, and a person hears they must renew it.",
        },
        test: {
          file: MORE,
          name: "test_when_the_ehr_turns_the_pass_away_the_job_stops_and_asks_a_person_to_renew_it",
        },
      },
    ],
  },
  {
    id: "read-wait",
    applies: "read",
    question: "{station} is busy and asks the job to wait. What should happen?",
    label: "{station} asks it to wait",
    answers: [
      {
        id: "wait-as-asked",
        label: "Wait as long as it asks, then try again.",
        recommended: true,
        reason: "Asking again right away only makes the wait longer.",
        trouble: [
          {
            caption: "{station} asks the job to wait.",
            verb: "wait",
            at: "system",
          },
          {
            caption: "It waits as long as it was asked, then tries again.",
            verb: "retry",
            at: "system",
          },
        ],
        ends: "next",
        code: {
          file: RUN,
          symbol: "private function askedToWait",
          what: "The job waits as long as the system asks, then tries again.",
        },
        test: {
          file: MORE,
          name: "test_when_the_ehr_says_wait_the_job_waits_as_long_as_it_was_told_then_tries_again",
        },
      },
      {
        id: "stop-if-long",
        label:
          "If it asks to wait more than 60 seconds, stop and tell a person.",
        trouble: [
          {
            caption: "{station} asks it to wait more than 60 seconds.",
            verb: "wait",
            at: "system",
          },
          {
            caption: "The wait is too long, so it stops and tells a person.",
            verb: "alert",
            at: "system",
            again: true,
          },
        ],
        ends: "stop",
        code: {
          file: "config/prior-auth.php",
          symbol: "max_wait_seconds",
          what: "The longest wait the job takes is one setting. Past it, the job stops and says so.",
        },
        test: {
          file: MORE,
          name: "test_a_wait_longer_than_the_limit_stops_the_job_and_tells_a_person",
        },
      },
    ],
  },
  {
    id: "read-which",
    applies: "read",
    question:
      "{station} has no record for this {thing}, or has two. What should happen?",
    label: "No record, or two, at {station}",
    answers: [
      {
        id: "ask-which",
        label: "Stop and ask a person. Never pick one.",
        recommended: true,
        reason: "A guess could put one person's details on another's paper.",
        trouble: [
          {
            caption: "{station} has no record, or two.",
            verb: "look",
            at: "agent",
            from: "system",
          },
          {
            caption: "It stops and asks a person. It picks neither.",
            verb: "ask",
            at: "agent",
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "private function notOneRecord",
          what: "With no record or more than one, the job stops for a person and picks none.",
        },
        test: {
          file: MORE,
          name: "test_when_the_ehr_has_two_records_the_job_stops_for_a_person_and_picks_neither",
        },
      },
    ],
  },
  {
    id: "read-shape",
    applies: "read",
    question:
      "{station} answers in a shape nobody expected. What should happen?",
    label: "{station} answers oddly",
    answers: [
      {
        id: "ask-person",
        label: "Stop and ask a person. Read nothing from it.",
        recommended: true,
        reason:
          "An answer that looks wrong can put the wrong thing in the wrong box.",
        trouble: [
          {
            caption: "{station} answers in a shape nobody expected.",
            verb: "look",
            at: "agent",
            from: "system",
          },
          {
            caption: "It stops and asks a person. It reads nothing from it.",
            verb: "ask",
            at: "agent",
          },
        ],
        ends: "stop",
        code: {
          file: "app/PriorAuth/HttpEhr.php",
          symbol: "private function plainStrings",
          what: "Each answer is checked for its shape before anything reads it. A wrong one stops the job for a person.",
        },
        test: {
          file: EVEN_MORE,
          name: "test_an_answer_in_the_wrong_shape_stops_the_job_for_a_person",
        },
      },
    ],
  },
  {
    id: "agent-blank",
    applies: "agent",
    question: "The agent's answer leaves a blank. What should happen?",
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
    id: "agent-down",
    applies: "agent",
    question: "The model behind the agent is down. What should happen?",
    label: "The model is down",
    answers: [
      {
        id: "three-tries",
        label: "Try 3 times over ten minutes, then stop and tell a person.",
        recommended: true,
        reason:
          "Most outages are short. If it stays down, a person finishes the job.",
        trouble: [
          {
            caption: "The model behind the agent doesn't answer.",
            verb: "wait",
            at: "agent",
          },
          {
            caption: "It tries 3 times over ten minutes. Still no answer.",
            verb: "retry",
            at: "agent",
            again: true,
          },
          {
            caption: "It stops and tells a person to finish it.",
            verb: "alert",
            at: "agent",
            again: true,
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "private function modelDown",
          what: "The model's tries and waits come from the plan's setting, retry.model. When they run out, the job stops and a person hears.",
        },
        test: {
          file: SETTINGS,
          name: "test_the_model_is_tried_as_often_and_as_far_apart_as_the_plan_sets",
        },
      },
      {
        id: "five-tries",
        label: "Try 5 times over an hour, then stop and tell a person.",
        trouble: [
          {
            caption: "The model behind the agent doesn't answer.",
            verb: "wait",
            at: "agent",
          },
          {
            caption: "It tries 5 times over an hour. Still no answer.",
            verb: "retry",
            at: "agent",
            again: true,
          },
          {
            caption: "It stops and tells a person to finish it.",
            verb: "alert",
            at: "agent",
            again: true,
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "private function modelDown",
          what: "The model's tries and waits come from the plan's setting, retry.model. When they run out, the job stops and a person hears.",
        },
        test: {
          file: SETTINGS,
          name: "test_the_model_is_tried_as_often_and_as_far_apart_as_the_plan_sets",
        },
      },
    ],
  },
  {
    id: "agent-refuses",
    applies: "agent",
    question: "The agent won't answer this one. What should happen?",
    label: "The agent won't answer",
    answers: [
      {
        id: "hand-over",
        label: "Stop and hand it to a person.",
        recommended: true,
        reason: "Asking again rarely changes a no, and a person can decide.",
        trouble: [
          {
            caption: "The agent won't answer this one.",
            verb: "work",
            at: "agent",
          },
          {
            caption: "It stops and hands it to a person.",
            verb: "ask",
            at: "agent",
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "private function modelRefused",
          what: "When the model won't answer, the job stops for a person, with no try again.",
        },
        test: {
          file: EVEN_MORE,
          name: "test_when_the_model_will_not_answer_the_job_stops_for_a_person",
        },
      },
    ],
  },
  {
    id: "agent-cost",
    applies: "agent",
    question: "One run would cost more than you set. What should happen?",
    label: "A run would cost too much",
    answers: [
      {
        id: "stop-first",
        label: "Stop before asking the model, and tell a person.",
        recommended: true,
        reason:
          "A limit only helps if it stops the spending before it happens.",
        trouble: [
          {
            caption: "This run would cost more than the limit.",
            verb: "wait",
            at: "agent",
          },
          {
            caption: "It stops before asking, and a person hears.",
            verb: "alert",
            at: "agent",
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "ModelCostOverLimit",
          what: "The job works out what asking would cost, and stops before asking when that is over the limit.",
        },
        test: {
          file: EVEN_MORE,
          name: "test_a_run_that_would_cost_more_than_the_limit_stops_and_tells_a_person",
        },
      },
    ],
  },
  {
    id: "agent-sees",
    applies: "agent",
    question: "Which details may the agent read?",
    label: "What the agent may read",
    answers: [
      {
        id: "only-needed",
        label: "Only the details it needs. Nothing else reaches it.",
        recommended: true,
        reason: "What a model never sees, it can never repeat.",
        trouble: [
          {
            caption: "The agent is handed only the details it may read.",
            verb: "work",
            at: "agent",
          },
          {
            caption: "Nothing else reaches it.",
            verb: "look",
            at: "agent",
            from: "first",
          },
        ],
        ends: "stop",
        code: {
          file: "config/prior-auth.php",
          symbol: "'may_read'",
          what: "One list says which details the model may read, and the job hands it only those.",
        },
        test: {
          file: EVEN_MORE,
          name: "test_the_model_is_handed_only_the_fields_it_may_read",
        },
      },
    ],
  },
  {
    id: "sign-who",
    applies: "sign",
    question: "Someone other than {signer} tries to sign. What should happen?",
    label: "The wrong person signs",
    answers: [
      {
        id: "only-named",
        label: "Refuse it. Only {signer} may sign.",
        recommended: true,
        reason: "A signature means a person stands behind what goes out.",
        trouble: [
          { caption: "Someone else tries to sign.", verb: "sign", at: "step" },
          {
            caption: "It is refused. Only {signer} may sign.",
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
    id: "sign-late",
    applies: "sign",
    question: "{Signer} doesn't sign in time. What should happen?",
    label: "Nobody signs in time",
    answers: [
      {
        id: "four-hours",
        label: "After 4 hours, mark it late and tell a person.",
        trouble: [
          {
            caption: "{Signer} doesn't sign within 4 hours.",
            verb: "wait",
            at: "step",
          },
          {
            caption: "It is marked late, and a person hears.",
            verb: "alert",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: CHECK,
          symbol: "sign_within_hours",
          what: "Every hour a check marks anything unsigned for longer than the plan's setting as late, and a person hears.",
        },
        test: {
          file: SETTINGS,
          name: "test_a_letter_is_marked_late_after_the_hours_the_plan_sets",
        },
      },
      {
        id: "one-day",
        label: "After 1 day, mark it late and tell a person.",
        recommended: true,
        reason: "Something waiting quietly is something nobody sends.",
        trouble: [
          {
            caption: "{Signer} doesn't sign within 1 day.",
            verb: "wait",
            at: "step",
          },
          {
            caption: "It is marked late, and a person hears.",
            verb: "alert",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: CHECK,
          symbol: "sign_within_hours",
          what: "Every hour a check marks anything unsigned for longer than the plan's setting as late, and a person hears.",
        },
        test: {
          file: SETTINGS,
          name: "test_a_letter_is_marked_late_after_the_hours_the_plan_sets",
        },
      },
      {
        id: "two-days",
        label: "After 2 days, mark it late and tell a person.",
        trouble: [
          {
            caption: "{Signer} doesn't sign within 2 days.",
            verb: "wait",
            at: "step",
          },
          {
            caption: "It is marked late, and a person hears.",
            verb: "alert",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: CHECK,
          symbol: "sign_within_hours",
          what: "Every hour a check marks anything unsigned for longer than the plan's setting as late, and a person hears.",
        },
        test: {
          file: SETTINGS,
          name: "test_a_letter_is_marked_late_after_the_hours_the_plan_sets",
        },
      },
    ],
  },
  {
    id: "sign-no",
    applies: "sign",
    question: "{Signer} says no. What should happen?",
    label: "The signer says no",
    answers: [
      {
        id: "tell-starter",
        label: "Stop. Nothing is sent. The person who started it hears why.",
        recommended: true,
        reason: "The person who started it knows the case best.",
        trouble: [
          {
            caption: "{Signer} says no.",
            verb: "sign",
            at: "step",
          },
          {
            caption:
              "It stops. Nothing goes out. The person who started it hears why.",
            verb: "refuse",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "sign_no_tells",
          what: "A no stops the letter for good, and the people the plan's setting names are told why.",
        },
        test: {
          file: SETTINGS,
          name: "test_a_no_is_told_to_the_role_the_plan_names",
        },
      },
      {
        id: "tell-in-charge",
        label: "Stop. Nothing is sent. The person in charge hears why.",
        trouble: [
          {
            caption: "{Signer} says no.",
            verb: "sign",
            at: "step",
          },
          {
            caption:
              "It stops. Nothing goes out. The person in charge hears why.",
            verb: "refuse",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "sign_no_tells",
          what: "A no stops the letter for good, and the people the plan's setting names are told why.",
        },
        test: {
          file: SETTINGS,
          name: "test_a_no_is_told_to_the_role_the_plan_names",
        },
      },
      {
        id: "tell-both",
        label: "Stop. Nothing is sent. Both of them hear why.",
        trouble: [
          {
            caption: "{Signer} says no.",
            verb: "sign",
            at: "step",
          },
          {
            caption: "It stops. Nothing goes out. Both of them hear why.",
            verb: "refuse",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "sign_no_tells",
          what: "A no stops the letter for good, and the people the plan's setting names are told why.",
        },
        test: {
          file: SETTINGS,
          name: "test_a_no_is_told_to_the_role_the_plan_names",
        },
      },
    ],
  },
  {
    id: "sign-change",
    applies: "sign",
    question: "{Signer} asks for a change. What should happen?",
    label: "The signer asks for a change",
    answers: [
      {
        id: "redo",
        label: "Do it again from that step, and ask for a new signature.",
        recommended: true,
        reason: "What they sign must be what goes out.",
        trouble: [
          {
            caption: "{Signer} asks for a change.",
            verb: "sign",
            at: "step",
          },
          {
            caption: "It is done again, and the old signature is cleared.",
            verb: "work",
            at: "agent",
          },
          { caption: "It is signed again.", verb: "sign", at: "step" },
        ],
        ends: "next",
        code: {
          file: RUN,
          symbol: "public static function redoFrom",
          what: "A change asked for does the work again from that step and clears the signature. Nothing goes out until it is signed again.",
        },
        test: {
          file: MORE,
          name: "test_a_change_asked_for_drafts_the_letter_again_and_clears_the_signature",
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
    id: "send-busy",
    applies: "out",
    question: "{Line} is busy. What should happen?",
    label: "The line is busy",
    answers: [
      {
        id: "three-tries",
        label: "Try 3 times over ten minutes, then tell a person.",
        recommended: true,
        reason:
          "A busy line is free again soon, and a person hears if it never is.",
        trouble: [
          { caption: "{Line} is busy.", verb: "wait", at: "step" },
          {
            caption: "It tries again, 3 times over ten minutes, and it goes.",
            verb: "retry",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: SEND,
          symbol: "prior-auth.retry.send",
          what: "A send that finds the line busy tries again with the plan's setting, retry.send. When the tries run out, a person hears.",
        },
        test: {
          file: SETTINGS,
          name: "test_a_busy_line_is_tried_as_often_and_as_far_apart_as_the_plan_sets",
        },
      },
      {
        id: "five-tries",
        label: "Try 5 times over an hour, then tell a person.",
        trouble: [
          { caption: "{Line} is busy.", verb: "wait", at: "step" },
          {
            caption: "It tries again, 5 times over an hour, and it goes.",
            verb: "retry",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: SEND,
          symbol: "prior-auth.retry.send",
          what: "A send that finds the line busy tries again with the plan's setting, retry.send. When the tries run out, a person hears.",
        },
        test: {
          file: SETTINGS,
          name: "test_a_busy_line_is_tried_as_often_and_as_far_apart_as_the_plan_sets",
        },
      },
    ],
  },
  {
    id: "send-bounce",
    applies: "out",
    question: "What goes out from {station} bounces back. What should happen?",
    label: "It bounces back",
    answers: [
      {
        id: "tell-person",
        label: "Stop and tell a person.",
        recommended: true,
        reason:
          "A bounce means the address is wrong, and trying again won't fix it.",
        trouble: [
          { caption: "It bounces back.", verb: "refuse", at: "step" },
          {
            caption: "It stops, and a person hears.",
            verb: "alert",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "private static function bounced",
          what: "A bounce stops the send, and a person hears.",
        },
        test: {
          file: EVEN_MORE,
          name: "test_a_bounced_email_stops_and_tells_a_person",
        },
      },
    ],
  },
  {
    id: "send-place",
    applies: "out",
    question:
      "Something from {station} is about to go to a place that isn't on your list. What should happen?",
    label: "The wrong place",
    answers: [
      {
        id: "never",
        label: "Never send it. Only places on the list.",
        recommended: true,
        reason: "A letter in the wrong hands can't be called back.",
        trouble: [
          {
            caption: "It is about to go to a place not on the list.",
            verb: "wait",
            at: "step",
          },
          { caption: "It is never sent.", verb: "refuse", at: "step" },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "private static function refuseUnlistedPlace",
          what: "Before anything goes out, the place is checked against a list. A place not on it is refused.",
        },
        test: {
          file: EVEN_MORE,
          name: "test_a_letter_to_a_place_not_on_the_list_is_never_sent",
        },
      },
    ],
  },
  {
    id: "send-half",
    applies: "out-second",
    question:
      "The first part went out, and then the part at {station} fails. What should happen?",
    label: "Half of it went",
    answers: [
      {
        id: "only-the-rest",
        label: "Keep what went, and try only the part that failed.",
        recommended: true,
        reason: "Sending the first part again would send it twice.",
        trouble: [
          {
            caption: "The first part went, and this part fails.",
            verb: "wait",
            at: "step",
          },
          {
            caption:
              "It tries only this part again. The first is never sent twice.",
            verb: "retry",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "public static function deliver",
          what: "Each part is marked done when it goes. A later try skips the parts that are done.",
        },
        test: {
          file: EVEN_MORE,
          name: "test_a_later_try_sends_only_the_part_that_failed",
        },
      },
    ],
  },
  {
    id: "run-stuck",
    applies: "run-stuck",
    question:
      "One {thing} gets stuck partway, at {station}. What should happen?",
    label: "The job is stuck",
    answers: [
      {
        id: "tell-all",
        label: "Mark it stuck, and tell a person.",
        recommended: true,
        reason: "A stuck job nobody hears about is a job nobody finishes.",
        trouble: [
          {
            caption: "The {thing} is stuck at {station}.",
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
      "Later, someone asks what happened to one {thing}. What should they find?",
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
