// Members of the clan De Horizon can pass on what the app sees, with their own code. Without a code nothing is sent

const clanUrl = "https://horizon.pogovision.nl/alt1/melding";
const retryTime = minute;

class ClanShare {
  // sent has what was passed on: { roar: start, pylon: start, voice: hour }
  constructor(code = "", sent = {}, request = (...args) => fetch(...args)) {
    this.code = code;
    this.sent = sent;
    this.request = request;
    this.state = code ? "unknown" : "none"; // none, unknown, works, wrong or failed
    this.nextTry = 0;
    this.isBusy = false;
  }

  setCode(code) {
    this.code = code;
    this.state = !code ? "none" : /^[\w-]{20,64}$/.test(code) ? "unknown" : "wrong";
    this.nextTry = 0;
  }

  // What still has to be passed on, as [name, id, message]
  waiting(events, voice, now) {
    const list = Object.keys(events.started)
      .filter(id => events.left(id, now) && !events.fromOthers[id] && this.sent[id] !== events.started[id])
      .map(id => [id, events.started[id], { event: id.toUpperCase(), age: now - events.started[id] }]);
    const current = voice.current(now);

    // Only what was seen in the game, the clan can ask the wiki itself
    if (current && current.source == "screen" && this.sent.voice !== current.hour) {
      list.push(["voice", current.hour, { seren: current.names, age: now - current.at }]);
    }

    return list;
  }

  // Returns true if something changed
  async update(events, voice, now) {
    if (this.isBusy || now < this.nextTry || this.state == "none" || this.state == "wrong") {
      return false;
    }

    const list = this.waiting(events, voice, now);

    // A new code is checked right away, not at the first Roar
    if (!list.length && this.state != "works") {
      list.push([null, null, { check: true }]);
    }

    if (!list.length) {
      return false;
    }

    const code = this.code;

    this.isBusy = true;

    try {
      for (const [name, id, message] of list) {
        const state = await this.post(code, message);

        // Another code was filled in meanwhile
        if (this.code !== code) {
          break;
        }

        this.state = state;

        if (state != "works") {
          this.nextTry = now + retryTime;
          break;
        }

        if (name) {
          this.sent[name] = id;
        }
      }
    }
    finally {
      this.isBusy = false;
    }

    return true;
  }

  // The code is in the text and not in a header, and the type is plain text: otherwise the browser first sends an OPTIONS
  // request, which the website doesn't allow
  async post(code, message) {
    try {
      const response = await this.request(clanUrl, {
        method: "POST", credentials: "omit", headers: { "content-type": "text/plain" },
        body: JSON.stringify(Object.assign({ key: code }, message))
      });

      // With a 400 the website didn't understand it, trying again is useless
      return response.status == 401 ? "wrong" : response.ok || response.status == 400 ? "works" : "failed";
    }
    catch (e) {
      return "failed";
    }
  }
}
