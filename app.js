"use strict";
const CFG = window.AI_OFFICE_CONFIG || {};
const $ = (id) => document.getElementById(id);
let mode = "single";
let meetingTurns = Number(sessionStorage.getItem("meeting_turns") || 4);
if (![4, 6, 8].includes(meetingTurns)) meetingTurns = 4;

const token = () => sessionStorage.getItem("session_token");

async function api(path, options = {}) {
  const res = await fetch((CFG.RELAY_URL || "").replace(/\/$/, "") + path, {
    ...options,
    headers: { "Content-Type": "application/json",
               ...(token() ? { Authorization: "Bearer " + token() } : {}),
               ...(options.headers || {}) },
  });
  if (res.status === 401) { logout(); throw new Error("401"); }
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

function logout() {
  sessionStorage.removeItem("session_token");
  $("app-view").hidden = true;
  $("login-view").hidden = false;
}

async function onGoogleCredential(response) {
  try {
    const data = await api("/api/auth/google", {
      method: "POST", body: JSON.stringify({ id_token: response.credential }),
    });
    sessionStorage.setItem("session_token", data.session_token); // sessionStorage only
    showApp();
  } catch (e) {
    $("login-note").textContent = "로그인에 실패했어요. 허용된 계정인지 확인하세요.";
  }
}

function initLogin() {
  if (!CFG.GOOGLE_CLIENT_ID || !CFG.RELAY_URL) {
    $("login-note").textContent =
      "config.js에 GOOGLE_CLIENT_ID와 RELAY_URL(Render 주소)을 먼저 넣어주세요.";
    return;
  }
  const wait = setInterval(() => {
    if (window.google && google.accounts) {
      clearInterval(wait);
      google.accounts.id.initialize({ client_id: CFG.GOOGLE_CLIENT_ID, callback: onGoogleCredential });
      google.accounts.id.renderButton($("google-btn"), { theme: "outline", size: "large" });
    }
  }, 200);
}

function showApp() {
  $("login-view").hidden = true;
  $("app-view").hidden = false;
  refreshFeed();
  pollReplies();
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function responder(item) { // who answers this item
  return item.source === "pickle"
    ? { cls: "pickle", name: "피클 AI" }
    : { cls: "muse", name: "메타 뮤즈" };
}

function renderItems(el, items) {
  el.innerHTML = "";
  for (const item of items) {
    const isMeeting = item.meeting_id && item.meeting_turns >= 2;
    if (isMeeting && item.turn_index >= 2) {
      // Relay turns fold into a one-line centre badge, no yellow bubble.
      const b = document.createElement("div");
      b.className = "badge";
      b.textContent = `🤝 회의 ${item.turn_index}/${item.meeting_turns} · ${responder(item).name}에게 전달 중`;
      el.appendChild(b);
    } else {
      const mine = document.createElement("div");
      mine.className = "bubble me";
      const topic = isMeeting ? item.topic : item.message;
      mine.innerHTML = `<span class="who">나</span>${esc(topic)}` +
        (isMeeting ? ` <span class="meeting-badge">회의 ${item.turn_index}/${item.meeting_turns}</span>` : "");
      el.appendChild(mine);
    }
    if (item.status === "done" && item.reply) {
      const r = responder(item);
      const bubble = document.createElement("div");
      bubble.className = "bubble " + r.cls;
      bubble.innerHTML = `<span class="who">${r.name}</span>${esc(item.reply)}` +
        (isMeeting ? ` <span class="meeting-badge">회의 ${item.turn_index}/${item.meeting_turns}</span>` : "");
      el.appendChild(bubble);
    }
  }
  el.scrollTop = el.scrollHeight;
}

async function refreshFeed() {
  if (!token()) return;
  try {
    const { items } = await api("/api/agent-chat/feed");
    renderItems($("room-feed"), items);
    renderItems($("instruct-feed"), items);
    const waiting = items.some((it) => it.status === "pending");
    $("status-line").textContent = waiting ? "다음 답변을 기다려요" : "";
  } catch (e) { /* 401 handled in api() */ }
}

async function pollReplies() { // 25s: show new replies, ack immediately once shown
  if (token()) {
    try {
      const { items } = await api("/api/muse-chat/replies");
      if (items.length) {
        await refreshFeed();
        await api("/api/muse-chat/ack", {
          method: "POST", body: JSON.stringify({ ids: items.map((it) => it.id) }),
        });
      }
    } catch (e) { /* ignore transient errors */ }
  }
  setTimeout(pollReplies, 25000);
}
setInterval(refreshFeed, 28000); // agent room feed sync

function setMode(next) {
  mode = next;
  $("mode-single").classList.toggle("active", mode === "single");
  $("mode-meeting").classList.toggle("active", mode === "meeting");
  $("turn-pills").hidden = mode !== "meeting";
  updatePlaceholder();
}

function updatePlaceholder() {
  $("message").placeholder = mode === "meeting"
    ? `회의 주제를 입력하세요 (${meetingTurns}턴 자동 회의)`
    : "질문을 입력하세요";
  document.querySelectorAll("#turn-pills button").forEach((b) =>
    b.classList.toggle("active", Number(b.dataset.turns) === meetingTurns));
}

async function send() {
  const message = $("message").value.trim();
  if (!message) return;
  const body = mode === "meeting"
    ? { message, meeting_turns: meetingTurns }
    : { message, source: $("target").value, meeting_turns: 1 };
  await api("/api/muse-chat/send", { method: "POST", body: JSON.stringify(body) });
  $("message").value = "";
  $("status-line").textContent = "다음 답변을 기다려요";
  refreshFeed();
}

$("mode-single").onclick = () => setMode("single");
$("mode-meeting").onclick = () => setMode("meeting");
document.querySelectorAll("#turn-pills button").forEach((b) => {
  b.onclick = () => {
    meetingTurns = Number(b.dataset.turns);
    sessionStorage.setItem("meeting_turns", String(meetingTurns));
    updatePlaceholder();
  };
});
$("send").onclick = send;
$("message").addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
$("logout").onclick = logout;
$("tab-instruct").onclick = () => switchTab(true);
$("tab-room").onclick = () => switchTab(false);
function switchTab(instruct) {
  $("panel-instruct").hidden = !instruct;
  $("panel-room").hidden = instruct;
  $("tab-instruct").classList.toggle("active", instruct);
  $("tab-room").classList.toggle("active", !instruct);
  refreshFeed();
}

setMode("single");
if (token()) showApp(); else initLogin();
