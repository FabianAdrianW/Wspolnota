# Wspólnota Fiołkowa 3A–3F — aplikacja (web + telefon)

PWA (React + Vite) z backendem Supabase. Jedna aplikacja działa w przeglądarce i instaluje się na telefonie („Dodaj do ekranu głównego”).

**Wersja robocza (projekt w toku):** https://fabianadrianw.github.io/Wspolnota/ (rejestracja wymaga kodu wspólnoty)

> *EN: Work in progress — an app for the 6-unit housing community I live in. React + Vite PWA on Supabase (Postgres with RLS, Realtime, Storage, Edge Functions, pg_cron, Vault). Two AI parts:*
> - *an **in-app assistant** with tool calling (adds events, files issues, checks the fund, sends messages) that runs with the logged-in resident's own permissions, never elevated ones;*
> - *an **autonomous quote pipeline**: before a recurring inspection it finds local contractors, emails them for quotes, reads prices out of their free-text replies with an LLM, and reports the cheapest offer to the board — with a median/market-price fallback when nobody answers. Every action of the automation and the assistant is logged.*

## Moduły
| Moduł | Co robi |
|---|---|
| Start | ogłoszenia zarządu (przypinane), najbliższe terminy, saldo funduszu, sprawy w toku, przypomnienie o głosowaniu |
| Czat | kanały: Ogólny, Remonty i usterki, Ogród/parking/śmieci, Luźne — na żywo |
| Prywatne | wiadomości 1:1 między sąsiadami (widzą je tylko nadawca i odbiorca), status „przeczytane” |
| Sprawy | sprawy / usterki (ze zdjęciem) / propozycje / rękojmia; priorytet, status, „popieram”, komentarze; sortowanie wg priorytetu lub poparcia |
| Kalendarz | widok miesiąca i lista, każdy mieszkaniec dodaje i edytuje, wydarzenia cykliczne (co rok / co 5 lat), eksport .ics do Google/Apple; szybkie dodanie obowiązkowych przeglądów |
| Fundusz | zbiórki z numerem konta, **kodem QR do przelewu** (standard polskich banków), BLIK na telefon, przycisk „Zapłaciłem”; zarząd potwierdza; status wpłat per lokal 3A–3F; wydatki z fakturami; saldo |
| Głosowania | ankiety z terminem, wyniki na żywo, kto jak głosował |
| Wyceny | automat: wyszukiwanie firm, maile z prośbą o wycenę, odczyt cen przez AI, raport od najtańszej; na dole „do ustalenia indywidualnie” z przykładową ceną |
| Dokumenty | protokoły, uchwały, umowy, faktury, sprawa z deweloperem |
| Kontakty | numery alarmowe (992, 112, 991, 994), fachowcy, telefony sąsiadów |
| Asystent AI | czat w prawym dolnym rogu — dodaje wydarzenia, zgłasza usterki, sprawdza fundusz, wysyła wiadomości; działa z uprawnieniami zalogowanej osoby |
| Automatyzacja (admin) | stan kluczy, test połączeń, harmonogram, dziennik wszystkich działań automatu i asystenta, adres webhooka |
| Mieszkańcy (zarząd) | akceptacja nowych kont, lokale, role, ustawienia wspólnoty |

## Role
- **Pierwsze konto = administrator.** Kolejne czekają na akceptację (ekran „Konto czeka na akceptację”).
- `admin` / `zarzad`: ogłoszenia, zbiórki, potwierdzanie wpłat, wydatki, głosowania, wyceny, kontakty, akceptacja mieszkańców.
- Rejestracja wymaga **kodu wspólnoty** (zakładka Mieszkańcy → „Kod wspólnoty”); kod sprawdza baza, bez niego konto nie powstaje.
- `mieszkaniec`: czat, prywatne, sprawy, kalendarz (pełna edycja), zgłaszanie wpłat, głosowanie, dokumenty.

## Backend (już wdrożony)
- Projekt Supabase: `drqctodgwtfphvjaunln` (eu-central-1, Frankfurt) — „Wspolnota Fiolkowa”.
- Migracje: `supabase/migrations/` (schemat, RLS, storage, realtime, cron, sekrety w Vault).
- Funkcje: `quotes-run` (cron codziennie 06:15 UTC + akcje zarządu + diagnostyka), `quote-inbound` (webhook odpowiedzi od firm), `assistant` (czat AI z narzędziami).

