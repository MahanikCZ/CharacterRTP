# Příprava lebky (jednorázově)

Zdroj: `lidska-lebka.glb` (Meshy, 2,4 mil. trojúhelníků, normalizovaná velikost) – není v repozitáři kvůli velikosti (103 MB).

Skripty (Python 3 + numpy, scipy, fast-simplification) se spouští v pořadí ve složce s modelem:

1. `01_decode.py` – načte GLB, uloží pozice a indexy.
2. `02_weld.py` – svaří duplicitní vrcholy (švy UV) → uzavřená manifoldní síť, 1 kus.
3. `03_split_mandible_mincut.py` – oddělí dolní čelist minimálním řezem (max-flow) mezi semínky lebky a brady; řez vede přes styk zubů a čelistní klouby.
4. `04_close_parts.py` – zacelí otvory po řezu (vějířem), obě části jsou opět uzavřené.
5. `05_simplify.py` – kvadrikové zjednodušení: lebka 40 000, čelist 10 000 trojúhelníků.
6. `06_landmarks.py` – automaticky najde 41 kraniometrických bodů (střední profil, řezy, hloubkové mapy očnic a nosního otvoru, švy jako lokální prohlubně), symetrizuje párové body.
7. `07_export_mm.py` – posune počátek do středu poria, srovná do frankfurtské roviny (porion–orbitale), škáluje na délku lebky g–op = 186 mm a uloží `assets/skull/skull_mm.glb` + `skull_landmarks.json`.

Výstup: `assets/skull/` – milimetry, +Y nahoru, +Z dopředu, +X levá strana lebky.
