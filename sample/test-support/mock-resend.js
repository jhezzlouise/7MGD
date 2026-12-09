const originalFetch = global.fetch;

global.fetch = async (input, options) => {
  const url = typeof input === "string" ? input : input.url;
  if (url !== "https://api.resend.com/emails") return originalFetch(input, options);
  return {
    ok: true,
    status: 200,
    json: async () => ({ id: "test-email-id" })
  };
};