### Automat — co robi codziennie
1. Tworzy kolejny termin dla wydarzeń cyklicznych (np. przegląd kominiarski za rok).
2. Dla wydarzeń z 🤖 auto-wyceny: `remind_days` (domyślnie 30) dni przed terminem szuka firm (Google Places albo wyszukiwanie w sieci przez OpenRouter), wyciąga e-maile ze stron, wysyła zapytania (temat z kodem `[WYC-xxxxxxxx]`).
3. Po terminie odpowiedzi (domyślnie 10 dni) zamyka rundę: brak odpowiedzi → „do ustalenia indywidualnie” z ceną przykładową (mediana ofert lub cena rynkowa z sieci), wysyła raport mailem do zarządu.
4. Przypomina mieszkańcom mailem o wydarzeniach 7 dni i 1 dzień wcześniej.

## Do zrobienia przez Ciebie (jednorazowo)

### 1. Sekrety funkcji (Supabase → Edge Functions → Secrets)
| Nazwa | Wartość |
|---|---|
| `OPENROUTER_API_KEY` | klucz z openrouter.ai |
| `OPENROUTER_MODEL` | opcjonalnie, domyślnie `deepseek/deepseek-v4.1-flash-1017` |
| `ASSISTANT_MODEL` | opcjonalnie, model asystenta (musi obsługiwać tool calling); domyślnie jak wyżej |
| `RESEND_API_KEY` | klucz z resend.com (darmowy plan: 3000 maili/mies.) |
| `MAIL_FROM` | np. `Wspólnota Fiołkowa <wyceny@twojadomena.pl>` (domena zweryfikowana w Resend) |
| `MAIL_REPLY_TO` | adres, na który firmy odpowiadają, np. `oferty@twojadomena.pl` |
| `APP_URL` | adres aplikacji po wdrożeniu |
| `GOOGLE_PLACES_KEY` | opcjonalnie — dokładniejsze wyszukiwanie firm (Places API New). Bez klucza działa wyszukiwanie w sieci przez OpenRouter |

### 2. Logowanie e-mailem (Supabase → Authentication)
Domyślna poczta Supabase wysyła maile tylko do członków zespołu projektu. Wybierz jedno:
- **Sign In / Providers → Email → wyłącz „Confirm email”** (bezpieczne, bo każde nowe konto i tak akceptuje zarząd), albo
- **Emails → SMTP Settings** → Resend SMTP (`smtp.resend.com`, port 465, user `resend`, hasło = klucz API).
Dodatkowo **URL Configuration → Site URL** = adres aplikacji.

### 3. Odbieranie odpowiedzi od firm
Odpowiedzi trafiają na `MAIL_REPLY_TO`. Przekieruj je do webhooka:
```
POST https://drqctodgwtfphvjaunln.supabase.co/functions/v1/quote-inbound?secret=<INBOUND_SECRET>
```
`INBOUND_SECRET` odczytasz w Supabase SQL Editor:
```sql
select decrypted_secret from vault.decrypted_secrets where name = 'inbound_secret';
```
Najprościej: **Cloudflare Email Routing** (darmowe) + worker z pliku `email-worker/worker.js`.
Webhook przyjmuje też formularze Mailgun / SendGrid Inbound Parse.
Bez tego automat i tak działa — odpowiedź można wkleić w zakładce Wyceny („wklej odpowiedź”), AI odczyta cenę.

### 4. Wdrożenie strony
```bash
npm install
npm run build      # wynik w dist/
```
Push na `main` automatycznie buduje i publikuje aplikację na GitHub Pages: https://fabianadrianw.github.io/Wspolnota/ (workflow `.github/workflows/pages.yml`). Adres Supabase i klucz publiczny (publishable, bezpieczny w przeglądarce) są ustawione w workflow; lokalnie skopiuj `.env.example` do `.env`.

## Rozwój lokalny
```bash
npm install && npm run dev
```

## Uwagi prawne
- Głosowania w aplikacji to narzędzie do zbierania opinii; formalne uchwały wymagają podpisów wg ustawy o własności lokali.
- Dane osobowe mieszkańców (imię, lokal, telefon) widzą tylko zaakceptowani mieszkańcy. Warto przyjąć krótką informację RODO na zebraniu.
