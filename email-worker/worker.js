// Cloudflare Email Worker: przekazuje maile z adresu oferty@… do aplikacji wspólnoty.
// Ustaw zmienną WEBHOOK_URL = https://drqctodgwtfphvjaunln.supabase.co/functions/v1/quote-inbound?secret=<INBOUND_SECRET>
// Opcjonalnie FORWARD_TO = Twój prywatny adres (kopia maila).
import PostalMime from "postal-mime";

export default {
  async email(message, env) {
    const email = await new PostalMime().parse(message.raw);
    await fetch(env.WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: message.from, subject: email.subject ?? "", text: email.text ?? email.html ?? "" }),
    });
    if (env.FORWARD_TO) await message.forward(env.FORWARD_TO);
  },
};
