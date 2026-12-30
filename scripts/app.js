// Shows the events, and alerts when a new one is seen in the chat

const storageKey = "worldAlert";

// A test on this computer never reaches the real server
const playersUrl = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "http://127.0.0.1:8787/sync"
  : "https://worldalert-server.worldalert.workers.dev/sync";

const element = id => document.getElementById(id);
const hasAlt1 = Boolean(window.alt1);

const saved = (() => {
  try {
    return JSON.parse(localStorage[storageKey]) || {};
  }
  catch (e) {
    return {};
  }
})();

const settings = Object.assign({ roar: true, pylon: true, message: true, wiki: true, players: true, volume: 2, districts: [] }, saved.settings);
const tracker = new EventTracker(saved.started, saved.isUtc);
const chatReader = new GameChatReader();
const voice = new VoiceTracker(saved.voice);
const share = new ClanShare(saved.code, saved.sent);
const players = new PlayerShare(playersUrl, saved.playerId);
const districtImages = {};

tracker.fromOthers = saved.fromOthers || {};
tracker.canSee = Boolean(saved.canSee);
tracker.active = saved.active || {};

let lastRead = 0; // When the chat was last readable
let unreadable = 0;
let updates = 0;
let shownTitle = null;
let nextWiki = 0;

function save() {
  localStorage[storageKey] = JSON.stringify({
    settings: settings, started: tracker.started, isUtc: tracker.isUtc, voice: { known: voice.known, previous: voice.previous },
    code: share.code, sent: share.sent, fromOthers: tracker.fromOthers, canSee: tracker.canSee, active: tracker.active, playerId: players.id
  });
}

function setText(id, text) {
  if (element(id).textContent != text) {
    element(id).textContent = text;
  }
}

function setStatus(text, state = "bad") {
  setText("status", text);
  element("statusDot").className = "dot " + state;
}

const clockTime = time => new Date(time).toTimeString().slice(0, 5);

