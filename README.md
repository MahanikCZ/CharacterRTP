# Character RTP

Desktopová aplikace pro Windows na tvorbu herních postav (Tauri + Three.js).
Teď obsahuje zjednodušenou kostru postavy složenou z primitiv a export do
glTF/GLB a OBJ:

- **Hlava** elipsoid, **hrudní koš** a **pánev** kvádry, **ňadra** koule (jen žena).
- **Páteř** 6 obratlů (válce) a 7 spojů (koule), **klíční kosti** válce.
- **Klouby** (ramena, lokty, zápěstí, kyčle, kolena, kotníky, klouby prstů) koule,
  **dlouhé kosti** a **články prstů** válce, **dlaň** a **nárt** ploché kvádry.
- Presety **Muž / Žena / Dítě 6 let**, posuvník **výšky v cm**, přepínač **T-pose / A-pose**.
- Posuvníky ukazují centimetry, uvnitř se ukládají jako poměry k výšce, takže změna
  výšky zachová proporce. Meze posuvníků odpovídají realistickému rozmezí
  (asi 99 % lidí) podle dokumentu „Proporce lidské kostry pro editor“.

### Procedurální kost (prototyp: holenní kost)

Holenní kost už není válec, ale organický tvar složený z průřezů podél osy
kosti (`src/loft.js`, data v `src/bones/tibia.js`). Každý průřez je elipsa
upravená několika parametry: trojúhelníkovost dříku (ostrá hrana holeně),
zářez mezi kondyly, drsnatina pod kolenem a vnitřní kotník. Rozměry jsou
poměry k délce bérce, takže kost se natahuje s posuvníky délky nohou
a tloušťku mění posuvník „Tloušťka kloubů a kostí“. Stejná data
popisují i vzdálenostní pole, takže kost funguje v retopologii i exportu.
V sekci Nohy jde přepnout zpět na jednoduchý válec.

### Páteř z jednotlivých obratlů

Páteř tvoří 24 obratlů ve správném počtu: 7 krčních (C1–C7), 12 hrudních
(Th1–Th12) a 5 bederních (L1–L5). Dole je kost křížová s kostrčí. Mezi obratli
jsou místo koulí meziobratlové ploténky (mezi C1 a C2 ploténka není, stejně
jako ve skutečnosti). Každý obratel je procedurální tvar ze vzdálenostního pole
(`src/bones/vertebra.js`): tělo se zúženým pasem, pedikly, ploché laminy kolem
páteřního kanálu, kloubní výběžky a zploštělé výběžky (trnový je z boku vysoký
a zezadu tenký, bederní příčné jsou tenké pásky, hrudní mají kyjovitý konec).
Krční obratle mají v příčných výběžcích otvor pro tepnu a rozeklaný trn
(C2–C6), C1 (nosič) je prstenec s postranními hmotami, C2 (čepovec) má zub.
Rozměry jsou průměry z morfometrických studií (Panjabi 1991, metaanalýza
bederních obratlů PMC11624215, hrudní páteř PMC3047895).

Páteř je prohnutá do tvaru S (`src/bones/spine.js`): sklon kosti křížové
asi 40°, bederní lordóza 50° (dvě třetiny v L4–S1), hrudní kyfóza 35°
s vrcholem kolem Th7, krční lordóza asi 18°. Křivka je vyvážená, horní
okraj C1 leží svisle nad horní plochou S1. Jemné tvary obratlů se při spuštění
dopočítají na pozadí, takže se nejdřív na pár sekund ukážou v hrubším
rozlišení.

### Pánev, kyčelní kloub a stehenní kost

**Stehenní kost** (`src/bones/femur.js`) má hlavici, krček skloněný
o kolodiafyzární úhel (muž 128°, dítě 6 let asi 136°) a natočený dopředu
(anteverze 12°, u dítěte až 25°), velký a malý chocholík, dřík s předním
obloukem a hřebenem vzadu a dole dva kondyly s jamkou mezi nimi a žlábkem
pro čéšku. Hlavice leží přesně ve středu kyčelního kloubu a kondyly na
kolenní štěrbině, takže kost sedí na holenní kost.

