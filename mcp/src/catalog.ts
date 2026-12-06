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
  /** The question. {station} is the step's station, by its label. */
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
const POLICY = "app/Policies/PriorAuthorizationPolicy.php";
const TROUBLES = "tests/Feature/TroublesTest.php";
const FAILING = "tests/Feature/FailingRunTest.php";
const MORE = "tests/Feature/MoreTroublesTest.php";
const EVEN_MORE = "tests/Feature/EvenMoreTroublesTest.php";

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
        label: "If it asks for too long a wait, stop and tell a person.",
        trouble: [
          {
            caption: "{station} asks for a long wait.",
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
      "{station} has no record for this, or has two. What should happen?",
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
    id: "agent-down",
    applies: "agent",
    question:
      "The model behind the agent at {station} is down. What should happen?",
    label: "The model is down",
    answers: [
      {
        id: "retry-then-person",
        label: "Try again a little later, then stop and tell a person.",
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
            caption: "It tries again later. Still nothing.",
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
          what: "When the model is down, the job tries again with its own tries, then stops and a person hears.",
        },
        test: {
          file: EVEN_MORE,
          name: "test_when_the_model_is_down_the_job_tries_again_then_tells_a_person",
        },
      },
    ],
  },
  {
    id: "agent-refuses",
    applies: "agent",
    question:
      "The agent at {station} won't answer this one. What should happen?",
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
    question:
      "One run at {station} would cost more than you set. What should happen?",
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
    question: "Which details may the agent at {station} read?",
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
    id: "sign-late",
    applies: "sign",
    question: "Nobody signs at {station} in time. What should happen?",
    label: "Nobody signs in time",
    answers: [
      {
        id: "mark-late",
        label: "After a set time, mark it late and tell a person.",
        recommended: true,
        reason: "Something waiting quietly is something nobody sends.",
        trouble: [
          { caption: "Nobody has signed yet.", verb: "wait", at: "step" },
          {
            caption: "It is marked late, and a person hears.",
            verb: "alert",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: "app/Console/Commands/CheckSignatures.php",
          symbol: "public function handle",
          what: "Every hour a check marks anything unsigned past its time as late, and a person hears.",
        },
        test: {
          file: MORE,
          name: "test_a_letter_unsigned_past_its_time_is_marked_overdue_and_a_person_hears",
        },
      },
    ],
  },
  {
    id: "sign-no",
    applies: "sign",
    question: "The person at {station} says no. What should happen?",
    label: "The signer says no",
    answers: [
      {
        id: "stop",
        label: "Stop. Nothing is sent, and the reason is kept.",
        recommended: true,
        reason: "A no from the person who signs is the answer.",
        trouble: [
          {
            caption: "The person who signs says no.",
            verb: "sign",
            at: "step",
          },
          {
            caption: "It stops. Nothing goes out.",
            verb: "refuse",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: RUN,
          symbol: "public static function decline",
          what: "The signer can say no, with one of a short list of reasons, and nothing is ever sent after.",
        },
        test: {
          file: MORE,
          name: "test_a_signer_who_says_no_stops_the_letter_and_nothing_is_sent",
        },
      },
    ],
  },
  {
    id: "sign-change",
    applies: "sign",
    question: "The person at {station} asks for a change. What should happen?",
    label: "The signer asks for a change",
    answers: [
      {
        id: "redo",
        label: "Do it again from that step, and ask for a new signature.",
        recommended: true,
        reason: "What they sign must be what goes out.",
        trouble: [
          {
            caption: "The person who signs asks for a change.",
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
    question: "The line at {station} is busy. What should happen?",
    label: "The line is busy",
    answers: [
      {
        id: "try-later",
        label: "Try again a little later, a few times.",
        recommended: true,
        reason: "A busy line is usually free in a minute.",
        trouble: [
          { caption: "The line is busy.", verb: "wait", at: "step" },
          {
            caption: "It tries again a little later, and it goes.",
            verb: "retry",
            at: "step",
          },
        ],
        ends: "stop",
        code: {
          file: "app/PriorAuth/SendLetter.php",
          symbol: "public $backoff",
          what: "A send that finds the line busy waits its turn and tries again, with its own tries and waits.",
        },
        test: {
          file: EVEN_MORE,
          name: "test_a_busy_fax_line_is_tried_again_later",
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