function formatLeft(time) {
  const seconds = Math.ceil(time / 1000);

  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

function showEvents(now) {
  const active = [];

  for (const id in worldEvents) {
    const event = worldEvents[id], left = tracker.left(id, now), start = tracker.started[id];
    const end = start + event.minutes * minute, atMost = Math.ceil(tracker.activeLeft(id, now) / minute);

    element(id).classList.toggle("active", left > 0 || atMost > 0);
    setText(id + "Place", event.place + (left && tracker.fromOthers[id] ? ", seen by other players" : ""));
    setText(id + "Time", left ? formatLeft(left) : atMost ? "Active" : "");
    element(id + "Bar").style.width = left / (event.minutes * minute) * 100 + "%";

    if (left) {
      setText(id + "State", "Until " + clockTime(end) + ". " + event.effect + ".");
      active.push(event.name + " " + Math.ceil(left / minute) + "m");
    }
    else if (atMost) {
      setText(id + "State", `At most ${atMost} ${atMost == 1 ? "minute" : "minutes"} left. ${event.effect}.`);
      active.push(`${event.name} max ${atMost}m`);
    }
    else if (start === undefined) {
      setText(id + "State", "Not seen yet");
    }
    else {
      setText(id + "State", "Ended " + (now - end < day ? "at " + clockTime(end) : "on " + new Date(end).toLocaleDateString()));
    }
  }

  showVoice(now);

  if (voice.current(now)) {
    active.push(`Voice ${voice.current(now).names.join(", ")} ${Math.ceil((hourOf(now) + hour - now) / minute)}m`);
  }

  setTitle(active.join(" | "));
}

const voiceSources = { screen: "Seen on your screen.", players: "Seen by other players.", wiki: "According to the wiki." };

function showVoice(now) {
  const current = voice.current(now), left = hourOf(now) + hour - now;

  element("voice").classList.toggle("active", current !== null);
  setText("voiceTime", current ? formatLeft(left) : "");
  setText("voiceName", current ? current.names.join(" and ") : "Voice of Seren");
  setText("voicePlace", current ? "Voice of Seren, Prifddinas" : "Prifddinas");
  element("voiceBar").style.width = current ? left / hour * 100 + "%" : "0";
  setText("voiceState", current
    ? `${current.names.map(name => districts[name]).join(", ")}. ${voiceSources[current.source]}`
    : "Not known this hour. The app sees it when you are in Prifddinas.");
}

// The title bar of the game
function setTitle(text) {
  if (hasAlt1 && alt1.permissionOverlay && text != shownTitle) {
    alt1.setTitleBarText(text);
    shownTitle = text;
  }
}

// A chord of three notes, so no sound file is needed
let audio = null;

function playSound() {
  if (!settings.volume) {
    return;
  }

  audio = audio || new AudioContext();
  audio.resume();

  [523, 659, 784].forEach((frequency, i) => {
    const start = audio.currentTime + i * 0.16;
    const tone = audio.createOscillator(), gain = audio.createGain();

    tone.type = "triangle";
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(settings.volume * 0.15, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.9);
    tone.connect(gain).connect(audio.destination);
    tone.start(start);
    tone.stop(start + 0.9);
  });
}

// Shows a text on top of the game
function showMessage(text) {
  if (!hasAlt1 || !alt1.permissionOverlay || !settings.message) {
    return;
  }

  alt1.overLaySetGroup("worldAlert");
  alt1.overLayTextEx(text, A1lib.mixColor(255, 200, 90), 26, Math.round(alt1.rsWidth / 2), Math.round(alt1.rsHeight * 0.25), 8000,
    "", true, true);
  alt1.overLaySetGroup("");
}

function alertEvents(ids, now) {
  const wanted = ids.filter(id => settings[id]);

  if (wanted.length) {
    playSound();
    showMessage(wanted.map(id => `${worldEvents[id].name}: ${Math.ceil(tracker.left(id, now) / minute)} minutes left`).join("  -  "));
  }
}

function alertVoice(now) {
  const wanted = voice.current(now).names.filter(name => settings.districts.includes(name));

  if (wanted.length) {
    playSound();
    showMessage("Voice of Seren: " + wanted.join(" and "));
  }
}

function showLines(messages) {
  const list = element("lines");

  messages.forEach(message => {
    const line = document.createElement("li");

    line.textContent = message.text;

    if (message.color) {
      line.style.color = `rgb(${message.color})`;
    }

    list.appendChild(line);
  });

  while (list.children.length > 30) {
    list.removeChild(list.firstChild);
  }

  if (messages.length) {
    list.scrollTop = list.scrollHeight;
  }
}

function readChat(now) {
  if (!alt1.permissionPixel) {
    return setStatus("Allow this app to view the screen, with the wrench in Alt1");
  }

  if (!alt1.rsLinked) {
    return setStatus("RuneScape not found. Start the game, or click in it once");
  }

  if (!chatReader.windows.length) {
    if (!chatReader.find()) {
      return setStatus("No chat window found. Use 100% interface scaling");
    }
  }
  else {
    chatReader.checkPosition();
  }

  const { messages, readable } = chatReader.read();

  if (!readable) {
    // Finding the text can take a few reads
    if (++unreadable >= 10) {
      setStatus("Can't read the chat. Is it covered? Else try another font size");
    }
    return;
  }

  // After a while without reading, a new message isn't from just now
  if (now - lastRead > minute) {
    messages.forEach(message => message.isSure = false);
  }

  unreadable = 0;
  lastRead = now;
  setStatus("Watching the chat", "good");
  showLines(messages);

  if (otherWorlds.includes(alt1.currentWorld)) {
    tracker.stopWatching();
  }
  else {
    tracker.watch(now, messages.some(message => message.isSure));
  }

  if (messages.length) {
    const fresh = tracker.observe(messages, now);

    // What was seen on another world is only for this player
    if (otherWorlds.includes(alt1.currentWorld)) {
      tracker.stopWatching();
    }

    save();
    alertEvents(fresh, now);
  }
}

// Looks for the icons of the districts, until the Voice of this hour is seen
function readVoice(now) {
  const current = voice.current(now);

  // When nothing was clicked for a while, the game may have stopped and show the icons of an earlier hour
  if ((current && current.source == "screen") || !alt1.permissionPixel || !alt1.rsLinked || alt1.rsLastActive > 15 * minute ||
    otherWorlds.includes(alt1.currentWorld)) {
    return;
  }

  if (voice.see(findDistricts(A1lib.captureHoldFullRs(), districtImages), now)) {
    alertVoice(now);
  }

  save();
}

// The wiki gets the Voice from players and doesn't know most hours
async function askWiki(now) {
  if (!settings.wiki || voice.current(now) || now < nextWiki || now - hourOf(now) < 2 * minute) {
    return;
  }

  nextWiki = now + 5 * minute;

  try {
    const answer = await (await fetch("https://api.weirdgloop.org/runescape/vos", { credentials: "omit" })).json();

    if (voice.fromWiki(answer, Date.now())) {
      save();
      alertVoice(Date.now());
    }
  }
  catch (e) {
    console.log("Error: Can't reach the wiki, " + e.message);
  }
}

const shareTexts = {
  none: "Only for members of De Horizon. Type /alt1 in the clan's Discord to get a code. The app then passes on what it sees to the clan.",
  unknown: "Checking the code...",
  works: "The code works. What the app sees is passed on to the clan.",
  wrong: "This code doesn't work. Type /alt1 in Discord for a new one.",
  failed: "Can't reach the website of the clan. The app keeps trying."
};

function showShare() {
  setText("codeState", shareTexts[share.state]);
  element("codeForm").classList.toggle("d-none", share.state != "none" && share.state != "wrong");
  element("forgetButton").classList.toggle("d-none", share.state == "none");
}

const playerTexts = {
  off: "Turned off. The app doesn't send anything, and only shows what it sees itself.",
  unknown: "Connecting...",
  works: "Passes on what this app sees, without your name, and shows what others saw.",
  failed: "Can't reach the server. What the app sees itself still works."
};

function showPlayers() {
  setText("playersState", playerTexts[players.state] + (players.number && players.state == "works" ? ` App number: ${players.number}` : ""));
}

// What other players saw, and passing on what this app saw
async function askPlayers(now) {
  if (await players.update(tracker, voice, now)) {
    const fresh = tracker.observeOthers(players.answer.events, now), isNewVoice = voice.fromPlayers(players.answer.voice, now);

    save();
    alertEvents(fresh, now);

    if (isNewVoice) {
      alertVoice(now);
    }
  }

  showPlayers();
}

let nextVersionCheck = 0;

function isNewer(version, than) {
  const numbers = version.split(".").map(Number), old = than.split(".").map(Number);
  const i = numbers.findIndex((number, i) => number != old[i]);

  return i >= 0 && numbers[i] > old[i];
}

// Alt1 can keep an old copy of the app for a long time, and players leave it open for days
async function checkVersion(now) {
  if (now < nextVersionCheck) {
    return;
  }

  nextVersionCheck = now + hour;

  try {
    const text = await (await fetch("scripts/version.js", { cache: "reload" })).text();
    const [, version] = text.match(/appVersion = "(\d+\.\d+\.\d+)"/) || [];

    if (version && isNewer(version, window.appVersion)) {
      setText("newVersionText", `Version ${version} is out`);
      element("newVersion").classList.remove("d-none");
    }
  }
  catch (e) {
    console.log("Error: Can't check for a new version, " + e.message);
  }
}

// Gets every file again before the page reloads, else the browser can still use the old ones
async function getNewVersion() {
  const own = Array.from(document.querySelectorAll("script[src], link[href]"), tag => tag.src || tag.href)
    .filter(url => new URL(url).origin == location.origin);

  element("updateButton").disabled = true;

  try {
    const answers = await Promise.all([location.href, "info.html", "scripts/clock.js", ...own].map(url => fetch(url, { cache: "reload" })));

    if (answers.some(answer => !answer.ok)) {
      throw new Error("a file is missing");
    }

    save();
    location.reload();
  }
  catch (e) {
    console.log("Error: Can't get the new version, " + e.message);
    setText("newVersionText", "That didn't work, try again later");
    element("updateButton").disabled = false;
  }
}

function update() {
  const now = Date.now();

  // Reading takes 50 to 100 ms for each chat window, so not every second
  if (hasAlt1 && updates++ % 2 == 0) {
    try {
      readChat(now);
    }
    catch (e) {
      setStatus("Can't view the game, trying again");
      console.log("Error: " + e.message);
    }
  }

  if (hasAlt1 && updates % 10 == 5) {
    try {
      readVoice(now);
    }
    catch (e) {
      console.log("Error: Can't look for the Voice, " + e.message);
    }
  }

  askPlayers(now);
  askWiki(now);
  checkVersion(now);
  share.update(tracker, voice, now).then(changed => {
    if (changed) {
      save();
      showShare();
    }
  });

  showEvents(now);
}

// Keeps the app going at full speed while its window is minimized
function startClock() {
  let last = -1000;

  const tick = () => {
    // After a hiccup the missed ticks can all come at once. Not Date.now(), the time of the computer can be set back
    if (performance.now() - last > 500) {
      last = performance.now();
      update();
    }
  };

  try {
    const clock = new Worker("scripts/clock.js");

    clock.onmessage = tick;
    clock.onerror = () => {
      clock.terminate();
      setInterval(tick, 1000);
    };
  }
  catch (e) {
    setInterval(tick, 1000);
  }
}

// For the information window, to find out why something doesn't work. No text from the chat, so it is safe to send to someone
function getReport() {
  const now = Date.now(), { windows } = chatReader;
  const ago = time => time ? Math.floor((now - time) / minute) + " minutes ago" : "never";
  const lines = [`World Alert ${window.appVersion}`, `Status: ${element("status").textContent}`];

  if (hasAlt1) {
    const missing = ["Pixel", "GameState", "Overlay"].filter(name => alt1["permission" + name] === false);

    lines.push(
      `Alt1: version ${alt1.version}, ${missing.length ? "not allowed: " + missing.join(", ") : "everything allowed"}`,
      `Game: ${alt1.rsLinked ? `${alt1.rsWidth} x ${alt1.rsHeight}, scaling ${alt1.rsScaling || "unknown"}` : "not found"}`,
      `Chat windows: ${windows.length} found, ${windows.filter(window => window.position).length} with text`,
      `Chat last read: ${ago(lastRead)}`,
      `Last new message: ${ago(tracker.lastMessage)}`,
      `Clock of the chat: ${tracker.knowsClock ? tracker.isUtc ? "game time" : "local time" : "not known yet"}`,
      ...Object.keys(worldEvents).map(id => `${worldEvents[id].name}: ` + (tracker.started[id] === undefined ? "no broadcast seen" :
        `broadcast of ${ago(tracker.started[id])}${tracker.fromOthers[id] ? ", from other players" : ""}`))
    );
  }

  lines.push(`Sharing with other players: ${players.state}${players.number ? ", app number " + players.number : ""}`, `Clan code: ${share.state}`);

  return lines;
}

// Outside Alt1 a screenshot can be pasted, to see what the app reads. It doesn't start a countdown
async function testScreenshot(file) {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");

  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);

  const image = new A1lib.ImgRefCtx(canvas), reader = new GameChatReader();

  element("lines").textContent = "";

  if (!reader.find(image)) {
    return setStatus("No chat window found in this screenshot");
  }

  const { messages, readable } = reader.read(image);
  const names = findEvents(messages).map(({ id }) => worldEvents[id].name);

  element("reader").open = true;
  showLines(messages);

  if (!readable) {
    setStatus("Chat window found, but the text can't be read");
  }
  else {
    setStatus(`${messages.length} messages read. Found: ${names.join(", ") || "no Roar or pylons"}`, "good");
  }
}