**Pánev** (`src/bones/pelvis.js`) tvoří obě kosti pánevní: lopata kosti
kyčelní s hřebenem a trny, kyčelní jamka (polokoule otevřená do strany,
dolů a dopředu, s mezerou na chrupavku), kost sedací s hrbolem a kost
stydká se sponou. Kosti se napojují na kost křížovou páteře. Tvar se počítá
z rozměrů postavy (šířka pánve, vzdálenost kyčlí, výška pánve) a liší se
pro muže a ženu: ženská pánev je širší a nižší, sedací hrboly jsou dál od
sebe a podsponový úhel je tupý.

**Lýtková kost a koleno** (`src/bones/knee.js`): lýtková kost leží zevně
vzadu na bérci, hlavice je asi 2 cm pod kloubní plochou holenní kosti a dole
tvoří zevní kotník, který sahá níž než vnitřní. V kolenním kloubu je vpředu
čéška (plochá kost s hrotem dolů nad žlábkem stehenní kosti) a na holenní
kosti dva menisky (vnitřní tvaru C, zevní téměř O), zvenku vysoké asi 6 mm.

**Hrudní koš a rameno** (`src/bones/thorax.js`, `src/bones/shoulder.js`):
12 párů žeber, každé od hlavičky u hrudního obratle přes konec příčného
výběžku a úhel žebra obloukem dopředu. Žebra 1–7 se chrupavkou připojují
k hrudní kosti (rukojeť, tělo, mečovitý výběžek), 8–10 k chrupavce nad sebou
(žeberní oblouk), 11–12 jsou volná. Klíční kost tvaru S vede od rukojeti
hrudní kosti k nadpažku lopatky. Lopatka leží na zadní straně hrudníku,
má hřeben, nadpažek, zobákovitý výběžek a mělkou kloubní jamku, ve které
sedí hlavice pažní kosti. Žena má menší hrudník, kratší hrudní kost a menší
hlavici pažní kosti, dítě víc vodorovná žebra a kulatější hrudník.
Žebra a klíční kosti jsou trubky podél hladké křivky (`tube` v `src/primitives.js`).

V sekci Nohy jde přepnout zpět na jednoduché tvary (válce, koule, kvádr).

### Knihovna procedurálních modelů

Ikona knížky vpravo nahoře přepne do knihovny. Vlevo je seznam procedurálních
modelů (hrudní koš a ramena, holenní, stehenní a lýtková kost, koleno a bérec, pánev s kyčelními klouby, celá páteř a jednotlivý obratel), uprostřed se zobrazí
samotný model. Vpravo jde měnit jeho velikost (u holenní kosti i tloušťku
a stranu těla, u obratle výběr C1 až L5), zobrazit modře průřezy, ze kterých
kost vzniká, a zkontrolovat rozměry v milimetrech. Model jde i samostatně
převést na síť čtyřúhelníků a exportovat. Nový model se do knihovny přidá
jednou položkou v `src/sections/index.js`.

### Retopologie a export

Sekce **Retopologie a export** spojí všechny části kostry do jednoho
uzavřeného těla a pokryje ho sítí ze samých čtyřúhelníků (quadů):

1. Každé těleso je popsané vzdálenostním polem (`src/sdf.js`). Pole se spojí
   hladkým sjednocením, takže v kloubech vzniknou plynulé přechody
   (posuvník **Zaoblení spojů**). Proporce se nemění: zaoblení jen vyplní
   kouty mezi tělesy a u malých těles (prsty) je automaticky menší.
2. Povrch se vytáhne metodou Surface Nets (`src/remesh.js`): každá hrana
   mřížky, kterou protíná povrch, dá jeden čtyřúhelník. Hustotu řídí
   posuvník **Velikost čtyřúhelníku**.
3. Síť se vyhladí (rovnoměrnější čtyřúhelníky) a vrcholy se přitáhnou zpět
   na povrch. Výpočet běží na pozadí, aplikace nezamrzá.

Export: **spojené tělo** nebo **jednotlivé části**, ve formátu GLB, glTF nebo OBJ.
OBJ uloží přímo čtyřúhelníky. glTF/GLB umí ukládat jen trojúhelníky, každý
čtyřúhelník se v něm uloží jako dva (Blender je umí při importu spojit zpět).

