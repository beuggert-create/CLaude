# beuggert.com

Startseite mit zwei getrennten Anmeldungen: **Privat** und **Projekte**. Node.js ab Version 20, ohne weitere Pakete.

## Lokal starten

```sh
mkdir data && cp data.example/content.json data/
npm run user add privat beat      # fragt nach dem Passwort
npm run user add projekte beat
npm start                         # http://localhost:3080
```

`data/` enthält Zugänge und Links. Der Ordner gehört nicht ins Repository.

- `content.json`: die Einträge der beiden Bereiche. Jeder Eintrag schwebt als 3D-Wort vor der Wand; `text` und `url` sind freiwillig. Mit `items` (Liste mit `title`, `text`, `url`, `image`) öffnet er eine eigene Seite mit Bildplatten. Änderungen gelten sofort.
- `bilder/privat/` und `bilder/projekte/`: die Bilder zu `image`, nur nach der Anmeldung im jeweiligen Bereich abrufbar.
- `users.json`: Zugänge, Passwörter nur als scrypt-Hash. Verwalten mit `npm run user add|remove|list`. Ein neues Passwort beendet bestehende Sitzungen.

Sitzungen dauern 12 Stunden und enden bei einem Neustart. Nach 8 Fehlversuchen ist die Anmeldung für 15 Minuten gesperrt.

## 3D

`public/3d/` enthält [three.js](https://threejs.org) 0.188 (MIT) und zwei eigene Szenen: `eingang.js` (Startseite und Anmeldung) und `wand.js` (alle Seiten dahinter). `rund/` enthält jeden Buchstaben als Körper, eine Datei je Zeichen; geladen wird nur, was auf der Seite steht. `tools/rund.py` berechnet sie aus Instrument Sans und ist nur nötig, wenn Zeichen dazukommen. Titel und Einträge stehen als Text im HTML; ohne JavaScript oder WebGL bleibt dieser Text sichtbar und alles bedienbar.

## Auf dem VPS

```sh
useradd --system --home /var/lib/beuggert --shell /usr/sbin/nologin beuggert
git clone https://github.com/beuggert-create/CLaude /opt/beuggert.com
cp /opt/beuggert.com/deploy/beuggert.service /etc/systemd/system/
install -d -o beuggert -g beuggert -m 700 /var/lib/beuggert
install -o beuggert -g beuggert -m 600 /opt/beuggert.com/data.example/content.json /var/lib/beuggert/
cd /opt/beuggert.com
sudo -u beuggert DATA_DIR=/var/lib/beuggert node bin/user.mjs add privat beat
sudo -u beuggert DATA_DIR=/var/lib/beuggert node bin/user.mjs add projekte beat
systemctl enable --now beuggert
```

Danach `deploy/nginx-location.conf` in den HTTPS-Block von beuggert.com übernehmen, mit `nginx -t` prüfen und nginx neu laden.

## Tests

`npm test`
