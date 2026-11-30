// Keep live credentials out of the browser-test server.
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input?.url ?? String(input);
  if (url.startsWith("https://generativelanguage.googleapis.com/")) {
    const payload = JSON.parse(init?.body ?? "{}");
    const { reviewedText, targetLocale } = JSON.parse(payload.contents[0].parts[0].text);
    const translations = {
      "hi-IN": reviewedText.includes("Demo Clinic") ? "अगली मुलाक़ात के लिए डेमो क्लिनिक से संपर्क करें।"
        : "यह कब शुरू हुआ? क्या आपको याद है?",
      "en-IN": "It started yesterday. I am not sure.",
      "kn-IN": reviewedText.includes("परसों") ? "ಮೊನ್ನೆ ಪ್ರಾರಂಭವಾಯಿತು. ನನಗೆ ಖಚಿತವಿಲ್ಲ." : "ನಿನ್ನೆ ಪ್ರಾರಂಭವಾಯಿತು. ನನಗೆ ಖಚಿತವಿಲ್ಲ.",
    };
    const text = JSON.stringify({
      intent: targetLocale ? "translate" : "review", extractedText: reviewedText,
      translatedText: targetLocale ? translations[targetLocale] : null,
    });
    return Response.json({ candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }] });
  }
  if (url !== "https://platform-api.wisprflow.ai/api/v1/dash/api") {
    return originalFetch(input, init);
  }
  const request = JSON.parse(init?.body ?? "{}");
  if (init?.headers?.Authorization !== "Bearer wisprbot-e2e" || !request.audio || !Array.isArray(request.language)) {
    return Response.json({ error: "Unexpected transcription fixture request" }, { status: 400 });
  }
  if (request.language[0] === "kn") throw new DOMException("Fixture timeout", "TimeoutError");
  if (request.language[0] === "en") return Response.json({ text: "yes" });
  return Response.json({ text: "मुझे cough है। मुझे पता नहीं कि बुखार था या नहीं।" });
};