Omezení: čtyřúhelníky sledují pravidelnou mřížku, ne tvar těla (jako
u Quad Remesheru). Jako další krok je v plánu síť zarovnaná podle tvaru.

## Nejjednodušší cesta: stáhnout hotovou instalačku

Po každé změně v repozitáři GitHub sám sestaví instalačku pro Windows.

1. Otevři https://github.com/MahanikCZ/CharacterRTP/actions
2. Klikni na nejnovější zelený běh **Windows build**.
3. Dole v části **Artifacts** stáhni `CharacterRTP-instalacka` (zip).
4. Rozbal ho a spusť `Character RTP_0.1.0_x64-setup.exe`.
   Windows může ukázat modré okno „Systém Windows ochránil počítač“:
   klikni **Další informace → Přesto spustit** (aplikace zatím není podepsaná).

## Spuštění ze zdrojových kódů (pro vývoj)

Jednou nainstaluj (stačí potvrzovat výchozí volby):

1. **Node.js LTS**: https://nodejs.org
2. **Visual Studio Build Tools**: https://visualstudio.microsoft.com/visual-cpp-build-tools/
   V instalátoru zaškrtni **Desktop development with C++** (Vývoj desktopových aplikací v C++).
3. **Rust**: https://rustup.rs → stáhni `rustup-init.exe`, spusť a zmáčkni Enter.
4. Restartuj počítač.

Pak ve složce projektu (např. `R:\CharacterRTP`):

1. Klikni do adresního řádku Průzkumníka, napiš `cmd` a zmáčkni Enter.
2. Napiš `npm install` a Enter (jen poprvé, chvíli trvá).
3. Napiš `npm run app` a Enter. První spuštění trvá několik minut
   (kompiluje se), další už jsou rychlé. Otevře se okno aplikace.

Hotovou instalačku si můžeš sestavit sám příkazem `npm run exe`;
najdeš ji v `src-tauri\target\release\bundle\nsis`.

## Ovládání

- Levé tlačítko myši: otáčení, pravé: posun, kolečko: přiblížení,
  klávesa **F** nebo tlačítko **Vycentrovat pohled**: zobrazí celý model.
- Vpravo posuvníky a číselná pole. Model se mění okamžitě.
- Menu **Soubor → Exportovat**: GLB, glTF nebo OBJ.
  Jednotky jsou metry, osa Y míří nahoru (standard glTF, Godot i Blender).
  Každá část je v exportu samostatný objekt s názvem (např. `Loket_L`,
  `Pater_obratel_hrudni_1`); `_L` je levá strana postavy, `_R` pravá.
  Postava stojí na zemi (Y = 0) a dívá se ve směru +Z.

## Struktura projektu

| Soubor | Co dělá |
|---|---|
| `src/anatomy.js` | Proporce a meze posuvníků pro presety Muž / Žena / Dítě |
| `src/skeleton.js` | Sestavení kostry z kloubů, kostí a těles |
| `src/primitives.js` | Základní tělesa: kvádr, koule, elipsoid, válec |
| `src/loft.js` | Organický tvar z průřezů (loft) |
| `src/bones/tibia.js` | Průřezy holenní kosti podle anatomických měr |
| `src/bones/vertebra.js` | Tvar a rozměry obratlů C1–L5, plotének a kosti křížové |
| `src/bones/spine.js` | Složení páteře z obratlů a plotének, prohnutí do S |
| `src/bones/femur.js` | Tvar stehenní kosti |
| `src/bones/pelvis.js` | Tvar pánve a kyčelní jamky |
| `src/bones/knee.js` | Lýtková kost, čéška a menisky |
| `src/bones/thorax.js` | Žebra, chrupavky a hrudní kost |
| `src/bones/shoulder.js` | Hrudní kost, lopatka a pažní kost (tvar) |
| `src/bones/skull.js` | Lebka a dolní čelist ze skutečného modelu, varianty přes měřicí body |
| `src/bones/skullvariant.js` | Míry lebky podle pohlaví, věku a populace → cílové polohy měřicích bodů |
| `src/bones/tps.js` | Thin-plate spline: hladká deformace prostoru podle dvojic bodů |
| `src/bones/shapes.js` | Společná tělesa pro kosti (destička, kapsle, elipsoid) |
| `src/face/tissue.js` | Tabulka tlouštěk měkkých tkání obličeje (pohlaví, věk, BMI) |
| `src/face/face.js` | Obličej z lebky: kolíky tkání, povrch kůže, šablona sítě s kruhy kolem očí a úst |
| `src/face/parts.js` | Díly hlavy pro editor (kůže, dočasné oči a podstavec, kolíky) |
| `src/face/face.worker.js` | Počítá obličej na pozadí |
| `src/partmesh.worker.js` | Dopočítá jemné tvary obratlů na pozadí |
| `src/sdf.js` | Vzdálenostní pole těles a jejich hladké spojení |
| `src/remesh.js` | Retopologie: spojené tělo pokryté čtyřúhelníky |
| `src/remesh.worker.js` | Spouští retopologii na pozadí |
| `src/sections/index.js` | Sekce v levém panelu a jejich posuvníky |
| `src/mesh.js` | Síť (vrcholy, hrany, plochy) a převod pro Three.js |
| `src/export.js` | Export GLB, glTF a OBJ |
| `src/main.js` | Okno: 3D náhled, panely, menu |
| `src-tauri/` | Desktopová část (Rust): okno a ukládání souborů |

