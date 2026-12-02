# Meus voos

Página estática do diário exportado do [FlightRadar24](https://my.flightradar24.com/altinodantas/). O site não lê o CSV direto: o comando abaixo gera `js/flights.js`, que é o arquivo servido no GitHub Pages.

## Atualizar o diário

1. No FlightRadar24, exporte o diário em CSV. O arquivo vem com um nome neste formato:

   `flightdiary_AAAA_MM_DD_HH_MM.csv`

2. Coloque esse CSV na raiz do projeto, ao lado de `index.html`. Pode deixar os exports antigos. O script usa o arquivo `flightdiary_*.csv` cujo nome fica por último na ordem alfabética, que é o export mais recente.

3. Na raiz do projeto, rode:

```bash
python3 scripts/build_flights.py
```

O comando regrava `js/flights.js` e imprime a quantidade de voos e o CSV usado. Não edite `js/flights.js` à mão.

4. Abra `index.html` no navegador, ou publique o commit no GitHub Pages, para ver o diário novo.

Precisa de Python 3. Não há dependências para instalar.

## Aeroporto novo

Se um trecho usar um aeroporto que ainda não está em `js/airports.js`, o voo entra na lista, mas não aparece no mapa. Inclua o código IATA com cidade, nome, país, latitude e longitude nesse arquivo e rode o comando de novo.
