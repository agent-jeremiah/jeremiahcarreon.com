"use strict";

// The page's only script. It talks to the program on this computer and
// nowhere else. Every POST carries the run's token in a header.
(function () {
  var token = document.querySelector('meta[name="overdue-token"]').content;
  var MAX_BYTES = 5 * 1024 * 1024;

  var state = { hook: false, overdue: 0, stopped: false, busy: false };

  function $(id) { return document.getElementById(id); }

  function say(id, text, kind) {
    var el = $(id);
    el.textContent = text || "";
    el.className = "status" + (kind ? " " + kind : "");
  }

  async function call(method, path, body, type) {
    var opts = { method: method, headers: {}, credentials: "same-origin", cache: "no-store" };
    if (method === "POST") {
      opts.headers["X-Overdue-Token"] = token;
      if (body !== undefined) {
        opts.body = body;
        opts.headers["Content-Type"] = type || "application/json";
      }
    }
    var res;
    try {
      res = await fetch(path, opts);
    } catch (e) {
      return { status: 0, data: { error: "The program is not running. Open it again to go on." } };
    }
    var data = {};
    try { data = await res.json(); } catch (e) { data = {}; }
    if (res.status === 403 && !data.error) {
      data.error = "The program did not accept this page. Close this tab and open the program again.";
    }
    return { status: res.status, data: data };
  }

  function showHook(label) {
    state.hook = !!label;
    $("hook-label").textContent = label || "";
    $("hook-saved").hidden = !label;
    $("hook-new").hidden = !!label;
    updateSend();
  }

  function updateSend() {
    var help;
    if (state.stopped) {
      help = "";
    } else if (state.overdue === 0 && !state.hook) {
      help = "Finish steps 1 and 2 first.";
    } else if (!state.hook) {
      help = "Finish step 2 first.";
    } else if (state.overdue === 0) {
      help = "Pick a file with overdue invoices in step 1 first.";
    } else {
      help = "Press the button to send the message in step 3 to your chat. This is the only button that sends the list.";
    }
    $("send-help").textContent = help;
    $("send").disabled = state.stopped || state.busy || !state.hook || state.overdue === 0;
  }

  function stopped(title, text) {
    state.stopped = true;
    $("working").hidden = true;
    $("stopped").hidden = false;
    $("stopped-title").textContent = title;
    $("stopped-text").textContent = text;
  }

  function cell(tr, text, right) {
    var td = document.createElement("td");
    td.textContent = text;
    if (right) td.className = "num-cell";
    tr.appendChild(td);
  }

  function showList(d) {
    $("list-empty").hidden = true;
    $("list").hidden = false;

    var parts = [d.rows + (d.rows === 1 ? " row read. " : " rows read. ")];
    if (d.overdue.length === 0) {
      parts.push("No invoices are past due, so there is nothing to send.");
    } else {
      parts.push(d.overdue.length + (d.overdue.length === 1 ? " invoice is" : " invoices are") + " past due, " + d.total + " in total.");
    }
    if (d.not_due) parts.push(" " + d.not_due + " not yet late enough.");
    if (d.paid) parts.push(" " + d.paid + " already paid.");
    if (d.skipped.length) parts.push(" " + d.skipped.length + " skipped.");
    $("list-summary").textContent = parts.join("");

    var body = $("list-rows");
    body.textContent = "";
    d.overdue.forEach(function (r) {
      var tr = document.createElement("tr");
      cell(tr, r.invoice);
      cell(tr, r.customer);
      cell(tr, r.amount, true);
      cell(tr, r.due);
      cell(tr, String(r.days_late), true);
      body.appendChild(tr);
    });
    $("table-wrap").hidden = d.overdue.length === 0;

    var ul = $("skipped-rows");
    ul.textContent = "";
    d.skipped.forEach(function (s) {
      var li = document.createElement("li");
      li.textContent = "Line " + s.line + ": " + s.reason;
      ul.appendChild(li);
    });
    $("skipped").hidden = d.skipped.length === 0;

    var twoWay = $("two-way-rows");
    twoWay.textContent = "";
    d.two_way_dates.forEach(function (t) {
      var li = document.createElement("li");
      li.textContent = "Line " + t.line + ": " + t.text + " was read as " + t.read + ".";
      twoWay.appendChild(li);
    });
    $("two-way").hidden = d.two_way_dates.length === 0;

    $("message").textContent = d.message;
    $("message-wrap").hidden = !d.message;

    var already = $("already");
    already.hidden = !d.already_sent;
    already.textContent = d.already_sent ? "You already sent this same list on " + d.sent_at + ". If you press Send, the program will ask before it sends it again." : "";

    state.overdue = d.overdue.length;
    $("confirm").hidden = true;
    say("send-status", "");
    updateSend();
  }

  function clearList() {
    state.overdue = 0;
    $("list").hidden = true;
    $("list-empty").hidden = false;
    $("already").hidden = true;
    updateSend();
  }

  async function loadState() {
    var r = await call("GET", "/api/state");
    if (r.status !== 200) {
      say("hook-status", r.data.error || "The program did not answer.", "bad");
      return;
    }
    showHook(r.data.webhook);
    if (r.data.webhook_error) say("hook-status", r.data.webhook_error, "bad");
  }

  $("file").addEventListener("change", async function () {
    var f = this.files && this.files[0];
    if (!f) return;
    if (f.size > MAX_BYTES) {
      clearList();
      say("file-status", "That file is bigger than 5 MB. Pick an export with fewer rows.", "bad");
      return;
    }
    say("file-status", "Reading the file…");
    var r = await call("POST", "/api/file", f, "text/csv");
    if (r.status !== 200) {
      clearList();
      say("file-status", r.data.error || "The file could not be read.", "bad");
      return;
    }
    say("file-status", "Read " + f.name + ". Nothing was sent. Check the list in step 3.", "ok");
    showList(r.data);
  });

  $("hook-save").addEventListener("click", async function () {
    var input = $("hook-input");
    var r = await call("POST", "/api/webhook", JSON.stringify({ url: input.value }));
    if (r.status !== 200) {
      say("hook-status", r.data.error || "The address could not be saved.", "bad");
      return;
    }
    input.value = "";
    showHook(r.data.label);
    say("hook-status", "Saved. You can send a test message to check it.", "ok");
  });

  $("hook-change").addEventListener("click", async function () {
    var r = await call("POST", "/api/webhook/forget");
    if (r.status !== 200) {
      say("hook-status", r.data.error || "The address could not be removed.", "bad");
      return;
    }
    showHook("");
    say("hook-status", "The old address is deleted. Paste the new one.");
    $("hook-input").focus();
  });

  $("hook-test").addEventListener("click", async function () {
    var btn = this;
    btn.disabled = true;
    say("hook-status", "Sending a test message…");
    var r = await call("POST", "/api/test");
    btn.disabled = false;
    if (r.status !== 200) {
      say("hook-status", r.data.error || "The test message did not go.", "bad");
      return;
    }
    say("hook-status", "The test message went. Check your chat for it.", "ok");
  });

  async function send(confirm) {
    state.busy = true;
    updateSend();
    $("confirm").hidden = true;
    say("send-status", "Sending…");
    var r = await call("POST", "/api/send", JSON.stringify({ confirm: confirm }));
    state.busy = false;
    if (r.status === 409 && r.data.need_confirm) {
      say("send-status", "");
      $("confirm-text").textContent = "You already sent this same list on " + r.data.sent_at + ". Do you want to send it again?";
      $("confirm").hidden = false;
      updateSend();
      return;
    }
    if (r.status !== 200) {
      say("send-status", r.data.error || "The message did not go.", "bad");
      updateSend();
      return;
    }
    stopped("Sent", "The message went to your chat and the run log has a line for it. The program stops in a few seconds. You can close this tab now.");
  }

  $("send").addEventListener("click", function () { send(false); });
  $("send-again").addEventListener("click", function () { send(true); });
  $("send-cancel").addEventListener("click", function () {
    $("confirm").hidden = true;
    say("send-status", "Nothing was sent.");
  });

  $("quit").addEventListener("click", async function () {
    await call("POST", "/api/quit");
    stopped("The program has stopped", "Nothing more will be sent. You can close this tab now.");
  });

  loadState();
  updateSend();
})();
