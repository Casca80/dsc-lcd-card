# DSC LCD – Home Assistant dashboard card

Ett fristående LCD-inspirerat statuskort för [DSC Neo ITv2](https://github.com/Casca80/dsc-neo-itv2).

- Hittar larmområden och sektioner automatiskt via integrationen.
- Visar till-/frånkoppling, öppna sektioner, fel och nätspänningsindikering.
- Bläddringsknappar och automatisk visning av sektionshändelser.
- Inga externa JavaScript-beroenden. Kortet är för visning, inte för att styra larmet.

## Installation

[![Installera via Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Casca80&repository=dsc-lcd-card&category=plugin)

1. Installera [DSC Neo ITv2-integrationen](https://github.com/Casca80/dsc-neo-itv2) separat.
2. Öppna länken ovan eller lägg till det här repot som ett anpassat repository av typen **Dashboard** (Frontend i äldre HACS).
3. Installera kortet. Uppdatera webbläsaren.
4. Redigera din kontrollpanel, välj **Lägg till kort** och sök efter **DSC LCD**.

Om dashboardresurser hanteras i YAML behöver resursen läggas till manuellt enligt Marketplace-dialogen. Om kortet redan installerats manuellt, ta bort den gamla resursen `/local/dsc-lcd-card.js` (inklusive eventuell versionsparameter) för att undvika dubbelladdning. Befintliga kort behöver inte skapas om.

Alternativt kan kortet anges i kontrollpanelens YAML:

```yaml
type: custom:dsc-lcd-card
```

## Ett kort per larmområde (v1.2.0)

Redigera kortet och välj **Larmområde** i den visuella redigeraren. Lämna **Visa alla områden på vald panel** avstängt. Då visas bara valt områdes egen status och de sektioner som är tilldelade området, inklusive gemensamma sektioner som är tilldelade flera områden. En öppning eller stängning i ett annat, enskilt område styr inte kortets rotation; gemensamma sektioner visas på båda korten. Systemfel och nätspänningsindikering visas på varje kort.

Exempel, separat kort för två områden (använd dina egna entitets-ID:n):

```yaml
type: custom:dsc-lcd-card
entity: alarm_control_panel.omrade_1
```

```yaml
type: custom:dsc-lcd-card
entity: alarm_control_panel.omrade_2
```

Utan `entity` visas alla områden på en entydigt identifierad panel, som tidigare. Vill du välja en viss panel men fortfarande visa alla dess områden, ange `entity` och `all_areas: true`.

Kortet använder områdets `zones`-attribut från integrationen. Vid okänd tilldelning visas inte andra områdens sektioner som reserv. Om hela sektionslistan verkar vara ett reservvärde när flera områden finns, visas i stället **Okänd tilldeln.**. Kontrollera att ITv2 har läst in den verkliga områdeskonfigurationen. På äldre HA-versioner där visuell redigering inte stöds kan YAML användas.

Kortet hanterar ingen till- eller frånkoppling; använd den ordinarie HA-larmpanelen eller den fysiska manöverpanelen.

**Använd aldrig kortet som enda larmövervakning.**

## Licens och källa

GPL-3.0-or-later. Detta är displaykortet v1.1.0 från [Casca80/dsc-neo-itv2](https://github.com/Casca80/dsc-neo-itv2/blob/c5752d7553cb1b636734729eb9dcbc432d83b6df/www/dsc-lcd-card.js), nu paketerat separat och vidareutvecklat med områdesfiltrering i v1.2.0. Integrationen bygger på [LawPauls HA_DSC_Neo_ITv2](https://github.com/LawPaul/HA_DSC_Neo_ITv2).