## Lebka a dolní čelist

Lebka je ze skutečného modelu (Meshy, vygenerovaný autorem projektu), jednorázově připraveného skripty v `tools/skull`:
převod na milimetry (délka glabella–opisthocranion 186 mm), srovnání do frankfurtské roviny, oddělení dolní čelisti
minimálním řezem, zjednodušení na 40 000 + 10 000 trojúhelníků a 41 kraniometrických bodů (`src/assets/skull_landmarks.json`).

- `src/assets/skull.bin` – síť lebky a čelisti v mm a vzdálenostní pole na mřížce 2 mm (pro spojení do jednoho těla).
- `src/bones/skull.js` – díly lebky ve světě, otevření úst (otočení čelisti kolem kloubů), kontrolní body.
- V postavě lebka nahrazuje elipsoid hlavy: výška lebky je 95 % výšky hlavy, velký týlní otvor leží nad C1
  a páteř sahá až ke spodině lebky (horní okraj C1 asi 10 mm pod basionem).
- V knihovně: „Lebka a dolní čelist“ s posuvníkem otevření úst a zobrazením měřicích bodů (do exportu nejdou).
- Pro spojené tělo se lebka mírně nafoukne (max. 0,45 × velikost čtyřúhelníku), aby tenké kosti nezmizely.

### Varianty lebky (pohlaví, věk, populace)

Výchozí model je průměrný dospělý muž (evropský typ). Ostatní varianty vznikají deformací přes měřicí body:

1. `src/bones/skullvariant.js` má pro 15 kraniometrických měr (Howellsovy zkratky GOL, XCB, BBH, WFB, ZYB, NPH, NLH,
   NLB, OBB, OBH, BNL, BPL a šířka, výška brady a ramene dolní čelisti) cílový poměr k výchozí lebce:
   žena proti muži, populace proti evropskému typu a růst od 6 let do dospělosti (mozkovna dorůstá dřív než obličej).
   Navíc tvarové znaky v mm: nadočnicové oblouky, bradavkový výběžek, brada, úhel čelisti, plochost nosu.
2. Každá míra posouvá svou skupinu bodů podél jedné osy; síly se dopočítají Newtonovou metodou tak, aby všechny míry
   trefily cíl.
3. `src/bones/tps.js` (thin-plate spline) pak deformuje lebku i čelist jednou společnou funkcí, takže zuby a klouby
   čelisti stále do sebe zapadají. Vzdálenostní pole pro spojené tělo se čte přes inverzní spline.

