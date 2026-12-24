/**
 * Runs the Blood server on Laravel Cloud, which calls it over IPv6 and wipes its disk on every deploy.
 * Each party's log is fetched from the bucket before its first diver gets through, and goes back to
 * the bucket within a second of the server writing it.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync } from "node:fs";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { setTimeout as wait } from "node:timers/promises";

import { AwsClient } from "aws4fetch";

const {
  AWS_ACCESS_KEY_ID,
  AWS_BUCKET,
  AWS_ENDPOINT_URL,
  AWS_REGION,
  AWS_SECRET_ACCESS_KEY,
  PORT = "3000",
} = process.env;
if (!AWS_BUCKET || !AWS_ENDPOINT_URL) {
  throw new Error(
    "No bucket is attached, so every deploy would lose the saves"
  );
}

const INNER = 8098;
const SAVES = mkdtempSync(`${tmpdir()}/saves-`);
const LONGEST_REQUEST = 16_384;
const bucket = new AwsClient({
  accessKeyId: AWS_ACCESS_KEY_ID,
  region: AWS_REGION,
  retries: 2,
  secretAccessKey: AWS_SECRET_ACCESS_KEY,
  service: "s3",
});
const at = (key) => `${AWS_ENDPOINT_URL}/${AWS_BUCKET}/${key}`;

/** Each party's log as the bucket has it, by file name. */
const kept = new Map();
/** The fetch of each party's log, by file name. */
const fetched = new Map();

const fetchLog = async (file) => {
  const answer = await bucket.fetch(at(`saves/${file}`));
  if (answer.status === 404) {
    return;
  }
  if (!answer.ok) {
    throw new Error(`The bucket answered ${answer.status} for ${file}`);
  }
  const log = await answer.text();
  kept.set(file, log);
  await writeFile(`${SAVES}/${file}`, log);
};

/** Fetches a party's log once. A fetch that failed is tried again for the next caller. */
const ready = async (file) => {
  if (!fetched.has(file)) {
    fetched.set(file, fetchLog(file));
  }
  try {
    await fetched.get(file);
  } catch (error) {
    fetched.delete(file);
    throw error;
  }
};

const put = async (key, body) => {
  const answer = await bucket.fetch(at(key), { body, method: "PUT" });
  if (!answer.ok) {
    throw new Error(`The bucket answered ${answer.status} for ${key}`);
  }
};

/** Copies every log that changed to the bucket, and one under its time, to go back to. */
const keep = async () => {
  const files = await readdir(SAVES);
  await Promise.all(
    files
      .filter((file) => file.endsWith(".txt"))
      .map(async (file) => {
        const log = await readFile(`${SAVES}/${file}`, "utf-8");
        if (kept.get(file) === log) {
          return;
        }
        await put(`saves/${file}`, log);
        kept.set(file, log);
        await put(`history/${file}/${new Date().toISOString()}.txt`, log);
      })
  );
};

const game = spawn("./server", {
  env: { ABYSSAL_SAVES: SAVES, PORT: String(INNER) },
  stdio: "inherit",
});
const gone = once(game, "exit");

/** The first line of a request, and all that came with it. */
const opening = async (caller) => {
  let heard = Buffer.alloc(0);
  while (!heard.includes("\r\n")) {
    if (heard.length > LONGEST_REQUEST) {
      throw new Error("A request had no end");
    }
    // oxlint-disable-next-line no-await-in-loop -- the pieces of a request come one after another.
    const [more] = await once(caller, "data");
    heard = Buffer.concat([heard, more]);
  }
  caller.pause();
  return heard;
};

/** On the way out, the last copies to the bucket. */
let parting = Promise.resolve();

const answer = async (caller) => {
  const heard = await opening(caller);
  const party = /^GET \/dive\/(?<code>[\w-]{4,36})\//u.exec(
    heard.toString("latin1")
  )?.groups.code;
  if (party) {
    await ready(`${party}.txt`);
  }
  const line = connect(INNER, "127.0.0.1");
  line.setNoDelay(true);
  line.on("error", () => caller.destroy());
  // A diver cut off by a deploy calls the next one, which must find what this one kept.
  line.on("close", async () => {
    await parting;
    caller.destroySoon();
  });
  caller.on("close", () => line.destroy());
  line.write(heard);
  caller.pipe(line).pipe(caller, { end: false });
};

const door = createServer({ noDelay: true }, async (caller) => {
  caller.on("error", () => caller.destroy());
  try {
    await answer(caller);
  } catch (error) {
    // The page calls again by itself, so a dive never opens without the log it had.
    console.error(error);
    caller.destroy();
  }
});
door.listen(Number(PORT), "::");

/** Keeps every log, trying again if the bucket does not answer, for less time than Cloud waits. */
const keepLast = async () => {
  for (let tries = 5; tries > 0; tries -= 1) {
    // oxlint-disable no-await-in-loop -- each try follows the one before.
    try {
      await keep();
      return;
    } catch (error) {
      console.error("Could not keep the logs", error);
      await wait(2000);
    }
    // oxlint-enable no-await-in-loop
  }
};

process.on("SIGTERM", () => {
  door.close();
  parting = (async () => {
    game.kill();
    await gone;
    await keepLast();
  })();
});

while (game.exitCode === null && game.signalCode === null) {
  // oxlint-disable no-await-in-loop -- one look at the logs after another.
  try {
    await keep();
  } catch (error) {
    console.error("Could not keep the logs. Trying again.", error);
  }
  await Promise.race([wait(1000), gone]);
  // oxlint-enable no-await-in-loop
}
await parting;
await keepLast();
process.exit(game.exitCode ?? 0);
