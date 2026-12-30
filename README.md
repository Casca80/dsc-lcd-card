# DSC LCD – Home Assistant dashboard card

Ett fristående LCD-inspirerat statuskort för [DSC Neo ITv2](https://github.com/Casca80/dsc-neo-itv2).

- Hittar larmområden och sektioner automatiskt via integrationen.
- Visar till-/frånkoppling, öppna sektioner, fel och nätspänningsindikering.
- Bläddringsknappar och automatisk visning av sektionshändelser.
- Inga externa JavaScript-beroenden. Minimal layout visar status; Full layout är en grafisk HS2LCD-inspirerad panel med knappsats.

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

## Ett kort per larmområde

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

## Layout (v1.4.0)

Välj **Layout: Minimal – LCD** för det gamla statuskortet, eller **Full – LCD och knappsats** för den HS2LCD-inspirerade layouten med knappar. Områdesvalet styr både displayen och knappsatsen. Med **Visa alla områden på vald panel** blir knappsatsen global: alla visade områden omfattas av åtgärden. Bläddring på displayen ändrar inte knappsatsens tillhörighet.

```yaml
type: custom:dsc-lcd-card
entity: alarm_control_panel.omrade_1
layout: full
all_areas: false
```

| Knapp | Vad som händer |
|---|---|
| Kod | Larmar på om området är av, annars av |
| Övre höger (hus med person), sedan kod | Hemmatillkoppling |
| Hus utan person, sedan kod | Bortatillkoppling |
| Klocka | Visar om dörrsignalen är på, kan inte ändra den |
| Nedre höger (dörr) | Kräver `trial_keypad`. Av: larmar på utan kod efter ett andra tryck. På: snabbutgång |
| `*` och sedan `2` | Visar aktuella fel, pilarna bläddrar |
| `#` | Raderar eller avslutar |

Som standard slår du en kod med 4 eller 6 siffror och bekräftar med `*`. Enbart kod larmar då på i bortaläge.

**Experimentellt:** med `trial_keypad: true` i YAML skickas en fyrsiffrig kod direkt, utan bekräftelse, och panelen får själv välja hemma eller borta. Det kräver integrationen Rev4. Att larma på utan kod kräver också att snabbtillkoppling är tillåten i panelen ([015] alternativ 4). Funktionen tar emot högst 128 kommandon, sedan måste integrationen startas om.

Vid blandat läge, där några områden är på och andra av, tar knappsatsen inte emot någon kod. Använd då ett kort per område.

Alla paneler lämnar inte en fellista via ITv2. Då visas "Orsak okänd", och indikeringen för nätspänning kan visa OK utan att panelen har rapporterat det. Lita på den fysiska panelen.

Version 1.4.0 är testad i simulering, ännu inte mot en riktig panel.

- Kod lagras inte i kortets konfiguration eller webbläsarlagring, och raderas vid bekräftelse, avbrott, kontaktbortfall eller efter 25 sekunder. Home Assistants tjänsteanrop kan däremot hamna i loggar/historik; se integrationsguiden för hantering av koder.
- Knappsatsen skickar HA-tjänsteanrop, inte råa knapptryckningar till panelen. Brand-, hjälp- och överfallsknappar samt övriga ej implementerade funktioner är inaktiva.
- Efter en begäran visas inväntad status från panelen. Vid fel, timeout eller delvis lyckad global begäran: kontrollera varje områdes faktiska status. Inga automatiska omförsök.
- Den globala funktionen kräver giltig status för alla valda områden och en kod som är behörig i dem.

Detta är inte en fullständig fysisk manöverpanel. Behåll den fysiska panelen och ordinarie larmövervakningen.

**Använd aldrig kortet som enda larmövervakning.**

## Licens och källa

GPL-3.0-or-later. Detta är displaykortet v1.1.0 från [Casca80/dsc-neo-itv2](https://github.com/Casca80/dsc-neo-itv2/blob/c5752d7553cb1b636734729eb9dcbc432d83b6df/www/dsc-lcd-card.js), nu paketerat separat och vidareutvecklat med områdesfiltrering i v1.2.0 valbar knappsats i v1.3.0 och grafisk panel med fellista i v1.4.0. Integrationen bygger på [LawPauls HA_DSC_Neo_ITv2](https://github.com/LawPaul/HA_DSC_Neo_ITv2).