Poměry jsou zaokrouhlené odhady podle průměrů skupin z Howellsovy databáze a literatury o růstu lebky; půjdou upřesnit.
V editoru: sekce **Hlava** (pohlavní znaky 0–1, věk, populace, šířka a výška obličeje, šířka nosního otvoru a dolní
čelisti, nadočnicové oblouky, vysunutí brady a posun dolní čelisti pro předkus a podkus v mm; šířka a délka hlavy mění mozkovnu), v knihovně „Lebka a dolní čelist“ s kontrolou dosažených měr.
Presety: muž 1 / 25 let, žena 0 / 25 let, dítě 0,5 / 6 let. Zuby jsou zatím dospělé (dětský chrup přijde se zuby).

## Hlava s obličejem (neutrální)

V knihovně je položka **Hlava s obličejem (neutrální)**: realistický obličej postavený na lebce postupem forenzní
rekonstrukce (`src/face/`).

1. **Kolíky tloušťky tkání.** Na lebku se kolmo „zapíchá“ asi 50 kolíků (32 druhů bodů, většinou po párech) dlouhých
   tolik, kolik měří kůže, tuk a sval nad kostí. Hodnoty jsou z Stephan & Simpson 2008 (T-tabulky) a De Greef a kol.
   2006 (967 lidí; vliv pohlaví, věku a BMI), pro děti Wilkinson 2002 a Stephan 2013. Čelo 4–6 mm, nos 2–3 mm, rty
   11–13 mm, brada 11 mm, tváře 18–24 mm. BMI mění hlavně tváře, čelist a krk, věk ztenčuje rty a zesiluje bradu.
2. **Povrch kůže** je vzdálenostní pole: vzdálenost ke kosti minus tloušťka tkáně (hladce interpolovaná z kolíků),
   upečená do mřížky 2,5 mm a rozmazaná, aby kůže nekopírovala drobné hrany kosti. Přidají se svaly, které vyplní
   prohlubně (spánkový sval, žvýkač, tukový polštář tváře), a pravidla pro to, co kolíky neurčí:
   oční koule 24 mm uprostřed očnice (rohovka asi 16 mm před vnějším okrajem očnice), koutky očí podle slzné kosti
   a okraje očnice; nos podle šířky nosního otvoru (+10 mm) a polohy nosní trny; ústní štěrbina asi 2 mm nad hranou
   horních řezáků, koutky pod vnitřním okrajem duhovky; rty jako polštářky nad a pod štěrbinou;
   krk jako eliptická trubka (obvod asi 38,5 cm muž, 33 cm žena, +0,6 cm na jednotku BMI).
3. **Šablona sítě** se na povrch promítne vždy stejně, takže každá postava má stejnou topologii (důležité pro tvarové
   klíče mimiky a lip sync): 128 sloupců kolem hlavy, čtvercová čepička na temeni bez trojúhelníků, řádky a sloupce
   ukotvené na střed očí, ústa a zvukovod. Kolem každého oka jsou kruhy hran až k okraji víček (víčko má i tloušťku,
   uvnitř je otvor pro oční kouli), kolem úst kruhy hran (nejvzdálenější vede po nosoretní rýze), štěrbina mezi rty
   a dovnitř ústní vak. Krk končí otevřeným okrajem na dočasném podstavci busty. Asi 9 800 vrcholů, téměř jen čtyřúhelníky.

Posuvníky: pohlaví, věk (6–80 let), postava (BMI 16–38), populace. Volba **Zobrazit** ukáže polovinu kůže s lebkou
a kolíky, nebo jen lebku s kolíky (kontrola). Export (GLB, glTF, OBJ) obsahuje kůži, dočasné oční koule a podstavec;
lebka a kolíky se neexportují. Varianty lebky se počítají pár sekund na pozadí. Uši, skutečné oči, zuby a mimika
přijdou v dalších krocích.

## Loket, předloktí, ruka, kotník a chodidlo

- `src/bones/distal.js` – loketní a vřetenní kost (předloktí v pronaci, kosti se kříží), zápěstí jako jeden blok
  (8 kůstek zjednodušeno, s karpálním tunelem) a zánártí jako jeden blok (hlezenní kost s kladkou, patní,
  loďkovitá, krychlová a klínové kosti, podélná klenba).
- Záprstní a nártní kosti a články prstů jsou trubky s rozšířenou bází a hlavičkou (`tube`), délky podle `SHARED`.
- Dolní konec pažní kosti má nově hrany končící nadkůstky místo plochého kvádru.
- Knihovna: „Loket, předloktí a ruka“ a „Kotník a chodidlo“.
- Pro spojené tělo se tenké trubky (konce prstů) zesílí na poloměr asi 0,9 krychličky, aby se nerozpadly.

