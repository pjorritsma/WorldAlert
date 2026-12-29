// Runs as a worker: the browser slows down the timers of a hidden page to once a minute, but not those of a worker
setInterval(() => postMessage(0), 1000);
