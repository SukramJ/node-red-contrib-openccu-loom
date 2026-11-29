"use strict";

const assert = require("assert");
const { WebSocketServer } = require("ws");
const { getHub, releaseHub } = require("../lib/ws-hub");

// Spins up a throwaway WS server that mirrors the daemon's `call`
// contract: it answers an inbound {op:"call"} frame with an outbound
// {op:"result", id, data|error} frame (see openccu-loom ws hub.go:56).
function startWsServer(onCall) {
  return new Promise((resolve) => {
    const wss = new WebSocketServer({ port: 0, host: "127.0.0.1" }, () => {
      resolve(wss);
    });
    wss.on("connection", (socket) => {
      socket.on("message", (raw) => {
        let frame;
        try {
          frame = JSON.parse(raw.toString());
        } catch (_) {
          return;
        }
        if (frame.op === "call") onCall(socket, frame);
      });
    });
  });
}

function serverConfig(port, id) {
  return {
    id,
    host: "127.0.0.1",
    port,
    tls: false,
    authMethod: "basic",
    timeout: 2000,
    credentials: { username: "u", password: "p" },
  };
}

function waitOpen(hub) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off();
      reject(new Error("ws hub never reached open state"));
    }, 3000);
    const off = hub.onStatus((s) => {
      if (s === "open") {
        clearTimeout(timer);
        off();
        resolve();
      }
    });
  });
}

describe("WsHub.call", function () {
  it("resolves a call with the result frame's `data` field", function (done) {
    startWsServer((socket, frame) => {
      socket.send(
        JSON.stringify({
          op: "result",
          id: frame.id,
          data: { echoed: frame.command, args: frame.args },
        })
      );
    }).then(async (wss) => {
      const port = wss.address().port;
      const server = serverConfig(port, "wshub-data");
      const hub = getHub(server);
      hub.addRef();
      try {
        await waitOpen(hub);
        const result = await hub.call("devices.list", { foo: 1 });
        assert.deepStrictEqual(result, {
          echoed: "devices.list",
          args: { foo: 1 },
        });
        releaseHub(server);
        wss.close(() => done());
      } catch (e) {
        releaseHub(server);
        wss.close(() => done(e));
      }
    });
  });

  it("rejects a call when the result frame carries an error", function (done) {
    startWsServer((socket, frame) => {
      socket.send(
        JSON.stringify({
          op: "result",
          id: frame.id,
          error: { code: "rate_limited", message: "slow down" },
        })
      );
    }).then(async (wss) => {
      const port = wss.address().port;
      const server = serverConfig(port, "wshub-error");
      const hub = getHub(server);
      hub.addRef();
      try {
        await waitOpen(hub);
        await assert.rejects(
          () => hub.call("sysvars.set", {}),
          (err) => {
            assert.strictEqual(err.message, "slow down");
            assert.strictEqual(err.details.code, "rate_limited");
            return true;
          }
        );
        releaseHub(server);
        wss.close(() => done());
      } catch (e) {
        releaseHub(server);
        wss.close(() => done(e));
      }
    });
  });
});

// The daemon's resume contract with the lifetime epoch (openccu-loom wsapi
// 2.2, API 19.2.0): every connection opens with {op:"hello", epoch}; a
// subscribe that resumes names the epoch its cursor was read under.
describe("WsHub resume across daemon lifetimes", function () {
  this.timeout(15000);

  it("never hands hello to subscribers and sends the cursor's epoch on resume", async function () {
    const connections = [];
    const wss = await new Promise((resolve) => {
      const s = new WebSocketServer({ port: 0, host: "127.0.0.1" }, () => resolve(s));
    });
    // Connection 1 is lifetime A; connections 2 and 3 are lifetime B, the
    // daemon after a restart. Each records the subscribe frames it receives.
    const epochs = ["A", "B", "B"];
    wss.on("connection", (socket) => {
      const conn = { socket, subscribes: [] };
      const epoch = epochs[connections.length];
      connections.push(conn);
      socket.send(JSON.stringify({ op: "hello", epoch }));
      socket.on("message", (raw) => {
        const frame = JSON.parse(raw.toString());
        if (frame.op === "subscribe") conn.subscribes.push(frame);
      });
    });
    const waitFor = async (pred, what) => {
      for (let i = 0; i < 100; i++) {
        if (pred()) return;
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error(`timed out waiting for ${what}`);
    };

    const server = serverConfig(wss.address().port, "epoch-test");
    const hub = getHub(server);
    const received = [];
    hub.onEvent((frame) => received.push(frame));
    hub.addRef();
    try {
      await waitOpen(hub);
      hub.registerTopics("owner", ["*"]);
      await waitFor(() => connections[0] && connections[0].subscribes.length > 0, "first subscribe");
      assert.strictEqual(connections[0].subscribes[0].since, undefined);

      connections[0].socket.send(JSON.stringify({ seq: 7, topic: "device.value", payload: {} }));
      await waitFor(() => received.some((f) => f.seq === 7), "event 7");
      connections[0].socket.close();

      // Lifetime B: the cursor still belongs to A, and the daemon answers the
      // foreign epoch with replay_lost carrying its own.
      await waitFor(() => connections[1] && connections[1].subscribes.length > 0, "resume subscribe");
      const resume = connections[1].subscribes[0];
      assert.strictEqual(resume.since, 7);
      assert.strictEqual(resume.since_epoch, "A");
      connections[1].socket.send(JSON.stringify({ op: "replay_lost", oldest_seq: 1, epoch: "B" }));
      connections[1].socket.send(JSON.stringify({ seq: 3, topic: "device.value", payload: {} }));
      await waitFor(() => received.some((f) => f.seq === 3), "event 3");
      connections[1].socket.close();

      await waitFor(() => connections[2] && connections[2].subscribes.length > 0, "second resume subscribe");
      const again = connections[2].subscribes[0];
      assert.strictEqual(again.since, 3);
      assert.strictEqual(again.since_epoch, "B");

      assert.deepStrictEqual(
        received.filter((f) => f.op === "hello"),
        [],
        "hello reached a subscriber",
      );
    } finally {
      releaseHub(server);
      await new Promise((r) => wss.close(r));
    }
  });
});

