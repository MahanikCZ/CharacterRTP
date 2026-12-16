# Character RTP

Desktopová aplikace pro Windows na tvorbu herních postav (Tauri + Three.js).
Teď obsahuje prototyp se třemi sekcemi a export do glTF/GLB a OBJ:

- **Celkové**: Velikost zvětší celý model rovnoměrně ve všech osách.
- **Kvádr**: Délka (Z), Šířka (X), Hloubka neboli výška (Y).
- **Koule**: vždy přesně přiléhá k vybrané boční ploše kvádru, výchozí výška
  jejího středu je 3/4 výšky kvádru. Nastavuje se Průměr a posun nahoru/dolů
  a do strany (bod dotyku nikdy neopustí plochu).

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
  Kvádr a koule jsou v exportu samostatné objekty („Kvadr“, „Koule“).

## Struktura projektu

| Soubor | Co dělá |
|---|---|
| `src/sections/global.js` | Sekce „Celkové“: velikost celého modelu |
| `src/sections/box.js` | Sekce „Kvádr“: vlastnosti a výpočet sítě |
| `src/sections/sphere.js` | Sekce „Koule“: přilehlá koule na ploše kvádru |
| `src/sections/index.js` | Seznam sekcí a sestavení celého modelu |
| `src/mesh.js` | Síť (vrcholy, hrany, plochy) a převod pro Three.js |
| `src/export.js` | Export GLB, glTF a OBJ |
| `src/main.js` | Okno: 3D náhled, panely, menu |
| `src-tauri/` | Desktopová část (Rust): okno a ukládání souborů |
