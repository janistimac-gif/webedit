# Varnost

## Podprte različice

| Različica | Podprta |
| --- | --- |
| 0.0.0.1 | da |

## Kako prijaviti ranljivost

Če najdeš varnostno težavo, je ne objavljaj javno kot issue. Uporabi zasebno
poročanje na GitHubu (**Security → Report a vulnerability**) ali odpri zasebno
razpravo z vzdrževalcem repozitorija. Navedi korake za ponovitev in, če je
mogoče, minimalen primer.

## Varnostni model

- Strežnik posluša samo na `127.0.0.1` in ni namenjen izpostavitvi v omrežju.
- Datotečni API dovoli branje in pisanje samo `.html`/`.htm` datotek znotraj
  izbrane korenske mape; poti se preverijo pred vsakim dostopom.
- Predogled se izvaja v `iframe` s peskovnikom, vendar izvaja JavaScript strani.
  Odpiraj samo strani, ki jim zaupaš.
- API ključi so shranjeni lokalno v `.webedit-ai.json`, ki je v `.gitignore` in
  se nikoli ne pošlje brskalniku nazaj.
- Pri spletnih AI ponudnikih se zahteva in koda strani pošljeta ponudniku; pri
  lokalnem modelu (Ollama, LM Studio) vse ostane na napravi.
