// Public values only. Never put secrets (RELAY_SHARED_KEY etc.) in the frontend.
// Fill these two in after creating the Google OAuth client and the Render service.
window.AI_OFFICE_CONFIG = {
  GOOGLE_CLIENT_ID: "", // <- value 1: same value as Render env GOOGLE_CLIENT_ID
  RELAY_URL: "",        // <- value 4: Render address, e.g. https://ai-office-relay.onrender.com
};