### Revize proporcí (muž 175,5 cm)
Délky kostí v kostře proti průměrům z literatury: pažní 349 mm (315–345, měřeno i s hlavicí), vřetenní 256 (235–265),
loketní 282 (255–285), stehenní 461 (440–475), holenní ~418 (365–400, měřeno úhlopříčně), klíční ~165 (140–160),
lopatka výška 163 (150–175), hrudník 284 × 213 mm, pánev 273 mm, lebka 218 mm, ruka 187 mm, chodidlo (kosti) 259 mm.
Opraveno: střed hlezenního kloubu 0,048 H (84 mm; dřív 68 mm, chodidlo bylo nízké), poměr bérce ke stehnu 0,90
(dřív 1,00, bérec byl dlouhý), hrudní kost o 3 cm blíž páteři (hrudník byl hluboký), hrudník o 8 % širší,
ramenní klouby o 2,5 cm vpředu (klíční kost mířila moc dozadu), lopatky o 8 % menší.

## Kůže a textury

Sekce „Kůže a textury“ vyrábí textury kůže přímo v editoru (`src/body/skintex.js`): barvu z množství pigmentu (melanin) a prokrvení podle oblastí obličeje, pihy, znaménka, stařecké skvrny, póry (normálová mapa) a lesk T-zóny (drsnost). Stavy (podrážděná, prochladlá, červenání, unavená, nemocná, zpocená) se do textury zapečou pro náhled. Mapy oblastí a šumů vyrábí `tools/face/gnm/build_skin_maps.py` a `build_skin_noise.py`.

Vrásky věkem (čelo, kolem očí, kolem úst) jsou výškové mapy `src/assets/skin/head_wrinkles_1.png` z `tools/face/gnm/build_skin_wrinkles.py`: přibývají s věkem od 25 let a zapečou se do normálové mapy. Vrásky z mimiky (`head_wrinkles_2.png`: zdvižené obočí, zamračení, úsměv) se v editoru ukážou podle zvoleného výrazu a v Godotu je shader přimíchá sám podle tvarů výrazu postavy.

Ruce mají vlastní materiál `Kuze_ruce` s vlastním rozložením UV (`src/assets/hand_uv.bin`, asi 2,6× hustší textura než zbytek těla), které vyrábí `tools/body/handskin.py` spolu s mapami `hand_*.png`: vrásky nad klouby na hřbetu prstů (přibývají s věkem), rýhy v dlani, ohybové rýhy prstů a rýhy na zápěstí. Sílu řídí posuvník „Vrásky na rukou“.

Export glTF postavy uloží vedle souboru i kůži pro Godot 4: `postava_kuze.gdshader`, `postava_kuze.gd`, `postava_kuze_oblasti_1..3.png` a `postava_kuze_vrasky.png`. Stačí nechat soubory ve stejné složce projektu a skript `postava_kuze.gd` přetáhnout na kořenový uzel postavy. V Inspektoru pak jde vybrat stav a jeho sílu (dá se i animovat), a shader přidá prosvítání světla kůží (Forward+).

## Třetí strany

- Hlava GNM: model GNM Head od Googlu (https://github.com/google/GNM), licence Apache 2.0, viz `src/assets/GNM-LICENSE.txt`. Data `src/assets/gnm_head.bin` vyrábí `tools/face/gnm/build_asset.py`.
- Tělo postavy: základní síť, tvarové cíle (pohlaví, věk, svaly, váha, prsa), kostra ve stylu Mixamo a váhy kůže z MakeHumanu / MPFB2 (https://github.com/makehumancommunity/mpfb2), licence CC0 1.0. Data `src/assets/mh_body.bin` vyrábí `tools/body/build_body_asset.py` (zdroj dat: balíček Anny od NAVER LABS, Apache 2.0; jeho data pro SMPL nepoužíváme). Míchání tvarů v `src/body/body.js` napodobuje MakeHuman a Anny, sešití krku s hlavou GNM je v `src/body/character.js`.