document.addEventListener("paste", event => {
  const file = Array.from(event.clipboardData.files).find(file => file.type.startsWith("image/"));

  if (file && !hasAlt1) {
    testScreenshot(file).catch(e => setStatus("Can't read this image: " + e.message));
  }
});

["roar", "pylon", "message", "wiki", "players"].forEach(name => {
  const input = element(name + "Setting");

  input.checked = settings[name];
  input.addEventListener("change", () => {
    settings[name] = input.checked;
    players.turn(settings.players);
    showPlayers();
    save();
  });
});

element("volumeSetting").value = settings.volume;
element("volumeSetting").addEventListener("change", event => {
  settings.volume = +event.target.value;
  save();
  playSound();
});

element("testButton").addEventListener("click", () => {
  playSound();
  showMessage("This is how an alert looks");
});

Object.keys(districts).forEach(name => {
  A1lib.imageDataFromUrl(`assets/clans/${name}.png`).then(image => districtImages[name] = solidPixels(image))
    .catch(() => console.log("Error: Can't load the icon of " + name));

  const label = document.createElement("label"), input = document.createElement("input");

  label.title = districts[name];
  input.type = "checkbox";
  input.checked = settings.districts.includes(name);
  input.addEventListener("change", () => {
    settings.districts = settings.districts.filter(other => other != name).concat(input.checked ? name : []);
    save();
  });
  label.append(input, name);
  element("districts").appendChild(label);
});

element("codeForm").addEventListener("submit", event => {
  event.preventDefault();
  share.setCode(element("code").value.trim());
  element("code").value = "";
  save();
  showShare();
});

element("forgetButton").addEventListener("click", () => {
  share.setCode("");
  save();
  showShare();
});

element("updateButton").addEventListener("click", getNewVersion);
element("infoButton").addEventListener("click", () => window.open("info.html", "_blank", "height=640,width=420"));
element("settingsButton").addEventListener("click", () => element("settings").classList.toggle("d-none"));

if (hasAlt1) {
  alt1.identifyAppUrl("./appconfig.json");
  setStatus("Looking for the chat");
}
else {
  setStatus("Open this page in Alt1 to watch the chat. Or paste a screenshot of the game here to test it");
  element("install").href = "alt1://addapp/" + new URL("./appconfig.json", location.href);
  element("install").classList.remove("d-none");
}

players.turn(settings.players);
element("players").classList.toggle("d-none", !playersUrl);
showShare();
showPlayers();
update();
startClock();
