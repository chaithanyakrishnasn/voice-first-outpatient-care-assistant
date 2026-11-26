import { MemorySaver } from "@langchain/langgraph";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPracticeGraph, resumePractice } from "../../src/lib/voice/graph";
import { interpretTurn, ProviderUnavailable, synthesizeSpeech, transcribeAudio } from "../../src/lib/voice/providers";
import { encodeVoiceWav, isVoiceWav } from "../../src/lib/voice/wav";

const { generateContent, synthesizeSpeechMock } = vi.hoisted(() => ({
  generateContent: vi.fn(),
  synthesizeSpeechMock: vi.fn(),
}));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class { models = { generateContent }; },
}));
vi.mock("@google-cloud/text-to-speech", () => ({
  TextToSpeechClient: class { synthesizeSpeech = synthesizeSpeechMock; },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("voice practice", () => {
  it("clarifies, checkpoints an edit, and resumes confirmation", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const saver = new MemorySaver();
    const graph = createPracticeGraph(saver);
    const thread = { configurable: { thread_id: randomUUID() } };
    const decisionId = randomUUID();
    await graph.invoke({ turn: { requestId: decisionId, locale: "en-IN", reviewedText: "help" } }, thread);
    const restored = createPracticeGraph(saver);
    const latest = (await restored.getState(thread)).values.exchanges.at(-1);
    expect(latest.reply.pendingDecision.kind).toBe("clarification");
    const text = "I don't know if I had a fever.";
    await restored.invoke(resumePractice({ decision: "edit", requestId: randomUUID(), decisionId, revision: 1, reviewedText: text }), thread);
    const edited = (await restored.getState(thread)).values.exchanges.at(-1);
    expect(edited.reply).toMatchObject({ replyText: text, pendingDecision: { revision: 2, kind: "review" } });
    await restored.invoke(resumePractice({ decision: "confirm", requestId: randomUUID(), decisionId, revision: 2 }), thread);
    expect((await restored.getState(thread)).values.exchanges.at(-1).reply).toMatchObject({ replyText: "Practice review confirmed." });
  });

  it("encodes canonical PCM and rejects invalid headers", () => {
    const wav = new Uint8Array(encodeVoiceWav(Float32Array.of(-1, 0, 1)));
    expect(isVoiceWav(wav)).toBe(true);
    new DataView(wav.buffer).setUint32(24, 44_100, true);
    expect(isVoiceWav(wav)).toBe(false);
  });

  it("uses Wispr without forcing Telugu-only recognition and handles missing credentials", async () => {
    vi.stubEnv("WISPR_API_KEY", "");
    await expect(transcribeAudio(Buffer.alloc(1), "te-IN")).rejects.toBeInstanceOf(ProviderUnavailable);
    vi.stubEnv("WISPR_API_KEY", "test-key");
    const provider = vi.fn().mockResolvedValue(Response.json({ text: "నాకు cough ఉంది." }));
    vi.stubGlobal("fetch", provider);
    await expect(transcribeAudio(Buffer.alloc(1), "te-IN")).resolves.toBe("నాకు cough ఉంది.");
    expect(JSON.parse(provider.mock.calls[0][1].body)).toMatchObject({ language: ["te", "en"] });
  });

  it("validates Gemini's structured output and requests the matching playback voice", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubEnv("GOOGLE_CLOUD_PROJECT", "test-project");
    const translatedText = "പനി ഉണ്ടായിരുന്നോ എന്ന് എനിക്ക് അറിയില്ല.";
    generateContent.mockResolvedValueOnce({
      text: JSON.stringify({ intent: "translate", extractedText: "I don't know if I had a fever.", translatedText }),
    });
    await expect(interpretTurn("I don't know if I had a fever.", "en-IN", "ml-IN"))
      .resolves.toMatchObject({ intent: "translate", translatedText });
    generateContent.mockResolvedValueOnce({ text: JSON.stringify({ intent: "unknown" }) });
    await expect(interpretTurn("Some text", "en-IN")).rejects.toBeInstanceOf(ProviderUnavailable);
    synthesizeSpeechMock.mockResolvedValueOnce([{ audioContent: Uint8Array.of(1, 2, 3) }]);
    await expect(synthesizeSpeech(translatedText, "ml-IN")).resolves.toEqual(Buffer.from([1, 2, 3]));
    expect(synthesizeSpeechMock).toHaveBeenCalledWith(expect.objectContaining({
      voice: { languageCode: "ml-IN", name: "ml-IN-Chirp3-HD-Aoede" },
    }), expect.anything());
  });
});
