#!/usr/bin/env node
// Start the server over stdio, ask it for its tools, print them by group.
//   node scripts/list-tools.mjs
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync } from "node:fs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// run the build if there is one, otherwise the TypeScript source via bun
const entry = existsSync(join(root, "dist/index.js"))
  ? [process.execPath, [join(root, "dist/index.js")]]
  : ["bun", [join(root, "src/index.ts")]];

const GROUPS = [
  ["Read", ["search_emails", "read_email", "get_thread", "mark_emails"]],
  ["Clear out", ["trash_emails", "untrash_emails", "archive_emails",
                 "delete_email", "batch_delete_emails"]],
  ["Unsubscribe", ["get_unsubscribe_info", "unsubscribe_email"]],
  ["Labels", ["list_labels", "create_label", "delete_label", "apply_label",
              "remove_label", "batch_apply_labels", "batch_remove_labels"]],
  ["Filters", ["list_filters", "create_filter", "delete_filter"]],
  ["Drafts", ["create_reply", "create_draft", "list_drafts", "update_draft",
              "delete_draft"]],
  ["Attachments", ["list_attachments", "download_attachment",
                   "save_attachment_to_drive"]],
  ["Calendar", ["list_calendars", "list_events", "search_events", "get_event",
                "create_event", "update_event", "delete_event",
                "respond_to_event", "suggest_time"]],
  ["Account", ["authenticate_gmail"]],
];

const child = spawn(entry[0], entry[1], { stdio: ["pipe", "pipe", "ignore"] });
const send = (msg) => child.stdin.write(JSON.stringify(msg) + "\n");
send({ jsonrpc: "2.0", id: 1, method: "initialize", params: {
  protocolVersion: "2024-11-05", capabilities: {},
  clientInfo: { name: "list-tools", version: "1.0" } } });
send({ jsonrpc: "2.0", method: "notifications/initialized" });
send({ jsonrpc: "2.0", id: 2, method: "tools/list" });

let buffer = "", server = null;
child.stdout.on("data", (chunk) => {
  buffer += chunk;
  let cut;
  while ((cut = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, cut).trim();
    buffer = buffer.slice(cut + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.id === 1) server = msg.result?.serverInfo;
    if (msg.id === 2) {
      report(msg.result.tools);
      child.kill();
      process.exit(0);
    }
  }
});

function report(tools) {
  const names = new Set(tools.map((t) => t.name));
  console.log(`\x1b[1m\x1b[34m${server?.name ?? "gmail-manager"}\x1b[0m ` +
    `\x1b[2mv${server?.version ?? "?"}\x1b[0m · ` +
    `\x1b[1m${tools.length} tools\x1b[0m, no browser needed\n`);
  for (const [title, members] of GROUPS) {
    const have = members.filter((m) => names.has(m));
    if (!have.length) continue;
    const width = Math.max(40, (process.stdout.columns || 86) - 14);
    let line = [];
    const flush = (head) => {
      if (!line.length) return;
      console.log(`\x1b[33m${(head ? title : "").padEnd(12)}\x1b[0m` +
        `\x1b[37m${line.join("  ")}\x1b[0m`);
      line = [];
    };
    let head = true;
    for (const name of have) {
      if (line.join("  ").length + name.length + 2 > width) { flush(head); head = false; }
      line.push(name);
    }
    flush(head);
    have.forEach((m) => names.delete(m));
  }
  const rest = [...names];
  if (rest.length) console.log(`\x1b[33m${"Other".padEnd(12)}\x1b[0m${rest.join("  ")}`);
}
