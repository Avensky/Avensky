import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, rename, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const curl = promisify(execFile);
const manifest = new URL("./radio-media.json", import.meta.url);
const catalog = new URL("../src/store/radio/stations.json", import.meta.url);
const audio = new URL("../public/audio/radio/", import.meta.url);

async function matches(file, { bytes, sha256 }) {
  const data = await readFile(file).catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  return data?.length === bytes && createHash("sha256").update(data).digest("hex") === sha256;
}

export async function prepareRadio(include = () => true) {
  const media = JSON.parse(await readFile(manifest, "utf8"));
  const stations = JSON.parse(await readFile(catalog, "utf8"));
  const byFile = new Map(media.map(record => [record.file, record]));
  const tracks = stations.flatMap(station => station.tracks);
  if (tracks.length !== media.length || new Set(tracks.map(track => track.file)).size !== media.length ||
      !tracks.every(track => byFile.has(track.file))) {
    throw new Error("Radio catalog and audio sources must reference the same unique tracks");
  }

  const maou = /^https:\/\/maou\.audio\/dl\/([a-z0-9_]+)\/maou_\1\.mp3$/;
  for (const entry of media) {
    if (!/^[a-z0-9-]+-[a-f0-9]{12}\.(mp3|m4a)$/.test(entry.file) ||
        !/^[a-f0-9]{64}$/.test(entry.sha256) ||
        !entry.file.includes("-" + entry.sha256.slice(0, 12) + ".") ||
        !Number.isSafeInteger(entry.bytes) || entry.bytes < 1 ||
        (!maou.test(entry.url) && !/^radio-originals\/[a-z0-9-]+\.mp3$/.test(entry.url) &&
         !/^https:\/\/(?:wsos\.app\/media\/music\/[a-z0-9-]+\.m4a|files\.freemusicarchive\.org\/storage-freemusicarchive-org\/tracks\/[A-Za-z0-9_./-]+\.(?:mp3|bin))$/.test(entry.url))) {
      throw new Error(`Invalid radio source: ${entry.file}`);
    }
  }

  await mkdir(audio, { recursive: true });
  const selected = media.filter(include);
  const pending = selected.values();
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (const entry of pending) {
      const destination = new URL(entry.file, audio);
      if (await matches(destination, entry)) continue;
      const temporary = new URL(`${entry.file}.${process.pid}.partial`, audio);
      try {
        if (entry.url.startsWith("radio-originals/")) {
          await copyFile(new URL(entry.url, manifest), temporary);
        } else {
          // Maou Audio links each original download to its public song page.
          const song = maou.exec(entry.url)?.[1];
          await curl("curl", [...(song ? ["--referer", `https://maou.audio/${song}/`] : []), "--fail", "--silent", "--show-error", "--location", "--proto", "=https",
            "--proto-redir", "=https", "--retry", "2", "--connect-timeout", "10", "--max-time", "90",
            "--max-filesize", String(entry.bytes), "--output", fileURLToPath(temporary), entry.url]);
        }
        if (!await matches(temporary, entry)) throw new Error("size or SHA-256 changed");
        await rename(temporary, destination);
      } catch (error) {
        throw new Error(`Could not prepare radio track ${entry.file}`, { cause: error });
      } finally {
        await rm(temporary, { force: true });
      }
    }
  }));
  console.log(`Verified ${selected.length} radio tracks.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await prepareRadio();
