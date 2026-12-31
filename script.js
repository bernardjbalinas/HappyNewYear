// =========================================================
// EDIT ONLY THIS CONFIGURATION SECTION
// =========================================================
const CONFIG = {
  // Exact unlock time: January 1, 2027, 12:00 AM Philippine Time (UTC+8)
  unlockTime: "2027-01-01T00:00:00+08:00",
  timeZone: "Asia/Manila",

  // Keeps the page locked if offline so device-clock changes can't bypass it.
  // Tip: set to false temporarily only if previewing offline on your computer.
  requireNetworkTime: true,

  // 1. Greeting
  greeting: "Happy New Year,",

  // 2. Short personalized message (locked screen & unlocked header)
  lockedMessage:
    "Bago maghatinggabi, I made you this page, isang surpresa ko para sayo. You might hate me kasi di mo to mabubuksan unless dumating na ang tamang oras. Pero pagpatak naman ng alas dose, malalaman mo na ang nilalaman nito. Syempre para sa New Year to eh. Sana magustuhan mo.",
  unlockedMessage:
    "Alam kong mainipin ka but still you made it to midnight. I made you this poem. Not a perfect one but I poured my heart and soul in writing this. I hope this poem reminds you how precious you are, lalo na sakin.",

  // 3. Her name & your endearment
  recipientName: "Eya",
  endearment: "my lablab",

  // 4. Poem
  poemTitle: "If I Had Found You First",
  poemText: `I wish I’d met you years ago,  
before the world left bruises on your skin,  
before you learned how hearts can bend and break
I would’ve kept you safe within my hands.  

No ghost of old love in your bed,  
no echoes of their careless words.  
Just mornings slow and sweet instead,  
where you were certain you were heard.  

But time’s not kind that way, I guess.  
So here I am, late, but here.  
Let me undo the hurt, or try at least.  
God knows I’ll spend my whole life near.`,
  signature: "— Berns",

  // 5. Music entry
  // Put an MP3/M4A/OGG file in the same GitHub folder (e.g., "song.mp3")
  // or paste a direct audio file link. Leave blank ("") to hide the player.
  musicUrl: "song.mp3",
  musicTitle: "She's in Command",
  musicArtist: "X-Crater",
  musicVolume: 0.45, // 0.0 to 1.0
  musicLoop: true,
  autoplayOnOpen: true,
  autoplayOnUnlock: true,
  allowMusicBeforeUnlock: true,

  // 6. Second screen — Lead-in to ask her live
  nextPageButtonText: "One More Thing →",

  leadinEyebrow: "One Last Thing",
  leadinHeading: "May gusto ako sabihin sayo sa personal",
  leadinMessage:
    "I wrote the poem because some words deserve to be kept forever. Pero yung iaask ko sana sayo is better done not on a screen.",
  leadinCallout:
    "When you finish reading this, send me a message and ask me about it..",
  leadinSignature: "— Berns",
  backToPoemText: "← Back to the poem",
};
// =========================================================

const UNLOCK_MS = new Date(CONFIG.unlockTime).getTime();
const RESYNC_INTERVAL_MS = 5 * 60 * 1000; // Re-check live time every 5 minutes

const views = {
  loading: document.getElementById("loading-view"),
  offline: document.getElementById("offline-view"),
  locked: document.getElementById("locked-view"),
  unlocked: document.getElementById("poem-view"),
  leadin: document.getElementById("leadin-view"),
};

const els = {
  audio: document.getElementById("bg-music"),
  musicBar: document.getElementById("music-bar"),
  musicToggle: document.getElementById("music-toggle"),
  musicIconPlay: document.getElementById("music-icon-play"),
  musicIconPause: document.getElementById("music-icon-pause"),
  musicTitle: document.getElementById("music-title"),
  musicSubtitle: document.getElementById("music-subtitle"),
  musicProgress: document.getElementById("music-progress"),

  retryBtn: document.getElementById("retry-btn"),
  lockedGreeting: document.getElementById("locked-greeting"),
  lockedMessage: document.getElementById("locked-message"),
  lockedRecipient: document.getElementById("locked-recipient"),
  days: document.getElementById("days"),
  hours: document.getElementById("hours"),
  minutes: document.getElementById("minutes"),
  seconds: document.getElementById("seconds"),
  unlockLabel: document.getElementById("unlock-label"),
  timeStatus: document.getElementById("time-status"),

  unlockedGreeting: document.getElementById("unlocked-greeting"),
  unlockedMessage: document.getElementById("unlocked-message"),
  unlockedRecipient: document.getElementById("unlocked-recipient"),
  poemTitle: document.getElementById("poem-title"),
  poemBody: document.getElementById("poem-body"),
  poemSignature: document.getElementById("poem-signature"),
  nextPageBtn: document.getElementById("next-page-btn"),

  leadinEyebrow: document.getElementById("leadin-eyebrow"),
  leadinHeading: document.getElementById("leadin-heading"),
  leadinMessage: document.getElementById("leadin-message"),
  leadinCallout: document.getElementById("leadin-callout"),
  leadinSignature: document.getElementById("leadin-signature"),
  backToPoemBtn: document.getElementById("back-to-poem-btn"),
};

