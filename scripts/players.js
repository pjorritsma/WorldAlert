// Shares with other players what the app sees, and gets back what enough of them saw.
// Sent is a random number, what came in the last minutes and how long the app has been watching. Never a name or a text from the chat

class PlayerShare {
  constructor(url, id, request = (...args) => fetch(...args)) {
    this.url = url;
    this.id = /^[0-9a-f]{32}$/.test(id) ? id : this.newId();
    this.request = request;
    this.state = "off"; // off, unknown, works or failed
    this.number = ""; // How the owner of the server knows this app
    this.answer = { events: {}, voice: null };
    this.sent = {};
    this.next = 0;
    this.failures = 0;
    this.isBusy = false;
  }

  newId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  turn(isOn) {
    if (!isOn || !this.url) {
      this.state = "off";
    }
    else if (this.state == "off") {
      this.state = "unknown";
      this.next = 0;
    }
  }

  // What the server doesn't know yet. The server knows best when something is too old
  message(events, voice, now) {
    const seen = {}, current = voice.current(now);

    for (const id in events.sightings) {
      if (this.sent[id] !== events.sightings[id] && now - events.sightings[id] < worldEvents[id].minutes * minute) {
        seen[id] = now - events.sightings[id];
      }
    }

    const isWatching = events.lastWatch > 0 && now - events.lastWatch < 10000;

    return {
      id: this.id, seen: seen,
      voice: current && current.source == "screen" && this.sent.voice !== current.at ? { hour: current.hour, names: current.names } : null,
      // Without proof that this app can see broadcasts, it doesn't tell that there was none
      watched: isWatching && events.canSee ? now - events.watchedSince : 0,
      quiet: events.lastMessage ? now - events.lastMessage : null
    };
  }

  // Returns true if there is an answer
  async update(events, voice, now) {
    if (this.isBusy || this.state == "off") {
      return false;
    }

    const message = this.message(events, voice, now);
    const isUrgent = !this.failures && (Object.keys(message.seen).length > 0 || message.voice !== null);

    if (now < this.next && !isUrgent) {
      return false;
    }

    const sent = {};

    Object.keys(message.seen).forEach(id => sent[id] = events.sightings[id]);

    if (message.voice) {
      sent.voice = voice.current(now).at;
    }

    this.isBusy = true;

    try {
      // Plain text, so the browser doesn't ask for permission with a second request
      const response = await this.request(this.url, {
        method: "POST", credentials: "omit", headers: { "content-type": "text/plain" }, body: JSON.stringify(message)
      });

      if (!response.ok) {
        throw new Error("status " + response.status);
      }

      const { events: active, voice: shown, number, next } = await response.json();

      Object.assign(this.sent, sent);
      this.answer = { events: active, voice: shown };
      this.number = number;
      this.failures = 0;
      // Not all apps at the same moment
      this.next = now + Math.min(600, Math.max(30, next)) * 1000 * (0.9 + Math.random() * 0.2);
    }
    catch (e) {
      // Waits longer each time, up to a quarter of an hour
      this.next = now + Math.min(15, Math.pow(2, this.failures++)) * minute;
    }
    finally {
      this.isBusy = false;
    }

    if (this.state == "off") {
      return false;
    }

    this.state = this.failures ? "failed" : "works";

    return !this.failures;
  }
}
