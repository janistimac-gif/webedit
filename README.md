# Webedit

**Verzija:** 0.0.0.1

Lokalen vizualni urejevalnik spletnih strani. Odpreš HTML datoteko, klikneš element na strani in ga urediš — besedilo, barve, odmike, atribute. Kadar želiš, odpreš še urejevalnik kode. Vse teče na tvojem računalniku, brez namestitve in brez zunanjih odvisnosti.

*A local, zero-dependency visual HTML editor with live preview and an optional AI assistant.*

[![Release](https://img.shields.io/github/v/release/janistimac-gif/webedit?label=release)](https://github.com/janistimac-gif/webedit/releases)
[![Preveri kodo](https://github.com/janistimac-gif/webedit/actions/workflows/check.yml/badge.svg)](https://github.com/janistimac-gif/webedit/actions/workflows/check.yml)
[![Licenca: MIT](https://img.shields.io/badge/licenca-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18-3c873a.svg)](https://nodejs.org/)

![Webedit – vizualno urejanje z inšpektorjem in predogledom](docs/screenshot.png)

## Zahteve

- Node.js 18 ali novejši (`node --version`)

## Prenos

```bash
git clone https://github.com/janistimac-gif/webedit.git
cd webedit
```

Lahko preneseš tudi ZIP z GitHub strani in ga razpakiraš.

## Zagon

Dvojni klik na `start.bat` ali v tej mapi:

```bash
node server.js --open
```

Brskalnik se odpre na `http://127.0.0.1:5173/`. Če je port zaseden, program sam poišče prostega.

Izbirne možnosti:

```bash
node server.js --root "C:\moja-stran" --port 5180 --open
```

- `--root` — mapa s tvojimi stranmi (privzeto mapa, v kateri zaženeš program)
- `--port` — vrata strežnika (privzeto 5173)
- `--open` — samodejno odpre brskalnik

Mapo lahko zamenjaš tudi v aplikaciji: klikni pot spodaj levo (`Koren`) in vnesi novo pot.

## Urejanje

1. Na levi izberi HTML datoteko (ali ustvari novo s klikom na `+`).
2. **Klik** na element v predogledu ga izbere; na desni se odpre inšpektor.
3. **Dvoklik** na element omogoči neposredno urejanje besedila. Potrdi s klikom izven elementa ali s `Ctrl+Enter`, prekliči z `Esc`.
4. V inšpektorju urejaš besedilo, videz (velikost pisave, barve, odmike, obrobe, postavitev), atribute ter element podvojiš, izbrišeš ali premakneš.
5. Gumb **Koda** odpre urejevalnik HTML z osvetljeno sintakso; predogled se sproti posodablja.
6. **Shrani** (`Ctrl+S`) zapiše datoteko. Pred vsakim shranjevanjem nastane varnostna kopija `<ime>.html.bak`.

Opomba: vizualne spremembe se zapišejo kot inline `style` na izbrani element. Zunanje datoteke CSS in JS ostanejo nedotaknjene.

## AI pomočnik

V desni plošči je zavihek **AI**. Pomaga pri besedilu, videzu in strukturi strani: opišeš, kaj želiš, in prejmeš predlog spremembe, ki ga z enim klikom uporabiš ali zavrneš.

1. Klikni **AI** v glavi desne plošče in nato zobnik (nastavitve).
2. Izberi ponudnika, vnesi naslov API, model in (če je potreben) ključ.
3. Izberi kontekst: **Izbrani element** (spremeni samo ta element) ali **Celotna stran** (model vrne celotno datoteko).
4. Napiši zahtevo in pritisni `Enter`. Odgovor se pretaka sproti; med prenosom ga lahko ustaviš.
5. Ko se prikaže **Predlog spremembe**, klikni **Uporabi**. Sprememba gre v zgodovino, zato jo lahko takoj razveljaviš s `Ctrl+Z`.

Podprti ponudniki:

| Ponudnik | Naslov API (privzeto) | Model (privzeto) |
| --- | --- | --- |
| Ollama (lokalno) | `http://127.0.0.1:11434/v1` | `qwen3:latest` |
| OpenAI-kompatibilno | `https://api.openai.com/v1` | `gpt-4.1-mini` |
| Anthropic | `https://api.anthropic.com` | `claude-sonnet-4-5` |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta` | `gemini-2.5-flash` |

Ponudnik **Ollama** uporablja domači Ollama API (`/api/chat`) in ne potrebuje ključa — vse ostane na računalniku. Za druge lokalne strežnike (npr. **LM Studio**, `http://127.0.0.1:1234/v1`) izberi **OpenAI-kompatibilno**; tudi tam ključ ni potreben.

Ključ shrani samo na tem računalniku v `.webedit-ai.json` v korenu projekta in se nikoli ne pošlje brskalniku nazaj. Datoteka je v `.gitignore` in ne sodi v repozitorij. Uporabiš lahko tudi okoljsko spremenljivko `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` ali `GEMINI_API_KEY` — takrat ključa v vmesniku ni treba vnašati.

> Zahteve se pošljejo izbranemu ponudniku. Če uporabiš spletni model, se trenutna koda strani (in izbrani element) pošlje ponudniku; pri lokalnem modelu vse ostane na napravi. Ne vnašaj skrivnosti v zahteve ali v strani, ki jih pošiljaš v obdelavo.

AI lahko vrne tudi samo nasvet brez kode — takrat se predlog ne prikaže. Če predloga ni mogoče prebrati kot HTML, to jasno sporoči.

## Bližnjice

| Bližnjica | Dejanje |
| --- | --- |
| `Ctrl+S` | shrani datoteko |
| `Ctrl+Z` | razveljavi (v kodi deluje običajno razveljavljanje) |
| `Ctrl+Shift+Z` / `Ctrl+Y` | ponovi |
| `Esc` | prekliči izbiro elementa |
| `Ctrl+Enter` | potrdi urejanje besedila v inšpektorju |
| `Ctrl+klik` na povezavo | odpre povezavo v novem zavihku |

## Kako deluje

- `server.js` — majhen strežnik brez odvisnosti. Posluša samo na `127.0.0.1`, bere in shranjuje datoteke znotraj izbrane mape ter streže predogled skupaj z relativnimi slikami, CSS in JS. Vsebuje tudi varen posrednik za AI (`/api/ai/chat`), ki pretaka odgovor ponudnika do brskalnika.
- `public/` — vmesnik, razčlenjevalnik HTML in vizualni urejevalnik (teče v brskalniku).
- `primeri/demo.html` — vzorčna stran za preizkus.

Vse deluje lokalno. Edina izjema je AI pomočnik: če izbereš spletnega ponudnika, se tvoja zahteva in koda strani pošljeta temu ponudniku. Z lokalnim modelom (Ollama, LM Studio) tudi AI ostane na napravi.

## Omejitve

- Ureja se ena HTML datoteka naenkrat. Zunanje datoteke CSS/JS lahko odpreš v urejevalniku kode, a vizualni inšpektor jih ne zna prepisovati.
- Predogled izvaja JavaScript strani. Strani, ki dinamično spreminjajo DOM, se lahko obnašajo drugače kot statični HTML.
- Strežniške strani (PHP, ASP, …) se ne izvajajo; vidiš surovo predlogo.
- Predogled izvaja kodo iz odprtih datotek. Odpiraj le strani, ki jim zaupaš.
- Varnostna kopija `.bak` se ob vsakem shranjevanju prepiše (shranjena je zadnja prejšnja različica).
- AI predlog se ne uporabi samodejno — vedno potrdiš z **Uporabi**. Pri načinu »celotna stran« model vrne celo datoteko, zato preglej predlog, preden ga uporabiš.
- Pri zelo velikih straneh se v AI pošlje samo prvih ~80.000 znakov kode; za take strani uporabi način »Izbrani element«.

## Struktura

```
server.js              strežnik, datotečni API in AI posrednik
public/
  index.html           vmesnik
  styles.css           videz vmesnika
  app.js               razčlenjevalnik, vizualno urejanje, koda, AI klepet
  favicon.svg
primeri/demo.html      vzorčna stran
docs/screenshot.png    posnetek vmesnika za README
start.bat              zagon na Windows z dvojnim klikom
package.json           metapodatki projekta in ukazi npm
.github/workflows/     samodejno preverjanje sintakse ob pushu
.github/ISSUE_TEMPLATE/ obrazci za prijavo napake in predlog funkcije
.github/FUNDING.yml    povezava za podporo projektu (PayPal)
CHANGELOG.md           zgodovina različic
SECURITY.md            navodila za prijavo varnostnih težav
LICENSE                licenca MIT
.webedit-ai.json       lokalne nastavitve AI (nastane ob shranjevanju, ni v repozitoriju)
```

## Prispevanje

Pred pošiljanjem sprememb zaženi:

```bash
npm run check
```

Ta ukaz preveri sintakso `server.js` in `public/app.js`. Enako preverjanje teče v GitHub Actions ob vsakem pushu in pull requestu.

## Podpri projekt

Webedit je brezplačen in brez oglasov. Če ti prihrani čas, lahko projekt prostovoljno podpreš prek PayPala:

**[Podpri prek PayPala →](https://www.paypal.com/donate/?business=janistimac%40hotmail.com&currency_code=EUR&item_name=Webedit)**

Neposredno na PayPal: `janistimac@hotmail.com`

## Licenca

Projekt je izdan pod licenco [MIT](LICENSE).