let currentState = "loading";
let isUnlocked = false;
let timeSource = null; // "network" | "device"
let syncedNetworkMs = 0;
let syncedPerfNow = 0;
let lastSyncPerf = -Infinity;
let isSyncing = false;
let isVerifyingUnlock = false;
let tickTimerId = null;
let resyncTimerId = null;

// Music state
const hasMusic = Boolean(CONFIG.musicUrl && CONFIG.musicUrl.trim());
let audioError = false;
let userPausedMusic = false;
let autoplayBlocked = false;

function pad(num) {
  return String(Math.max(0, Math.floor(num))).padStart(2, "0");
}

function splitDuration(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  };
}

function formatDateTime(ms) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: CONFIG.timeZone,
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(ms));
}

function formatUnlockLabel() {
  return `Unlocks ${formatDateTime(UNLOCK_MS)}`;
}

function formatRecipientLine() {
  const name = CONFIG.recipientName.trim();
  const endearment = CONFIG.endearment.trim();
  if (name && endearment) return `For ${name}, ${endearment}`;
  if (name) return `For ${name}`;
  if (endearment) return `For ${endearment}`;
  return "";
}

function setTextAndToggle(el, text) {
  const value = (text || "").trim();
  el.textContent = value;
  el.classList.toggle("hidden", !value);
}

// =========================================================
// MUSIC PLAYER
// =========================================================
function updateMusicUI(isPlaying) {
  els.musicBar.classList.toggle("is-playing", isPlaying);
  els.musicIconPlay.classList.toggle("hidden", isPlaying);
  els.musicIconPause.classList.toggle("hidden", !isPlaying);
  els.musicToggle.setAttribute("aria-label", isPlaying ? "Pause music" : "Play music");
  els.musicToggle.setAttribute("aria-pressed", String(isPlaying));

  if (audioError) {
    els.musicSubtitle.textContent = "Audio file unavailable";
  } else if (isPlaying) {
    els.musicSubtitle.textContent = CONFIG.musicArtist || "Now playing";
  } else if (autoplayBlocked) {
    els.musicSubtitle.textContent = "Tap anywhere to play";
  } else {
    els.musicSubtitle.textContent = CONFIG.musicArtist || "Paused";
  }
}

function updateMusicBarVisibility() {
  const shouldShow =
    hasMusic &&
    ((isUnlocked && (currentState === "unlocked" || currentState === "leadin")) ||
      (CONFIG.allowMusicBeforeUnlock && currentState === "locked"));

  els.musicBar.classList.toggle("hidden", !shouldShow);
}

function updateMusicProgress() {
  if (!els.audio.duration || !Number.isFinite(els.audio.duration)) {
    els.musicProgress.style.width = "0%";
    return;
  }
  const pct = (els.audio.currentTime / els.audio.duration) * 100;
  els.musicProgress.style.width = `${Math.min(100, Math.max(0, pct))}%`;
}

async function attemptPlayMusic(isUserAction) {
  if (!hasMusic || audioError) return;
  if (isUserAction) userPausedMusic = false;
  try {
    await els.audio.play();
    autoplayBlocked = false;
    updateMusicUI(true);
  } catch {
    if (!isUserAction) {
      autoplayBlocked = true;
    }
    updateMusicUI(false);
  }
}

function toggleMusic() {
  if (!hasMusic || audioError) return;
  if (els.audio.paused) {
    attemptPlayMusic(true);
  } else {
    userPausedMusic = true;
    els.audio.pause();
    updateMusicUI(false);
  }
}

function tryStartOnFirstGesture(e) {
  if (!hasMusic || audioError || userPausedMusic || !els.audio.paused) return;
  if (e.target instanceof Element && e.target.closest("#music-toggle")) return;
  const allowedNow = isUnlocked
    ? CONFIG.autoplayOnOpen || CONFIG.autoplayOnUnlock
    : CONFIG.autoplayOnOpen && CONFIG.allowMusicBeforeUnlock && currentState === "locked";
  if (!allowedNow) return;
  attemptPlayMusic(false);
}

