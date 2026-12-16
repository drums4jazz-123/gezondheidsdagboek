# Gezondheidsdagboek

Persoonlijke PWA om per dag medicatie (naam + mg), een welzijnsscore op 20 en symptomen (5-puntsschaal met smileys) bij te houden, met export naar Excel (.xlsx met drie staafdiagrammen: score, medicatie in mg, symptomen) en JSON-back-up.

- Geen server, geen account: alle gegevens staan in de browseropslag (localStorage) van het toestel.
- Werkt offline dankzij de service worker (`sw.js`). Verhoog `VERSIE` in `sw.js` bij elke wijziging.
- Excel-bestand wordt in de browser opgebouwd door `xlsx.js` (eigen code, geen externe bibliotheken).

- Wijzigingen op een dag worden pas opgeslagen na de knop **Bevestigen**.
