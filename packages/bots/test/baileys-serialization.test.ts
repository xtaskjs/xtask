import { createRequire } from "node:module";
import { describe, expect, test } from "vitest";
import { proto } from "@whiskeysockets/baileys/WAProto/index.js";
import { BaileysAdapter } from "../src/adapters/whatsapp/BaileysAdapter";

const require = createRequire(import.meta.url);
const baileysRequire = createRequire(require.resolve("@whiskeysockets/baileys/package.json"));
const { WhisperMessage } = baileysRequire("libsignal/src/protobufs.js");

describe("Baileys protobuf serialization", () => {
  test("round-trips a WhatsApp message through the adapter", async () => {
    expect(Buffer.from(proto.Message.encode({ conversation: "/hello" }).finish()))
      .toEqual(Buffer.from("0a062f68656c6c6f", "hex"));
    const encoded = proto.WebMessageInfo.encode({
      key: { remoteJid: "123@s.whatsapp.net" },
      message: { conversation: "/hello" },
    }).finish();
    const decoded = proto.WebMessageInfo.decode(encoded);
    let onMessage: (payload: any) => Promise<void>;
    const replies: any[] = [];
    const adapter = new BaileysAdapter({
      ev: { on: (_event, handler) => { onMessage = handler; } },
      sendMessage: async (jid, message) => { replies.push({ jid, message }); },
    });
    adapter.setMessageHandler(async (context) => {
      expect(context.chatId).toBe("123@s.whatsapp.net");
      expect(context.text).toBe("/hello");
      expect(context.command).toBe("/hello");
      await context.reply("hi");
    });
    adapter.initialize({});
    await onMessage!({ messages: [decoded] });
    expect(replies).toEqual([{ jid: "123@s.whatsapp.net", message: { text: "hi" } }]);
  });

  test("preserves libsignal WhisperMessage wire format", () => {
    const wire = Buffer.from("0a0201021007180322020304", "hex");
    const message = WhisperMessage.decode(wire);
    expect(message.counter).toBe(7);
    expect(message.previousCounter).toBe(3);
    expect(Buffer.from(message.ephemeralKey)).toEqual(Buffer.from([1, 2]));
    expect(Buffer.from(message.ciphertext)).toEqual(Buffer.from([3, 4]));
    expect(Buffer.from(WhisperMessage.encode(message).finish())).toEqual(wire);
  });
});