function setupMusic() {
  if (!hasMusic) return;
  const vol = Number(CONFIG.musicVolume);
  els.audio.src = CONFIG.musicUrl.trim();
  els.audio.loop = Boolean(CONFIG.musicLoop);
  els.audio.volume = Number.isFinite(vol) ? Math.min(1, Math.max(0, vol)) : 0.45;

  els.musicTitle.textContent = CONFIG.musicTitle || "Our Song";
  updateMusicUI(false);

  els.musicToggle.addEventListener("click", toggleMusic);
  els.audio.addEventListener("play", () => {
    autoplayBlocked = false;
    updateMusicUI(true);
  });
  els.audio.addEventListener("pause", () => updateMusicUI(false));
  els.audio.addEventListener("ended", () => {
    if (!CONFIG.musicLoop) updateMusicUI(false);
  });
  els.audio.addEventListener("timeupdate", updateMusicProgress);
  els.audio.addEventListener("error", () => {
    audioError = true;
    updateMusicUI(false);
  });
}

// =========================================================
// LIVE NETWORK TIME
// =========================================================
function getNowMs() {
  if (timeSource === "network") {
    return syncedNetworkMs + (performance.now() - syncedPerfNow);
  }
  return Date.now();
}

function applySync(networkMs, perfNow, source, statusText) {
  syncedNetworkMs = networkMs;
  syncedPerfNow = perfNow;
  lastSyncPerf = perfNow;
  timeSource = source;
  els.timeStatus.textContent = statusText;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(timer);
  }
}

async function measureEndpoint(fn, label) {
  const start = performance.now();
  const serverMs = await fn();
  const end = performance.now();
  if (!Number.isFinite(serverMs)) {
    throw new Error("Invalid timestamp");
  }
  return {
    networkMs: serverMs + (end - start) / 2,
    perfNow: end,
    label,
  };
}

// Primary: GitHub Pages / hosting server's own HTTP Date header (no CORS or API key issues)
async function getTimeFromSameOrigin() {
  if (!window.location.protocol.startsWith("http")) {
    throw new Error("Same-origin check requires HTTP/HTTPS");
  }
  const url = `${window.location.pathname}?_ts=${Date.now()}`;
  const res = await fetchWithTimeout(url, { method: "HEAD" }, 4000);
  if (!res.ok) throw new Error("HEAD request failed");
  const dateHeader = res.headers.get("Date");
  if (!dateHeader) throw new Error("No Date header");
  return Date.parse(dateHeader);
}

// Backup 1: timeapi.io
async function getTimeFromTimeApi() {
  const res = await fetchWithTimeout(
    "https://timeapi.io/api/time/current/zone?timeZone=UTC",
    {},
    4500
  );
  if (!res.ok) throw new Error("timeapi.io failed");
  const d = await res.json();
  return Date.UTC(d.year, d.month - 1, d.day, d.hour, d.minute, d.seconds, d.milliSeconds || 0);
}

// Backup 2: worldtimeapi.org
async function getTimeFromWorldTimeApi() {
  const res = await fetchWithTimeout(
    "https://worldtimeapi.org/api/timezone/Etc/UTC",
    {},
    4500
  );
  if (!res.ok) throw new Error("worldtimeapi.org failed");
  const d = await res.json();
  return Number.isFinite(d.unixtime) ? d.unixtime * 1000 : Date.parse(d.utc_datetime);
}

async function fetchNetworkTime() {
  const sources = [
    { fn: getTimeFromSameOrigin, label: "Synced with live server time" },
    { fn: getTimeFromTimeApi, label: "Synced with live network time" },
    { fn: getTimeFromWorldTimeApi, label: "Synced with live network time" },
  ];

  for (const source of sources) {
    try {
      return await measureEndpoint(source.fn, source.label);
    } catch {
      // Try next fallback source
    }
  }
  return null;
}

