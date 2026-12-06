// The stage page's one script: the drawer, and, where the page has it, a
// stage: prior authorization's with its code view, or one drawn from the
// kit. And the robot's eyes, on the title card and the badge. On
// /create, the chat.
import "./drawer";
import "./stages";
import "./present";
import "./panels";
// "Copy address" in the bar. Every page with the cabinet offers it.
import "./copy-address";
import "./robot-eyes";

// /create's chat, only on /create. It rides on this one script, so the
// pages share one file, and the home page loads none of the chat.
if (document.querySelector("[data-create]") !== null) void import("./create");