// =========================================================
// VIEWS & NAVIGATION
// =========================================================
function showView(nextState) {
  currentState = nextState;
  Object.entries(views).forEach(([key, el]) => {
    el.classList.toggle("hidden", key !== nextState);
  });
  updateMusicBarVisibility();
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function stopTimers() {
  if (tickTimerId !== null) {
    clearInterval(tickTimerId);
    tickTimerId = null;
  }
  if (resyncTimerId !== null) {
    clearInterval(resyncTimerId);
    resyncTimerId = null;
  }
}

function populateLockedHeader() {
  const recipient = formatRecipientLine();
  els.lockedGreeting.textContent = CONFIG.greeting;
  setTextAndToggle(els.lockedMessage, CONFIG.lockedMessage);
  setTextAndToggle(els.lockedRecipient, recipient);
  els.unlockLabel.textContent = formatUnlockLabel();
}

function populateUnlockedContent() {
  const recipient = formatRecipientLine();
  els.unlockedGreeting.textContent = CONFIG.greeting;
  setTextAndToggle(els.unlockedMessage, CONFIG.unlockedMessage);
  setTextAndToggle(els.unlockedRecipient, recipient);

  els.poemTitle.textContent = CONFIG.poemTitle;
  els.poemBody.textContent = CONFIG.poemText;
  els.poemSignature.textContent = CONFIG.signature;
  els.nextPageBtn.textContent = CONFIG.nextPageButtonText || "One More Thing →";

  setTextAndToggle(els.leadinEyebrow, CONFIG.leadinEyebrow);
  setTextAndToggle(els.leadinHeading, CONFIG.leadinHeading);
  setTextAndToggle(els.leadinMessage, CONFIG.leadinMessage);
  setTextAndToggle(els.leadinCallout, CONFIG.leadinCallout);
  setTextAndToggle(els.leadinSignature, CONFIG.leadinSignature);
  els.backToPoemBtn.textContent = CONFIG.backToPoemText || "← Back to the poem";
}

function renderLockedCountdown() {
  const t = splitDuration(UNLOCK_MS - getNowMs());
  els.days.textContent = pad(t.days);
  els.hours.textContent = pad(t.hours);
  els.minutes.textContent = pad(t.minutes);
  els.seconds.textContent = pad(t.seconds);
}

function unlockPermanently() {
  if (isUnlocked) return;
  isUnlocked = true;
  stopTimers();
  populateUnlockedContent();
  showView("unlocked");

  if (CONFIG.autoplayOnUnlock && !userPausedMusic && els.audio.paused) {
    attemptPlayMusic(false);
  }
}

function goToPoem() {
  if (!isUnlocked) return;
  showView("unlocked");
  scrollToTop();
}

function goToLeadIn() {
  if (!isUnlocked) return;
  if (CONFIG.autoplayOnUnlock && !userPausedMusic && els.audio.paused) {
    attemptPlayMusic(false);
  }
  showView("leadin");
  scrollToTop();
}

async function verifyAtMidnightAndUnlock() {
  if (isVerifyingUnlock || isUnlocked) return;
  isVerifyingUnlock = true;
  try {
    const result = await fetchNetworkTime();
    if (result) {
      applySync(result.networkMs, result.perfNow, "network", result.label);
    }
  } finally {
    isVerifyingUnlock = false;
  }

  if (getNowMs() >= UNLOCK_MS) {
    unlockPermanently();
  } else {
    renderLockedCountdown();
  }
}

function updateUI() {
  if (isUnlocked) return;

  const now = getNowMs();
  if (now >= UNLOCK_MS) {
    if (
      CONFIG.requireNetworkTime &&
      timeSource === "network" &&
      performance.now() - lastSyncPerf > 10000
    ) {
      verifyAtMidnightAndUnlock();
      return;
    }
    unlockPermanently();
    return;
  }

  if (currentState !== "locked") {
    populateLockedHeader();
    showView("locked");
  }
  renderLockedCountdown();
}

async function backgroundResync() {
  if (isUnlocked || currentState !== "locked" || isSyncing || isVerifyingUnlock) return;
  isSyncing = true;
  try {
    const result = await fetchNetworkTime();
    if (result) {
      applySync(result.networkMs, result.perfNow, "network", result.label);
      updateUI();
    }
  } finally {
    isSyncing = false;
  }
}

async function init() {
  stopTimers();
  showView("loading");

  const result = await fetchNetworkTime();
  if (result) {
    applySync(result.networkMs, result.perfNow, "network", result.label);
  } else if (CONFIG.requireNetworkTime) {
    showView("offline");
    return;
  } else {
    applySync(Date.now(), performance.now(), "device", "Using device clock (offline)");
  }

  updateUI();

  if (
    CONFIG.autoplayOnOpen &&
    !userPausedMusic &&
    els.audio.paused &&
    (isUnlocked || (CONFIG.allowMusicBeforeUnlock && currentState === "locked"))
  ) {
    attemptPlayMusic(false);
  }

  if (!isUnlocked && currentState === "locked") {
    tickTimerId = setInterval(updateUI, 1000);
    resyncTimerId = setInterval(backgroundResync, RESYNC_INTERVAL_MS);
  }
}

// Event listeners
setupMusic();
els.retryBtn.addEventListener("click", init);
els.nextPageBtn.addEventListener("click", goToLeadIn);
els.backToPoemBtn.addEventListener("click", goToPoem);
document.addEventListener("pointerdown", tryStartOnFirstGesture);
document.addEventListener("keydown", tryStartOnFirstGesture);

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !isUnlocked && currentState === "locked") {
    backgroundResync();
  }
});

init();


